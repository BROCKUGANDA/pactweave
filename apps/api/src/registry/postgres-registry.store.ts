/**
 * Postgres-backed RegistryStore.
 *
 * Uses the `pg` driver and the schema in infra/sql/001_init.sql. Falls back
 * gracefully: every method catches DB errors and logs them rather than throwing,
 * so the API keeps serving (with empty results) when Postgres is unavailable.
 *
 * This is a best-effort adapter for the hackathon demo. Full referential
 * integrity (orgs, agents, missions) requires seed data; missing FK targets
 * cause individual inserts to fail silently.
 */
import { Pool } from 'pg';
import { RegistryStore } from './registry.store.js';

const DEFAULT_ORG = 'org_default';

export class PostgresRegistryStore implements RegistryStore {
  private pool: Pool | null = null;
  private ready = false;

  constructor(connectionString: string | undefined) {
    if (!connectionString) return;
    try {
      this.pool = new Pool({ connectionString, max: 4 });
      this.ready = true;
      // ensure default org exists (best effort)
      void this.pool.query(
        `INSERT INTO organizations (id, name) VALUES ($1, $2) ON CONFLICT (id) DO NOTHING`,
        [DEFAULT_ORG, 'Pactweave Default'],
      ).catch(() => undefined);
    } catch {
      this.pool = null;
      this.ready = false;
    }
  }

  private async query(text: string, params: unknown[] = []): Promise<unknown> {
    if (!this.pool) return null;
    try {
      return await this.pool.query(text, params);
    } catch {
      return null;
    }
  }

  async createMission(mission: unknown): Promise<void> {
    const m = mission as { id: string; rawInstruction?: string; requestedService?: string; acceptanceCriteria?: string[]; budgetRaw?: string; budgetCurrency?: string; network?: string; deadlineMs?: number; approvalPolicy?: string; createdAt?: string };
    void this.query(
      `INSERT INTO missions (id, org_id, raw_instruction, requested_service, acceptance_criteria, budget_raw, budget_currency, network, deadline_ms, approval_policy, stage, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) ON CONFLICT (id) DO NOTHING`,
      [m.id, DEFAULT_ORG, m.rawInstruction ?? '', m.requestedService ?? '', m.acceptanceCriteria ?? [], m.budgetRaw ?? '0', m.budgetCurrency ?? 'USD', m.network ?? 'hsk-testnet', m.deadlineMs ?? 0, m.approvalPolicy ?? 'manual_on_payment_only', 'created', m.createdAt ?? new Date().toISOString()],
    );
  }

  async getMission(id: string): Promise<unknown | undefined> {
    if (!this.pool) return undefined;
    try {
      const r = await this.pool.query('SELECT * FROM missions WHERE id = $1', [id]);
      return r.rows[0];
    } catch {
      return undefined;
    }
  }

  async listMissions(): Promise<unknown[]> {
    if (!this.pool) return [];
    try {
      const r = await this.pool.query('SELECT * FROM missions ORDER BY created_at DESC LIMIT 100');
      return r.rows;
    } catch {
      return [];
    }
  }

  async addOffer(missionId: string, offer: unknown): Promise<void> {
    const o = offer as { id: string; missionId?: string; providerAgentId?: string; priceRaw?: string; denomination?: string; receivingWallet?: string; deliverables?: string[]; acceptanceRequirements?: string[]; deadlineMs?: number; expiresAtMs?: number; supportedPaymentMethod?: string; createdAt?: string };
    void missionId;
    void this.query(
      `INSERT INTO agent_offers (id, mission_id, provider_agent_id, price_raw, denomination, receiving_wallet, deliverables, acceptance_requirements, deadline_ms, expires_at, supported_payment_method, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,to_timestamp($10/1000.0),$11,$12) ON CONFLICT (id) DO NOTHING`,
      [o.id, o.missionId, o.providerAgentId ?? 'agent_unknown', o.priceRaw ?? '0', o.denomination ?? 'USD', o.receivingWallet ?? '0x0000000000000000000000000000000000000000', o.deliverables ?? [], o.acceptanceRequirements ?? [], o.deadlineMs ?? 0, o.expiresAtMs ?? Date.now(), o.supportedPaymentMethod ?? 'hsp', o.createdAt ?? new Date().toISOString()],
    );
  }

  async getOffers(missionId: string): Promise<unknown[]> {
    if (!this.pool) return [];
    try {
      const r = await this.pool.query('SELECT * FROM agent_offers WHERE mission_id = $1 ORDER BY created_at DESC', [missionId]);
      return r.rows;
    } catch {
      return [];
    }
  }

  async enqueueAnchor(entry: unknown): Promise<void> {
    const e = entry as { record?: { entityType?: string; entityId?: string } };
    void this.query(
      `INSERT INTO onchain_anchors (entity_type, entity_id, network, contract_name, contract_address, status)
       VALUES ($1,$2,$3,$4,$5,$6)`,
      [e.record?.entityType ?? 'agreement', e.record?.entityId ?? '', 'hsk-testnet', 'AgreementRegistry', '0x0000000000000000000000000000000000000000', 'pending'],
    );
  }

  async listAnchors(): Promise<unknown[]> {
    if (!this.pool) return [];
    try {
      const r = await this.pool.query('SELECT * FROM onchain_anchors ORDER BY created_at DESC LIMIT 100');
      return r.rows;
    } catch {
      return [];
    }
  }

  async providers(): Promise<readonly unknown[]> {
    return [];
  }

  async events(): Promise<readonly unknown[]> {
    return [];
  }

  async close(): Promise<void> {
    if (this.pool) await this.pool.end().catch(() => undefined);
  }
}