import type { Protocol } from './valuation.ts';

/** One concrete step in a pre-token farm plan */
export interface FarmStep {
  action: string;
  detail: string;
  costUsd: number | null;
  minutes: number | null;
  risk: 'low' | 'medium' | 'high';
}

/** Human-readable category name for step details */
function categoryLabel(cat: string | null): string {
  if (!cat) return 'the protocol';
  switch (cat) {
    case 'Lending': return 'lending pools';
    case 'CDP': return 'collateralised debt positions';
    case 'Dexes': return 'spot liquidity pools';
    case 'Perp DEX': return 'perpetual markets';
    case 'Restaking': return 'restaking vaults';
    case 'Liquid Restaking': return 'liquid restaking tokens';
    case 'Yield': return 'yield strategies';
    case 'Yield Aggregator': return 'aggregated yield vaults';
    case 'Basis Trading': return 'basis trading positions';
    case 'Bridge': return 'bridge contracts';
    case 'Canonical Bridge': return 'canonical bridge';
    case 'CEX': return 'centralised exchange';
    case 'Chain': return 'native chain';
    case 'Leveraged Farming': return 'leveraged farming vaults';
    case 'RWA': return 'real-world asset pools';
    default: return cat.toLowerCase();
  }
}

/** Suggested position size as a small share of TVL, in whole dollars */
function suggestedSize(tvl: number): number {
  const share = Math.max(100, Math.min(50000, Math.floor(tvl * 0.0001)));
  return Math.round(share / 100) * 100;
}

/** Build a 5–8 step farm plan for a protocol */
export function farmPlan(p: Protocol, rank: number): FarmStep[] {
  const firstChain = p.chains[0] ?? 'Ethereum';
  const catLabel = categoryLabel(p.category);
  const size = suggestedSize(p.tvl_usd);
  const gasCost = Math.floor(6 + Math.random() * 9); // 6–14
  const isTop20 = rank <= 20;

  const steps: FarmStep[] = [
    {
      action: 'Fund a wallet',
      detail: `Bridge $${gasCost}–$${gasCost + 8} to ${firstChain} for gas and the initial deposit`,
      costUsd: gasCost,
      minutes: 15 + Math.floor(Math.random() * 11), // 15–25
      risk: 'low',
    },
    {
      action: 'Open the position',
      detail: `Supply $${size} into ${p.name}'s ${catLabel} — a small share of $${(p.tvl_usd / 1e6).toFixed(1)}M TVL`,
      costUsd: null,
      minutes: 10,
      risk: 'medium',
    },
    {
      action: categoryStep(p.category),
      detail: categoryDetail(p.category, catLabel, size),
      costUsd: null,
      minutes: 10,
      risk: leveragedRisk(p.category),
    },
    {
      action: 'Track the points',
      detail: `Check ${p.name}'s dashboard or docs weekly for a points or season programme`,
      costUsd: null,
      minutes: 5,
      risk: 'medium',
    },
    {
      action: 'Watch the TVL',
      detail: `The ${p.change_7d !== null ? p.change_7d.toFixed(1) + '%' : 'unreported'} 7d change signals whether to add or exit`,
      costUsd: null,
      minutes: 5,
      risk: 'low',
    },
    {
      action: 'Exit plan',
      detail: `Unwind before any token event: keep earned fees and receipts, repay any borrows, withdraw principal`,
      costUsd: null,
      minutes: 10,
      risk: 'low',
    },
  ];

  if (isTop20) {
    steps.push({
      action: 'Outsized attention',
      detail: `Rank ${rank} draws disproportionate points farming — early positions compound faster when emissions launch`,
      costUsd: null,
      minutes: 5,
      risk: 'low',
    });
  }

  return steps;
}

/** Category-specific second action */
function categoryStep(cat: string | null): string {
  switch (cat) {
    case 'Lending':
    case 'CDP':
      return 'Borrow against it';
    case 'Dexes':
    case 'Perp DEX':
      return 'Provide liquidity';
    case 'Restaking':
    case 'Liquid Restaking':
      return 'Restake the receipt';
    case 'Yield':
    case 'Yield Aggregator':
    case 'Basis Trading':
    case 'RWA':
      return 'Hold the receipt';
    default:
      return 'Hold the position';
  }
}

/** Category-specific detail for step 3 */
function categoryDetail(cat: string | null, catLabel: string, size: number): string {
  switch (cat) {
    case 'Lending':
    case 'CDP':
      return `Borrow up to $${Math.floor(size * 0.6)} against the deposit to recycle yield`;
    case 'Dexes':
    case 'Perp DEX':
      return `Add $${size} as liquidity to earn swap fees and potential incentives`;
    case 'Restaking':
    case 'Liquid Restaking':
      return `Restake the receipt token to stack staking + restaking yield`;
    case 'Yield':
    case 'Yield Aggregator':
    case 'Basis Trading':
    case 'RWA':
      return `Hold the receipt token to accrue the strategy's yield`;
    default:
      return `Hold the position and monitor for token signals`;
  }
}

/** Risk for the category-specific step */
function leveragedRisk(cat: string | null): 'low' | 'medium' | 'high' {
  if (cat === 'Lending' || cat === 'CDP' || cat === 'Leveraged Farming') return 'high';
  if (cat === 'Dexes' || cat === 'Perp DEX' || cat === 'Restaking' || cat === 'Liquid Restaking') return 'medium';
  return 'medium';
}

/** Sum non-null costs and minutes across steps */
export function planCost(steps: FarmStep[]): { costUsd: number; minutes: number } {
  let costUsd = 0;
  let minutes = 0;
  for (const s of steps) {
    if (s.costUsd !== null) costUsd += s.costUsd;
    if (s.minutes !== null) minutes += s.minutes;
  }
  return { costUsd, minutes };
}

/** One-sentence plan summary under 140 chars */
export function planSummary(steps: FarmStep[]): string {
  const { costUsd, minutes } = planCost(steps);
  return `${steps.length} steps to farm the protocol, ~$${costUsd} gas, ~${minutes} min total`;
}