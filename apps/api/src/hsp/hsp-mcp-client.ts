/**
 * HSP Agentic Payment MCP client — the critical-path payment connector.
 *
 * Transport: Streamable HTTP (JSON-RPC 2.0 over POST).
 * Endpoint: https://mcp-qa.hashkeymerchant.com/ (server key: hsp-agentic-payment)
 *
 * Hard invariants enforced here (see ADR-001):
 *  - Never constructs JWTs or modifies EIP-712 payloads.
 *  - Never computes token_total_raw.
 *  - Refuses to enter the signing/submission workflow when finalize_payment
 *    or other required tools are unavailable.
 *  - Raw HSP responses are returned verbatim alongside typed views so every
 *    displayed fact can be traced to an actual gateway response.
 */

export interface HspMcpClientConfig {
  readonly endpointUrl: string;
  readonly protocolVersion?: string; // MCP protocol version for initialize
  readonly fetchImpl?: typeof fetch;
  readonly logger?: { warn(msg: string): void; info(msg: string): void };
}

export const REQUIRED_HSP_TOOLS = [
  'get_chain_config',
  'create_order',
  'get_order',
  'prepare_payment',
  'finalize_payment',
  'estimate_fee',
  'submit_payment',
  'query_payment',
] as const;

export type RequiredHspTool = (typeof REQUIRED_HSP_TOOLS)[number];

export class HspUnavailableError extends Error {
  constructor(msg: string, readonly detail?: unknown) {
    super(`PW_HSP_UNAVAILABLE: ${msg}`);
    this.name = 'HspUnavailableError';
  }
}

export class HspToolCallError extends Error {
  constructor(
    readonly tool: string,
    message: string,
    readonly hspRaw?: unknown,
  ) {
    super(`HSP tool '${tool}' failed: ${message}`);
    this.name = 'HspToolCallError';
  }
}

interface JsonRpcResponse {
  jsonrpc: '2.0';
  id: number;
  result?: unknown;
  error?: { code: number; message: string; data?: unknown };
}

interface JsonRpcRequest {
  jsonrpc: '2.0';
  id: number;
  method: string;
  params?: unknown;
}

export class HspMcpClient {
  private readonly fetchImpl: typeof fetch;
  private nextId = 1;
  private initialized = false;
  private sessionId: string | undefined;
  private availableTools: ReadonlySet<string> | undefined;

  constructor(private readonly config: HspMcpClientConfig) {
    this.fetchImpl = config.fetchImpl ?? fetch;
  }

  /** JSON-RPC POST with Streamable HTTP headers. */
  private async post(body: JsonRpcRequest | JsonRpcRequest[]): Promise<JsonRpcResponse[]> {
    let res: Response;
    try {
      res = await this.fetchImpl(this.config.endpointUrl, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream',
          ...(this.sessionId ? { 'mcp-session-id': this.sessionId } : {}),
        },
        body: JSON.stringify(body),
      });
    } catch (err) {
      throw new HspUnavailableError('network failure contacting HSP MCP endpoint', err);
    }

    const sid = res.headers.get('mcp-session-id');
    if (sid) this.sessionId = sid;

    if (res.status === 404) {
      // session expired/unknown — caller should re-initialize
      this.initialized = false;
      this.sessionId = undefined;
      throw new HspUnavailableError('MCP session not found (HTTP 404); re-initialization required');
    }
    if (!res.ok) {
      throw new HspUnavailableError(`HSP MCP endpoint returned HTTP ${res.status}`);
    }

    const contentType = res.headers.get('content-type') ?? '';
    const payload = await res.text();
    if (payload.length === 0) return [];

    if (contentType.includes('text/event-stream')) {
      const out: JsonRpcResponse[] = [];
      for (const line of payload.split('\n')) {
        if (line.startsWith('data:')) {
          const dataStr = line.slice(5).trim();
          if (dataStr.length > 0) out.push(JSON.parse(dataStr) as JsonRpcResponse);
        }
      }
      return out;
    }

    const parsed = JSON.parse(payload) as JsonRpcResponse | JsonRpcResponse[];
    return Array.isArray(parsed) ? parsed : [parsed];
  }

  private async rpc(method: string, params?: unknown): Promise<unknown> {
    const id = this.nextId++;
    const responses = await this.post({ jsonrpc: '2.0', id, method, params });
    const match = responses.find((r) => r.id === id);
    if (!match) throw new HspUnavailableError(`no JSON-RPC response for ${method} (id=${id})`);
    if (match.error) {
      throw new HspToolCallError(method, `${match.error.message} (code ${match.error.code})`, match.error.data);
    }
    return match.result;
  }

  /** MCP initialize handshake + tool listing. Idempotent. */
  async initialize(): Promise<ReadonlySet<string>> {
    if (this.initialized && this.availableTools) return this.availableTools;

    await this.rpc('initialize', {
      protocolVersion: this.config.protocolVersion ?? '2025-03-26',
      capabilities: {},
      clientInfo: { name: 'pactweave', version: '0.1.0' },
    });
    // notification: initialized (no response expected)
    await this.post({ jsonrpc: '2.0', id: this.nextId++, method: 'notifications/initialized' }).catch(() => []);

    const listing = (await this.rpc('tools/list', {})) as { tools?: { name: string }[] };
    const names = new Set((listing.tools ?? []).map((t) => t.name));
    this.availableTools = names;
    this.initialized = true;
    this.config.logger?.info(`HSP MCP tools available: ${[...names].sort().join(', ')}`);
    return names;
  }

  /**
   * Preflight: the signing/submission workflow MUST refuse to start unless
   * every required tool — especially finalize_payment — is present.
   */
  async assertRequiredTools(): Promise<void> {
    const available = await this.initialize();
    const missing = REQUIRED_HSP_TOOLS.filter((t) => !available.has(t));
    if (missing.length > 0) {
      throw new HspUnavailableError(
        `required HSP tools missing: ${missing.join(', ')} — payment workflow refused to start`,
      );
    }
  }

  /**
   * tools/call with MCP error mapping. Returns the full MCP tool result
   * (verbatim) so callers can retain the raw gateway response for audit.
   */
  async callTool(tool: RequiredHspTool, args: Record<string, unknown>): Promise<unknown> {
    await this.initialize();
    const result = (await this.rpc('tools/call', { name: tool, arguments: args })) as {
      isError?: boolean;
      content?: { type: string; text?: string }[];
    };
    if (result.isError) {
      const text = result.content?.map((c) => c.text ?? '').join('\n') ?? 'unknown tool error';
      throw new HspToolCallError(tool, text, result);
    }
    return result;
  }

  /** Extract the first JSON text block from an MCP tool result. */
  static parseToolJson(result: unknown): unknown {
    const content = (result as { content?: { type: string; text?: string }[] })?.content;
    const text = content?.find((c) => c.type === 'text')?.text;
    if (text === undefined) throw new HspToolCallError('parse', 'tool result contained no JSON text block', result);
    // Guard against oversized payloads (DoS) before parsing.
    if (text.length > 1_000_000) throw new HspToolCallError('parse', 'tool result JSON exceeds 1MB safety limit', result);
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch (err) {
      throw new HspToolCallError('parse', `tool result was not valid JSON: ${String(err)}`, result);
    }
    return parsed;
  }
}
