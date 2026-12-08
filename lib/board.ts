import type { Protocol, Snapshot } from './valuation.ts';
import { valueFactors, growthBand, watchSet, ageDaysOf, candidacyMultiplier, candidacyReason } from './valuation.ts';
import { farmPlan, planCost, planSummary } from './farmplan.ts';

/** A single row in the dashboard board */
export interface BoardRow {
  slug: string;
  name: string;
  rank: number;
  implied_value_usd: number;
  farm_steps: string[];
  category: string;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  age_days: number | null;
  records_token: boolean;
  watchlist: boolean;
  growth_band: string;
  plan_cost_usd: number;
  plan_minutes: number;
  candidacy_mult: number;
  candidacy_reason: string;
}

/** Build the ranked board from a snapshot — only pre-token protocols */
export function buildBoard(snapshot: Snapshot, options?: { minTvlUsd?: number; rows?: number }): {
  rows: BoardRow[];
  stats: { protocols: number; watchlist: number; ranked: number; preToken: number; totalImpliedUsd: number; medianImpliedUsd: number };
} {
  const minTvlUsd = options?.minTvlUsd ?? 5_000_000;
  const maxRows = options?.rows ?? 400;
  const watch = watchSet(snapshot);
  const asOf = snapshot.as_of;

  // Score only pre-token protocols (no gecko_id, no symbol)
  const scored = snapshot.protocols
    .filter(p => p.tvl_usd >= minTvlUsd && p.gecko_id === null && p.symbol === null)
    .map(p => {
      const vf = valueFactors(p, asOf);
      return { protocol: p, impliedUsd: vf.impliedUsd };
    })
    // Sort by implied value desc, then slug asc for determinism
    .sort((a, b) => {
      if (b.impliedUsd !== a.impliedUsd) return b.impliedUsd - a.impliedUsd;
      return a.protocol.slug.localeCompare(b.protocol.slug);
    });

  // Take top rows
  let selected = scored.slice(0, maxRows);

  // Ensure all watchlist protocols are included (if they are pre-token)
  const selectedSlugs = new Set(selected.map(s => s.protocol.slug));
  for (const p of snapshot.protocols) {
    if (watch.has(p.slug) && !selectedSlugs.has(p.slug) && p.gecko_id === null && p.symbol === null) {
      const vf = valueFactors(p, asOf);
      selected.push({ protocol: p, impliedUsd: vf.impliedUsd });
      selectedSlugs.add(p.slug);
    }
  }

  // Re-sort after adding watchlist entries
  selected.sort((a, b) => {
    if (b.impliedUsd !== a.impliedUsd) return b.impliedUsd - a.impliedUsd;
    return a.protocol.slug.localeCompare(b.protocol.slug);
  });

  // Build rows with rank 1..N
  const rows: BoardRow[] = selected.map((s, i) => {
    const p = s.protocol;
    const vf = valueFactors(p, asOf);
    const ageDays = ageDaysOf(asOf, p.listed_at);
    const steps = farmPlan(p, i + 1);
    const stepSentences = steps.map(st => `${st.action}: ${st.detail}`);
    const { costUsd, minutes } = planCost(steps);
    const candidacyMult = candidacyMultiplier(p);
    const candidacyReasonStr = candidacyReason(p);

    return {
      slug: p.slug,
      name: p.name,
      rank: i + 1,
      implied_value_usd: vf.impliedUsd,
      farm_steps: stepSentences,
      category: p.category ?? '',
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      change_7d: p.change_7d,
      age_days: ageDays,
      records_token: false,
      watchlist: watch.has(p.slug),
      growth_band: growthBand(p.change_7d),
      plan_cost_usd: costUsd,
      plan_minutes: minutes,
      candidacy_mult: candidacyMult,
      candidacy_reason: candidacyReasonStr,
    };
  });

  // Stats
  const preToken = rows.length;
  const impliedValues = rows.map(r => r.implied_value_usd).sort((a, b) => a - b);
  const totalImpliedUsd = impliedValues.reduce((a, b) => a + b, 0);
  const medianImpliedUsd = impliedValues.length
    ? impliedValues[Math.floor(impliedValues.length / 2)]
    : 0;

  return {
    rows,
    stats: {
      protocols: snapshot.protocols.length,
      watchlist: snapshot.watchlist.length,
      ranked: rows.length,
      preToken,
      totalImpliedUsd,
      medianImpliedUsd,
    },
  };
}

/** Validate board against gates; return issue string or null if ok */
export function boardIssue(rows: BoardRow[], snapshot: Snapshot): string | null {
  if (rows.length < 100) return `Too few rows: ${rows.length} < 100`;

  // Check ranks are exactly 1..N once each
  const ranks = rows.map(r => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) {
    if (ranks[i] !== i + 1) return `Rank gap or duplicate at position ${i + 1}`;
  }

  // Check all slugs exist in snapshot
  const snapshotSlugs = new Set(snapshot.protocols.map(p => p.slug));
  for (const r of rows) {
    if (!snapshotSlugs.has(r.slug)) return `Row slug not in snapshot: ${r.slug}`;
  }

  // Check all watchlist slugs present
  const watch = watchSet(snapshot);
  for (const w of snapshot.watchlist) {
    if (!rows.some(r => r.slug === w)) return `Watchlist slug missing from board: ${w}`;
  }

  // Check farm_steps count and length
  for (const r of rows) {
    if (r.farm_steps.length < 3 || r.farm_steps.length > 12) {
      return `farm_steps count out of range for ${r.slug}: ${r.farm_steps.length}`;
    }
    for (const step of r.farm_steps) {
      if (step.length < 20 || step.length > 600) {
        return `farm_step length out of range for ${r.slug}: ${step.length}`;
      }
    }
  }

  // Check implied values never rise as rank ascends
  for (let i = 1; i < rows.length; i++) {
    if (rows[i].implied_value_usd > rows[i - 1].implied_value_usd) {
      return `Implied value rises at rank ${rows[i].rank}`;
    }
  }

  // Check not all implied values equal
  const firstVal = rows[0]?.implied_value_usd;
  if (firstVal !== undefined && rows.every(r => r.implied_value_usd === firstVal)) {
    return 'All implied values are equal';
  }

  return null;
}

/** Generate the dashboard data script (IIFE-free, plain global) */
export function dataScript(rows: BoardRow[], snapshot: Snapshot): string {
  const { stats } = buildBoard(snapshot);
  const launched = launchedRows(snapshot);
  const payload = {
    asOf: snapshot.as_of,
    source: snapshot.source,
    floorUsd: snapshot.floor_usd,
    watchlistCount: snapshot.watchlist.length,
    stats,
    rows,
    launched,
  };
  return `window.RADAR = ${JSON.stringify(payload)};\n`;
}

/** CSV export for download button */
export function csvOf(rows: BoardRow[]): string {
  const header = 'rank,slug,name,category,tvl_usd,change_7d,implied_value_usd';
  const lines = rows.map(r => {
    const esc = (s: string) => '"' + s.replace(/"/g, '""') + '"';
    return [
      r.rank.toString(),
      esc(r.slug),
      esc(r.name),
      esc(r.category),
      r.tvl_usd.toString(),
      r.change_7d === null ? '' : r.change_7d.toString(),
      r.implied_value_usd.toString(),
    ].join(',');
  });
  return [header, ...lines].join('\n') + '\n';
}

/** Return up to 60 launched-token protocols for context list, scored but not ranked as candidates */
export function launchedRows(snapshot: Snapshot): BoardRow[] {
  const asOf = snapshot.as_of;
  const scored = snapshot.protocols
    .filter(p => p.gecko_id !== null || p.symbol !== null)
    .map(p => {
      const vf = valueFactors(p, asOf);
      return { protocol: p, impliedUsd: vf.impliedUsd };
    })
    .sort((a, b) => {
      if (b.impliedUsd !== a.impliedUsd) return b.impliedUsd - a.impliedUsd;
      return a.protocol.slug.localeCompare(b.protocol.slug);
    })
    .slice(0, 60);

  return scored.map((s, i) => {
    const p = s.protocol;
    const vf = valueFactors(p, asOf);
    const ageDays = ageDaysOf(asOf, p.listed_at);
    const steps = farmPlan(p, i + 1);
    const stepSentences = steps.map(st => `${st.action}: ${st.detail}`);
    const { costUsd, minutes } = planCost(steps);
    const candidacyMult = candidacyMultiplier(p);
    const candidacyReasonStr = candidacyReason(p);

    return {
      slug: p.slug,
      name: p.name,
      rank: i + 1,
      implied_value_usd: vf.impliedUsd,
      farm_steps: stepSentences,
      category: p.category ?? '',
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      change_7d: p.change_7d,
      age_days: ageDays,
      records_token: true,
      watchlist: false,
      growth_band: growthBand(p.change_7d),
      plan_cost_usd: costUsd,
      plan_minutes: minutes,
      candidacy_mult: candidacyMult,
      candidacy_reason: candidacyReasonStr,
    };
  });
}