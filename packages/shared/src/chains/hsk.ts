/**
 * HSK Chain network configuration.
 *
 * Rules enforced by this module:
 *  - Testnet and mainnet are separate, explicit configurations.
 *  - Token addresses are never substituted across networks.
 *  - The mainnet USDC address below is the bridged deployment documented by
 *    HSK Chain; it is NOT Circle's Ethereum Sepolia USDC.
 *  - The authoritative HSP payment token configuration always comes from the
 *    live `get_chain_config` tool, never from these constants.
 */

export type HskNetwork = 'hsk-testnet' | 'hsk-mainnet';

export interface HskChainConfig {
  readonly id: HskNetwork;
  readonly chainId: number;
  readonly name: string;
  readonly rpcUrl: string;
  readonly explorerUrl: string;
  readonly nativeCurrency: { readonly name: string; readonly symbol: 'HSK'; readonly decimals: 18 };
  /** Application-only reference data. Never used as the HSP payment token without get_chain_config confirmation. */
  readonly bridgedUsdc?: { readonly address: string; readonly symbol: 'USDC'; readonly decimals: number };
  readonly testnetOnly: boolean;
}

export const HSK_CHAINS: Record<HskNetwork, HskChainConfig> = {
  'hsk-testnet': {
    id: 'hsk-testnet',
    chainId: 133,
    name: 'HSK Chain Testnet',
    rpcUrl: 'https://testnet.hsk.xyz',
    explorerUrl: 'https://testnet-explorer.hskchain.net',
    nativeCurrency: { name: 'HSK', symbol: 'HSK', decimals: 18 },
    testnetOnly: true,
  },
  'hsk-mainnet': {
    id: 'hsk-mainnet',
    chainId: 177,
    name: 'HSK Chain',
    rpcUrl: 'https://mainnet.hsk.xyz',
    explorerUrl: 'https://hsk.blockscout.com',
    nativeCurrency: { name: 'HSK', symbol: 'HSK', decimals: 18 },
    bridgedUsdc: {
      address: '0x054ed45810DbBAb8B27668922D110669c9D88D0a',
      symbol: 'USDC',
      decimals: 6,
    },
    testnetOnly: false,
  },
} as const;

export const getHskChain = (id: HskNetwork): HskChainConfig => HSK_CHAINS[id];

/**
 * Execution guard: refuses mainnet operations while the app runs in a
 * testnet-only configuration. Risk Guardian calls this fail-closed.
 */
export function assertNetworkAllowed(id: HskNetwork, testnetOnlyMode: boolean): void {
  if (id === 'hsk-mainnet' && testnetOnlyMode) {
    throw new Error(
      'NETWORK_POLICY_VIOLATION: mainnet operation is not permitted while the application is in testnet-only execution mode.',
    );
  }
}

/** Explorer link helpers (used for display only). */
export const txExplorerUrl = (id: HskNetwork, txHash: string): string =>
  `${HSK_CHAINS[id].explorerUrl}/tx/${txHash}`;
export const addressExplorerUrl = (id: HskNetwork, address: string): string =>
  `${HSK_CHAINS[id].explorerUrl}/address/${address}`;
