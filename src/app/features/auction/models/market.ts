/**
 * Forecast of the other teams at the repair auction.
 *
 * 1. Releases: each team drops the players that are clearly worse than what it can buy
 *    cheaply (and almost surely the ones out for the season), as long as it keeps at
 *    least 1 credit for every slot it has to refill.
 * 2. Auction: a Monte Carlo simulation of the voice auction. Players are called roughly
 *    from the best down; every team with a free slot in that role is willing to go up to
 *    a price that grows with how much better the player is than the last one it could
 *    get for 1 credit, scaled to what it can spend. The highest willingness wins and pays
 *    one credit more than the second; a player nobody contests goes for 1.
 *
 * Standings and team trends only nudge the bids (±10%): the forecast can be wrong.
 */
import { LeagueTeam } from '../../league/models/league.model';
import { FieldRole, FIELD_ROLES, PlayerProjection } from './expected-points';

export type RefundRule = 'nessuno' | 'meta' | 'quotazione' | 'pieno';

export const REFUND_RULES: readonly { value: RefundRule; label: string }[] = [
  { value: 'meta', label: 'Metà del prezzo d’acquisto' },
  { value: 'quotazione', label: 'Quotazione attuale' },
  { value: 'pieno', label: 'Prezzo d’acquisto pieno' },
  { value: 'nessuno', label: 'Nessun rimborso' },
];

export const MARKET = {
  /**
   * Rank of the free player a team can expect to get cheaply, per role, at least: it grows
   * with how many players the league releases in that role (computed to a fixed point).
   */
  replacementRank: { D: 12, C: 12, A: 8 } as Record<FieldRole, number>,
  /** Each further release in the same team is less likely (people don't rebuild a squad). */
  releaseDecay: 0.7,
  /** Release odds: logistic on (replacement value − player value − shift) / scale. */
  releaseShift: 3,
  releaseScale: 1.5,
  /** Extra push to release per credit refunded, capped. */
  refundPush: 0.15,
  refundPushMax: 3,
  /** Odds of releasing a player out for the season. */
  seasonOutRelease: 0.95,
  /** Spread of how differently teams rate the same player (log-normal sigma). */
  bidNoise: 0.25,
  /** Spread of the order players are called in. */
  nominationNoise: 0.15,
  runs: 400,
} as const;

export interface MarketTeam {
  team: LeagueTeam;
  position: number;
  points: number;
  /** Points behind the leader. */
  gapToTop: number;
  teamsCount: number;
}

export interface OwnedPlayer {
  teamId: string;
  projection: PlayerProjection;
  cost: number;
  quotation: number;
}

export interface MarketInput {
  teams: readonly MarketTeam[];
  /** Every defender, midfielder and forward of the listone. */
  projections: readonly PlayerProjection[];
  /** Field players currently in the league's rosters. */
  owned: readonly OwnedPlayer[];
}

export interface MarketOptions {
  refund: RefundRule;
  runs?: number;
  seed?: number;
}

export interface Quantiles {
  mean: number;
  p10: number;
  p25: number;
  median: number;
  p75: number;
  p90: number;
}

export interface ReleaseCandidate {
  projection: PlayerProjection;
  /** Probability the team releases him (from the simulation, budget limits included). */
  p: number;
  refund: number;
  cost: number;
  reason: string;
}

export interface TeamTarget {
  projection: PlayerProjection;
  /** Probability the team buys him. */
  p: number;
  price: number;
}

/**
 * The team's most frequent set of releases in the simulation, with what it buys in those
 * same runs: as many players per role as it releases, so the two always match.
 */
export interface TeamScenario {
  /** Share of the runs with exactly these releases. */
  share: number;
  releases: { projection: PlayerProjection; refund: number; reason: string }[];
  buys: { projection: PlayerProjection; p: number; price: number }[];
}

export interface TeamForecast {
  team: LeagueTeam;
  position: number;
  points: number;
  credits: number;
  tendency: { factor: number; label: string };
  releases: ReleaseCandidate[];
  /** Expected open slots per role after releases. */
  slots: Record<FieldRole, number>;
  budget: Quantiles;
  spend: Quantiles;
  /** Credits it can put on a single player at the start (budget − 1 per other slot). */
  maxBid: Quantiles;
  targets: TeamTarget[];
  scenario: TeamScenario;
  profile: string[];
}

export interface PlayerForecast {
  projection: PlayerProjection;
  /** Fanta team owning him now, or null if free. */
  owner: string | null;
  /** Probability he is up for auction (always 1 for free players). */
  pAvailable: number;
  /** Probability someone buys him. */
  pSold: number;
  buyers: { teamId: string; p: number }[];
  /** Price when sold, over the runs in which he is sold. */
  price: Quantiles | null;
  /**
   * What a team outside the simulation would have to offer to get him: one credit more
   * than the highest bid of the others, or 1 if nobody else wants him. Over the runs in
   * which he is available.
   */
  priceToWin: Quantiles;
}

export interface MarketForecast {
  teams: TeamForecast[];
  players: PlayerForecast[];
  runs: number;
}

/** Credits back when releasing a player. */
export function refundFor(rule: RefundRule, cost: number, quotation: number): number {
  switch (rule) {
    case 'meta':
      return Math.floor(cost / 2);
    case 'quotazione':
      return quotation;
    case 'pieno':
      return cost;
    default:
      return 0;
  }
}

export function tendencyOf(team: MarketTeam): { factor: number; label: string } {
  if (team.position === 1 || team.gapToTop <= 3) {
    return { factor: 1.1, label: 'In corsa per il titolo: spingerà sui migliori' };
  }
  if (team.gapToTop <= 9) {
    return { factor: 1.05, label: 'Nel gruppo di testa: cercherà rinforzi veri' };
  }
  if (team.position > team.teamsCount - 3) {
    return { factor: 1.05, label: 'In fondo alla classifica: deve rischiare per rimontare' };
  }
  return { factor: 1, label: 'Centro classifica: mercato di equilibrio' };
}

/** Deterministic pseudo-random numbers, so the forecast does not change on every visit. */
export function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussian(random: () => number): number {
  const u = Math.max(random(), 1e-12);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * random());
}

function quantiles(values: number[]): Quantiles {
  if (!values.length) return { mean: 0, p10: 0, p25: 0, median: 0, p75: 0, p90: 0 };
  const sorted = [...values].sort((a, b) => a - b);
  const at = (q: number) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
  return {
    mean: sorted.reduce((sum, v) => sum + v, 0) / sorted.length,
    p10: at(0.1),
    p25: at(0.25),
    median: at(0.5),
    p75: at(0.75),
    p90: at(0.9),
  };
}

const sigmoid = (x: number) => 1 / (1 + Math.exp(-x));

function seasonOut(projection: PlayerProjection): boolean {
  return projection.injury !== null && projection.injury.until === null;
}

/** Value of the free player a team can expect to get cheaply, per role. */
export function replacementValues(
  free: readonly PlayerProjection[],
  ranks: Record<FieldRole, number> = MARKET.replacementRank,
): Record<FieldRole, number> {
  const result = {} as Record<FieldRole, number>;
  for (const role of FIELD_ROLES) {
    const values = free
      .filter((p) => p.role === role)
      .map((p) => p.value)
      .sort((a, b) => b - a);
    result[role] = values[Math.min(values.length - 1, Math.max(0, ranks[role] - 1))] ?? 0;
  }
  return result;
}

/** Release odds of a team's candidates in order, with the decay for each further release. */
function decayed<T extends { p: number; projection: PlayerProjection }>(list: T[]): T[] {
  const sorted = [...list].sort((a, b) => b.p - a.p);
  let k = 0;
  return sorted.map((c) => {
    if (seasonOut(c.projection)) return c;
    const p = c.p * MARKET.releaseDecay ** k;
    if (c.p >= 0.05) k++;
    return { ...c, p };
  });
}

/** Odds a team wants to release a player, before checking it can afford to replace him. */
export function releaseOdds(
  projection: PlayerProjection,
  refund: number,
  replacement: number,
): { p: number; reason: string } {
  if (seasonOut(projection)) {
    return {
      p: MARKET.seasonOutRelease,
      reason: projection.injury?.note ?? 'Fuori per la stagione',
    };
  }
  const gap = replacement - projection.value;
  const push = Math.min(MARKET.refundPushMax, MARKET.refundPush * refund);
  const p = sigmoid((gap - MARKET.releaseShift) / MARKET.releaseScale + push);
  let reason = 'Rende poco';
  if (projection.pAvg < 0.35) reason = 'Gioca poco';
  if (projection.injury) reason = projection.injury.note;
  if (!projection.stat || projection.stat.pv === 0) reason = 'Mai a voto';
  return { p: Math.min(0.95, p), reason };
}

interface RunTeam {
  id: string;
  budget: number;
  slots: Record<FieldRole, number>;
  open: number;
  factor: number;
  rate: number;
  spent: number;
  released: string[];
  bought: [string, number][];
}

export function forecastMarket(input: MarketInput, options: MarketOptions): MarketForecast {
  const runs = options.runs ?? MARKET.runs;
  const random = mulberry32(options.seed ?? 20270131);
  const ownerOf = new Map(input.owned.map((o) => [o.projection.player.id, o.teamId]));
  const free = input.projections.filter((p) => !ownerOf.has(p.player.id));

  // Releases and the replacement level depend on each other: iterate to a fixed point.
  type Candidate = OwnedPlayer & { refund: number; p: number; reason: string };
  let ranks = { ...MARKET.replacementRank };
  let candidatesByTeam = new Map<string, Candidate[]>();
  for (let iteration = 0; iteration < 6; iteration++) {
    const replacement = replacementValues(free, ranks);
    candidatesByTeam = new Map(input.teams.map((t) => [t.team.id, [] as Candidate[]]));
    for (const owned of input.owned) {
      const refund = refundFor(options.refund, owned.cost, owned.quotation);
      const odds = releaseOdds(owned.projection, refund, replacement[owned.projection.role]);
      candidatesByTeam.get(owned.teamId)?.push({ ...owned, refund, ...odds });
    }
    for (const [id, list] of candidatesByTeam) candidatesByTeam.set(id, decayed(list));
    const next = { ...MARKET.replacementRank };
    for (const role of FIELD_ROLES) {
      let expected = 0;
      for (const list of candidatesByTeam.values()) {
        for (const c of list) if (c.projection.role === role) expected += c.p;
      }
      next[role] = Math.max(MARKET.replacementRank[role], Math.round(expected));
    }
    if (FIELD_ROLES.every((role) => next[role] === ranks[role])) break;
    ranks = next;
  }

  const tendencies = new Map(input.teams.map((t) => [t.team.id, tendencyOf(t)]));

  // Tallies.
  const released = new Map<string, number>();
  const available = new Map<string, number>();
  const sold = new Map<string, number>();
  const buyers = new Map<string, Map<string, number>>();
  const prices = new Map<string, number[]>();
  const toWin = new Map<string, number[]>();
  const teamBudget = new Map<string, number[]>();
  const teamSpend = new Map<string, number[]>();
  const teamMaxBid = new Map<string, number[]>();
  const teamSlots = new Map<string, Record<FieldRole, number>>();
  const teamBuys = new Map<string, Map<string, { n: number; price: number }>>();
  const teamRuns = new Map<string, { key: string; buys: [string, number][] }[]>();
  for (const t of input.teams) {
    teamRuns.set(t.team.id, []);
    teamBudget.set(t.team.id, []);
    teamSpend.set(t.team.id, []);
    teamMaxBid.set(t.team.id, []);
    teamSlots.set(t.team.id, { D: 0, C: 0, A: 0 });
    teamBuys.set(t.team.id, new Map());
  }

  for (let run = 0; run < runs; run++) {
    // 1. Releases.
    const pool: PlayerProjection[] = [...free];
    const runTeams: RunTeam[] = input.teams.map(({ team }) => {
      const runTeam: RunTeam = {
        id: team.id,
        budget: team.credits,
        slots: { D: 0, C: 0, A: 0 },
        open: 0,
        factor: tendencies.get(team.id)?.factor ?? 1,
        rate: 0,
        spent: 0,
        released: [],
        bought: [],
      };
      for (const candidate of candidatesByTeam.get(team.id) ?? []) {
        if (random() >= candidate.p) continue;
        // Must keep at least 1 credit for every slot to refill.
        if (runTeam.budget + candidate.refund < runTeam.open + 1) continue;
        runTeam.budget += candidate.refund;
        runTeam.slots[candidate.projection.role]++;
        runTeam.open++;
        runTeam.released.push(candidate.projection.player.id);
        pool.push(candidate.projection);
        released.set(
          candidate.projection.player.id,
          (released.get(candidate.projection.player.id) ?? 0) + 1,
        );
      }
      return runTeam;
    });
    for (const p of pool) available.set(p.player.id, (available.get(p.player.id) ?? 0) + 1);

    // 2. What a slot is worth: surplus over the player you'd get for 1 credit.
    const floor = {} as Record<FieldRole, number>;
    const meanSurplus = {} as Record<FieldRole, number>;
    for (const role of FIELD_ROLES) {
      const demand = runTeams.reduce((sum, t) => sum + t.slots[role], 0);
      const values = pool
        .filter((p) => p.role === role)
        .map((p) => p.value)
        .sort((a, b) => b - a);
      floor[role] = values[Math.min(values.length - 1, demand + 2)] ?? 0;
      const top = values.slice(0, Math.max(1, demand));
      meanSurplus[role] = Math.max(
        1,
        top.reduce((sum, v) => sum + (v - floor[role]), 0) / top.length,
      );
    }
    for (const t of runTeams) {
      const spendable = t.budget - t.open;
      const target = FIELD_ROLES.reduce((sum, role) => sum + t.slots[role] * meanSurplus[role], 0);
      t.rate = target > 0 ? Math.max(0, spendable) / target : 0;
      teamBudget.get(t.id)!.push(t.budget);
      teamMaxBid.get(t.id)!.push(t.open ? t.budget - (t.open - 1) : 0);
      const slots = teamSlots.get(t.id)!;
      for (const role of FIELD_ROLES) slots[role] += t.slots[role];
    }

    // 3. The auction, roughly from the best player down.
    const order = pool
      .map((p) => ({ p, key: p.value * (1 + MARKET.nominationNoise * gaussian(random)) }))
      .sort((a, b) => b.key - a.key)
      .map((entry) => entry.p);
    const taken = new Set<string>();
    const bestBid = new Map<string, number>();
    const buy = (team: RunTeam, player: PlayerProjection, price: number) => {
      team.budget -= price;
      team.spent += price;
      team.slots[player.role]--;
      team.open--;
      team.bought.push([player.player.id, price]);
      taken.add(player.player.id);
      sold.set(player.player.id, (sold.get(player.player.id) ?? 0) + 1);
      const byTeam = buyers.get(player.player.id) ?? new Map<string, number>();
      byTeam.set(team.id, (byTeam.get(team.id) ?? 0) + 1);
      buyers.set(player.player.id, byTeam);
      const list = prices.get(player.player.id) ?? [];
      list.push(price);
      prices.set(player.player.id, list);
      const buys = teamBuys.get(team.id)!;
      const entry = buys.get(player.player.id) ?? { n: 0, price: 0 };
      entry.n++;
      entry.price += price;
      buys.set(player.player.id, entry);
    };

    for (const player of order) {
      if (runTeams.every((t) => t.open === 0)) break;
      const surplus = player.value - floor[player.role];
      if (surplus <= 0) continue;
      const bids: { team: RunTeam; bid: number; tie: number }[] = [];
      for (const team of runTeams) {
        if (team.slots[player.role] === 0) continue;
        const maxBid = team.budget - (team.open - 1);
        if (maxBid < 1) continue;
        const noise = Math.exp(MARKET.bidNoise * gaussian(random));
        const bid = Math.min(
          maxBid,
          Math.max(1, Math.floor(1 + team.rate * team.factor * surplus * noise)),
        );
        // Ties are broken by a draw made here: random() inside the sort comparator would
        // depend on how the engine sorts, which changes once the code gets optimised.
        bids.push({ team, bid, tie: random() });
      }
      if (!bids.length) continue;
      bids.sort((a, b) => b.bid - a.bid || a.tie - b.tie);
      const [best, second] = bids;
      bestBid.set(player.player.id, best.bid);
      const price = second ? Math.min(best.bid, second.bid + 1) : 1;
      buy(best.team, player, price);
    }

    // 4. Remaining slots go for 1 credit to the best player left.
    for (const team of runTeams) {
      for (const role of FIELD_ROLES) {
        while (team.slots[role] > 0 && team.budget >= 1) {
          const next = order.find((p) => p.role === role && !taken.has(p.player.id));
          if (!next) break;
          buy(team, next, 1);
        }
      }
    }
    for (const team of runTeams) {
      teamSpend.get(team.id)!.push(team.spent);
      teamRuns.get(team.id)!.push({ key: [...team.released].sort().join(','), buys: team.bought });
    }
    for (const player of pool) {
      const list = toWin.get(player.player.id) ?? [];
      list.push((bestBid.get(player.player.id) ?? 0) + 1);
      toWin.set(player.player.id, list);
    }
  }

  const byId = new Map(input.projections.map((p) => [p.player.id, p]));
  const teams: TeamForecast[] = input.teams.map((marketTeam) => {
    const id = marketTeam.team.id;
    const slotsSum = teamSlots.get(id)!;
    const slots = { D: slotsSum.D / runs, C: slotsSum.C / runs, A: slotsSum.A / runs };
    const releases = (candidatesByTeam.get(id) ?? [])
      .map((c) => ({
        projection: c.projection,
        p: (released.get(c.projection.player.id) ?? 0) / runs,
        refund: c.refund,
        cost: c.cost,
        reason: c.reason,
      }))
      .filter((c) => c.p >= 0.05)
      .sort((a, b) => b.p - a.p);
    const targets = [...teamBuys.get(id)!]
      .map(([playerId, entry]) => ({
        projection: input.projections.find((p) => p.player.id === playerId)!,
        p: entry.n / runs,
        price: entry.price / entry.n,
      }))
      .filter((t) => t.p >= 0.05)
      .sort((a, b) => b.p * (b.projection.value + 5) - a.p * (a.projection.value + 5))
      .slice(0, 8);
    const scenario = scenarioOf(teamRuns.get(id)!, candidatesByTeam.get(id) ?? [], byId);
    const forecast: TeamForecast = {
      team: marketTeam.team,
      position: marketTeam.position,
      points: marketTeam.points,
      credits: marketTeam.team.credits,
      tendency: tendencies.get(id)!,
      releases,
      slots,
      budget: quantiles(teamBudget.get(id)!),
      spend: quantiles(teamSpend.get(id)!),
      maxBid: quantiles(teamMaxBid.get(id)!),
      targets,
      scenario,
      profile: [],
    };
    forecast.profile = profileOf(forecast);
    return forecast;
  });

  const players: PlayerForecast[] = [];
  for (const projection of input.projections) {
    const id = projection.player.id;
    const pAvailable = (available.get(id) ?? 0) / runs;
    if (pAvailable === 0) continue;
    const list = prices.get(id) ?? [];
    players.push({
      projection,
      owner: ownerOf.get(id) ?? null,
      pAvailable,
      pSold: list.length / runs,
      buyers: [...(buyers.get(id) ?? new Map<string, number>())]
        .map(([teamId, n]) => ({ teamId, p: n / runs }))
        .sort((a, b) => b.p - a.p),
      price: list.length ? quantiles(list) : null,
      priceToWin: quantiles(toWin.get(id) ?? [1]),
    });
  }
  players.sort(
    (a, b) =>
      (b.price?.mean ?? 0) * b.pSold - (a.price?.mean ?? 0) * a.pSold ||
      b.projection.value - a.projection.value,
  );
  return { teams, players, runs };
}

function scenarioOf(
  runs: readonly { key: string; buys: readonly [string, number][] }[],
  candidates: readonly { projection: PlayerProjection; refund: number; reason: string }[],
  byId: ReadonlyMap<string, PlayerProjection>,
): TeamScenario {
  const counts = new Map<string, number>();
  for (const run of runs) counts.set(run.key, (counts.get(run.key) ?? 0) + 1);
  // Most frequent set; on a tie the smaller one (fewer changes is the safer guess).
  const [key, n] = [...counts].sort(
    (a, b) => b[1] - a[1] || a[0].split(',').length - b[0].split(',').length,
  )[0] ?? ['', 0];
  const ids = key ? key.split(',') : [];
  const releases = ids
    .map((id) => candidates.find((c) => c.projection.player.id === id))
    .filter((c): c is (typeof candidates)[number] => !!c)
    .map((c) => ({ projection: c.projection, refund: c.refund, reason: c.reason }));
  const matching = runs.filter((run) => run.key === key);
  const tally = new Map<string, { n: number; price: number }>();
  for (const run of matching) {
    for (const [id, price] of run.buys) {
      const entry = tally.get(id) ?? { n: 0, price: 0 };
      entry.n++;
      entry.price += price;
      tally.set(id, entry);
    }
  }
  const buys: TeamScenario['buys'] = [];
  for (const role of FIELD_ROLES) {
    const slots = releases.filter((r) => r.projection.role === role).length;
    buys.push(
      ...[...tally]
        .map(([id, entry]) => ({ projection: byId.get(id)!, entry }))
        .filter((x) => x.projection?.role === role)
        .sort((a, b) => b.entry.n - a.entry.n || b.projection.value - a.projection.value)
        .slice(0, slots)
        .map((x) => ({
          projection: x.projection,
          p: x.entry.n / matching.length,
          price: x.entry.price / x.entry.n,
        })),
    );
  }
  return { share: runs.length ? n / runs.length : 0, releases, buys };
}

const ROLE_WORDS: Record<FieldRole, string> = {
  D: 'difesa',
  C: 'centrocampo',
  A: 'attacco',
};

function profileOf(team: TeamForecast): string[] {
  const lines: string[] = [];
  const open = team.slots.D + team.slots.C + team.slots.A;
  const sure = team.releases.filter((r) => r.p >= 0.8);
  if (sure.length) {
    const names = sure.map((r) => r.projection.player.name).join(', ');
    lines.push(`Svincolerà quasi certamente ${names}${names.endsWith('.') ? '' : '.'}`);
  }
  if (open < 0.3) {
    lines.push('Probabilmente non cambierà nessuno: pochi motivi o pochi crediti per farlo.');
    return lines;
  }
  const mainRole = (['D', 'C', 'A'] as FieldRole[]).sort(
    (a, b) => team.slots[b] - team.slots[a],
  )[0];
  lines.push(
    `Circa ${format(open)} posti da riempire, soprattutto in ${ROLE_WORDS[mainRole]} (${format(team.slots[mainRole])}).`,
  );
  if (team.maxBid.median <= 3) {
    lines.push('Crediti quasi finiti: potrà solo prendere giocatori a 1–2 crediti.');
  } else if (team.maxBid.median >= 25) {
    lines.push(
      `Può puntare un big: fino a circa ${Math.round(team.maxBid.median)} crediti su un solo giocatore.`,
    );
  } else {
    lines.push(
      `Su un singolo giocatore può arrivare a circa ${Math.round(team.maxBid.median)} crediti.`,
    );
  }
  lines.push(team.tendency.label + '.');
  return lines;
}

function format(value: number): string {
  return value.toLocaleString('it-IT', { maximumFractionDigits: 1 });
}
