/** Protocol shape from the sealed snapshot */
export interface Protocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** Full snapshot shape */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: Protocol[];
  watchlist: string[];
}

/** Thrown when snapshot JSON is missing required fields or has wrong types */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

/** Parse and minimally validate the snapshot JSON text */
export function parseSnapshot(text: string): Snapshot {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (e) {
    throw new SnapshotError(`Invalid JSON: ${e instanceof Error ? e.message : String(e)}`);
  }
  if (!data || typeof data !== 'object') {
    throw new SnapshotError('Snapshot root must be an object');
  }
  const obj = data as Record<string, unknown>;
  if (typeof obj.as_of !== 'string') throw new SnapshotError('Missing or invalid as_of');
  if (typeof obj.source !== 'string') throw new SnapshotError('Missing or invalid source');
  if (typeof obj.floor_usd !== 'number') throw new SnapshotError('Missing or invalid floor_usd');
  if (!Array.isArray(obj.protocols)) throw new SnapshotError('protocols must be an array');
  if (!Array.isArray(obj.watchlist)) throw new SnapshotError('watchlist must be an array');
  for (const w of obj.watchlist) {
    if (typeof w !== 'string') throw new SnapshotError('watchlist entries must be strings');
  }
  for (let i = 0; i < obj.protocols.length; i++) {
    const p = obj.protocols[i];
    if (!p || typeof p !== 'object') {
      throw new SnapshotError(`protocols[${i}] must be an object`);
    }
    const proto = p as Record<string, unknown>;
    if (typeof proto.slug !== 'string') throw new SnapshotError(`protocols[${i}].slug missing or not a string`);
    if (typeof proto.tvl_usd !== 'number') throw new SnapshotError(`protocols[${i}].tvl_usd missing or not a number`);
  }
  return obj as Snapshot;
}

/** Factors that compose a protocol's implied value */
export interface ValueFactors {
  tvlUsd: number;
  growthPct: number;
  ageDays: number | null;
  categoryMult: number;
  growthMult: number;
  ageMult: number;
  candidacyMult: number;
  impliedUsd: number;
}

/** Category multipliers with rationale */
export const CATEGORY_MULT: Record<string, number> = {
  'Perp DEX': 1.5,          // Perpetuals capture high-fee, high-leverage flows
  'Dexes': 1.3,             // Spot DEXs earn consistent swap fees
  'Lending': 1.35,          // Interest spread + liquidation revenue
  'CDP': 1.2,               // Stability fees on collateralised debt
  'RWA': 1.2,               // Real-world asset yield passes through
  'Restaking': 1.25,        // Double-dip staking yield
  'Liquid Restaking': 1.25, // Liquid wrapper on restaking yield
  'Yield': 1.15,            // Generic yield strategies
  'Yield Aggregator': 1.15, // Aggregated yield with fee take
  'Basis Trading': 1.2,     // Delta-neutral funding capture
  'Bridge': 0.7,            // Fee revenue but high trust assumptions
  'Canonical Bridge': 0.7,  // Official bridge, limited token utility
  'CEX': 0.5,               // Centralised, token often governance-only
  'Chain': 1.1,             // Native gas token, broad utility
  'Leveraged Farming': 1.05,// Leverage on yield, elevated risk
  'Other': 0.9,             // Unclassified, conservative
  '': 0.9,                  // Empty category treated as Other
};

/** Compute all value factors for a protocol */
export function valueFactors(p: Protocol, asOf: string): ValueFactors {
  const tvlUsd = p.tvl_usd;
  const growthPct = p.change_7d ?? 0;
  const ageDays = ageDaysOf(asOf, p.listed_at);
  const categoryMult = CATEGORY_MULT[p.category ?? ''] ?? CATEGORY_MULT['Other'];
  const candidacyMult = candidacyMultiplier(p);

  // Growth multiplier: clamp 7d change to [-35%, +60%], scale by 0.75
  const clampedGrowth = Math.max(-0.35, Math.min(0.6, growthPct / 100));
  const growthMult = 1 + clampedGrowth * 0.75;

  // Age multiplier: up to +30% over 5 years, plus 12% hype for <240 days
  let ageMult = 1;
  if (ageDays !== null) {
    const years = Math.min(ageDays, 1800) / 1800;
    ageMult = 1 + years * 0.3;
    if (ageDays < 240) ageMult *= 1.12;
  }

  const base = tvlUsd * 0.62 * categoryMult;
  const implied = Math.round(base * growthMult * ageMult * candidacyMult);
  const impliedUsd = Math.max(1_000_000, Math.min(100_000_000_000_000, implied));

  return {
    tvlUsd,
    growthPct,
    ageDays,
    categoryMult,
    growthMult,
    ageMult,
    candidacyMult,
    impliedUsd,
  };
}

/** Return just the implied USD value */
export function impliedValueUsd(p: Protocol, asOf: string): number {
  return valueFactors(p, asOf).impliedUsd;
}

/** Classify 7d growth into dashboard bands */
export function growthBand(pct: number | null): 'surging' | 'growing' | 'flat' | 'slipping' | 'unreported' {
  if (pct === null) return 'unreported';
  if (pct >= 20) return 'surging';
  if (pct >= 5) return 'growing';
  if (pct >= -5) return 'flat';
  return 'slipping';
}

/** Set of watchlist slugs for O(1) lookup */
export function watchSet(snapshot: Snapshot): Set<string> {
  return new Set(snapshot.watchlist);
}

/** Days from listed_at to asOf (both YYYY-MM-DD), null if listed_at missing */
export function ageDaysOf(asOf: string, listedAt: string | null): number | null {
  if (!listedAt) return null;
  const a = new Date(asOf + 'T00:00:00Z');
  const b = new Date(listedAt + 'T00:00:00Z');
  const diffMs = a.getTime() - b.getTime();
  return Math.floor(diffMs / 86_400_000);
}

/** Return 0.12 when the protocol is a product of a token that already trades (not a pre-token candidate) */
export function candidacyMultiplier(p: Protocol): number {
  const name = p.name;
  const cat = p.category ?? '';

  // Versioned product: name ends with V2, v2, 2.0, etc.
  if (/\s+(v?\d+(\.\d+)?)$/i.test(name)) return 0.12;

  // Wrapped / staked product: whole word wrapped, staked, or staking
  if (/\b(wrapped|staked|staking)\b/i.test(name)) return 0.12;

  // Exchange product: name begins with known CEX
  const cexPrefixes = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];
  for (const prefix of cexPrefixes) {
    if (name.startsWith(prefix)) return 0.12;
  }

  // Bridge / liquid staking / restaking categories that are not pre-token candidates
  const discountedCategories = [
    'Bridge',
    'Canonical Bridge',
    'Liquid Staking',
    'Liquid Restaking',
    'Restaked BTC',
    'CEX',
  ];
  if (discountedCategories.includes(cat)) return 0.12;

  return 1;
}

/** Return a short reason phrase for why a protocol is discounted, or '' when it is a candidate */
export function candidacyReason(p: Protocol): string {
  const name = p.name;
  const cat = p.category ?? '';

  if (/\s+(v?\d+(\.\d+)?)$/i.test(name)) return 'versioned product';
  if (/\b(wrapped|staked|staking)\b/i.test(name)) return 'staked product';

  const cexPrefixes = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];
  for (const prefix of cexPrefixes) {
    if (name.startsWith(prefix)) return 'exchange product';
  }

  const discountedCategories: Record<string, string> = {
    'Bridge': 'bridge product',
    'Canonical Bridge': 'bridge product',
    'Liquid Staking': 'staked product',
    'Liquid Restaking': 'staked product',
    'Restaked BTC': 'staked product',
    'CEX': 'exchange product',
  };
  if (cat in discountedCategories) return discountedCategories[cat];

  return '';
}