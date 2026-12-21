/**
 * Trades between two fanta teams, judged as a whole: a trade is accepted or refused
 * entirely, so what counts is how each roster changes, not the single players.
 *
 * A roster is worth the depth-weighted value of its field players (the same measure as
 * the auction plan): the best players count fully, the deep bench very little. A slot
 * left empty is filled at the auction with a free player of replacement value; a player
 * too many only pushes the worst one off the bench.
 *
 * The other side does not see our model: they judge by name and market value (FVM). A
 * good suggestion is one where they think they win and the model says we do.
 */
import { FieldRole, FIELD_ROLES, PlayerProjection } from './expected-points';
import { DEPTH_WEIGHTS, ROSTER_SIZE } from './plan';

export const TRADE = {
  /** Team value change that makes a trade worth it (points over the rest of the season). */
  threshold: 2,
  /** Suggestions: minimum gain for us. */
  minGain: 3,
  /** Suggestions: the FVM they receive must be at least this share of the FVM they give. */
  minPerceived: 0.95,
  /** Suggestions: our best piece must be at least this share of their best (no 2 scrubs for a star). */
  minHeadline: 0.75,
  /** How much the 1st, 2nd, 3rd... piece of a package weighs in how people see it. */
  packageWeights: [1, 0.6, 0.4, 0.3, 0.2],
  /** Suggestions: their players considered, the best by value and by FVM. */
  theirPool: 12,
  maxPerTeam: 2,
  maxPerPlayer: 2,
  maxSuggestions: 8,
} as const;

export type TradeVerdict = 'conviene' | 'pari' | 'non-conviene';

export interface TradeEvaluation {
  ourBefore: number;
  ourAfter: number;
  /** Change of our team value: the verdict. */
  ourDelta: number;
  /** Change of their team value by the model. */
  theirDelta: number;
  /** FVM we give and get. */
  fvmGive: number;
  fvmGet: number;
  /** How the packages look to the other side (FVM, the best piece first). */
  perceivedGive: number;
  perceivedGet: number;
  /** Change of our value by role. */
  roleDelta: Record<FieldRole, number>;
  /** Change of our number of players by role. */
  countDelta: Record<FieldRole, number>;
  verdict: TradeVerdict;
}

export interface TradeSuggestion {
  teamId: string;
  give: PlayerProjection[];
  get: PlayerProjection[];
  evaluation: TradeEvaluation;
}

/** Depth-weighted value of one role: missing slots filled at replacement value. */
export function roleValue(role: FieldRole, values: readonly number[], replacement: number): number {
  const sorted = [...values].sort((a, b) => b - a);
  const weights = DEPTH_WEIGHTS[role];
  let total = 0;
  for (let i = 0; i < ROSTER_SIZE[role]; i++) total += weights[i] * (sorted[i] ?? replacement);
  return total;
}

/** Value of a whole roster of field players. */
export function rosterValue(
  players: readonly PlayerProjection[],
  replacement: Record<FieldRole, number>,
): number {
  return FIELD_ROLES.reduce(
    (sum, role) =>
      sum +
      roleValue(
        role,
        players.filter((p) => p.role === role).map((p) => p.value),
        replacement[role],
      ),
    0,
  );
}

const fvm = (players: readonly PlayerProjection[]) =>
  players.reduce((sum, p) => sum + p.player.fvm.value, 0);

export function verdictOf(delta: number): TradeVerdict {
  if (delta >= TRADE.threshold) return 'conviene';
  if (delta <= -TRADE.threshold) return 'non-conviene';
  return 'pari';
}

/** Our and their roster after giving `give` and getting `get`, judged as a whole. */
export function evaluateTrade(
  ours: readonly PlayerProjection[],
  theirs: readonly PlayerProjection[],
  give: readonly PlayerProjection[],
  get: readonly PlayerProjection[],
  replacement: Record<FieldRole, number>,
): TradeEvaluation {
  const giveIds = new Set(give.map((p) => p.player.id));
  const getIds = new Set(get.map((p) => p.player.id));
  const ourAfterList = [...ours.filter((p) => !giveIds.has(p.player.id)), ...get];
  const theirAfterList = [...theirs.filter((p) => !getIds.has(p.player.id)), ...give];
  const roleDelta = {} as Record<FieldRole, number>;
  const countDelta = {} as Record<FieldRole, number>;
  for (const role of FIELD_ROLES) {
    const values = (list: readonly PlayerProjection[]) =>
      list.filter((p) => p.role === role).map((p) => p.value);
    roleDelta[role] =
      roleValue(role, values(ourAfterList), replacement[role]) -
      roleValue(role, values(ours), replacement[role]);
    countDelta[role] =
      get.filter((p) => p.role === role).length - give.filter((p) => p.role === role).length;
  }
  const ourBefore = rosterValue(ours, replacement);
  const ourAfter = rosterValue(ourAfterList, replacement);
  const ourDelta = ourAfter - ourBefore;
  return {
    ourBefore,
    ourAfter,
    ourDelta,
    theirDelta: rosterValue(theirAfterList, replacement) - rosterValue(theirs, replacement),
    fvmGive: fvm(give),
    fvmGet: fvm(get),
    perceivedGive: perceived(give),
    perceivedGet: perceived(get),
    roleDelta,
    countDelta,
    verdict: verdictOf(ourDelta),
  };
}

const seasonOut = (p: PlayerProjection) => p.injury !== null && p.injury.until === null;

/** Groups of 1 or 2 players from a list. */
function groups(list: readonly PlayerProjection[]): PlayerProjection[][] {
  const result: PlayerProjection[][] = list.map((p) => [p]);
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) result.push([list[i], list[j]]);
  }
  return result;
}

/**
 * How a package looks to a fanta manager: its FVM, the best piece first. Two average
 * players never look like one star.
 */
export function perceived(players: readonly PlayerProjection[]): number {
  return players
    .map((p) => p.player.fvm.value)
    .sort((a, b) => b - a)
    .reduce((sum, value, i) => sum + value * (TRADE.packageWeights[i] ?? 0.1), 0);
}

/** Would the other side say yes? They look at names and FVM, not at our model. */
export function looksFair(
  give: readonly PlayerProjection[],
  get: readonly PlayerProjection[],
): boolean {
  const given = perceived(give);
  const taken = perceived(get);
  if (taken <= 0 || given < taken * TRADE.minPerceived) return false;
  const bestGiven = Math.max(...give.map((p) => p.player.fvm.value));
  const bestTaken = Math.max(...get.map((p) => p.player.fvm.value));
  if (bestGiven < bestTaken * TRADE.minHeadline) return false;
  // Nobody takes a player out for the season.
  return !give.some(seasonOut);
}

/**
 * Trades of 1 or 2 players against 1 or 2 with each other team that the model likes for
 * us and that they would likely accept: best gain first, a few per team and per player.
 */
export function suggestTrades(
  ours: readonly PlayerProjection[],
  others: ReadonlyMap<string, readonly PlayerProjection[]>,
  replacement: Record<FieldRole, number>,
  untouchable: ReadonlySet<string> = new Set(),
): TradeSuggestion[] {
  const tradable = ours.filter((p) => !untouchable.has(p.player.id));
  const ourGroups = groups(tradable);
  const found: TradeSuggestion[] = [];
  for (const [teamId, theirs] of others) {
    const byValue = [...theirs].sort((a, b) => b.value - a.value).slice(0, TRADE.theirPool);
    const byFvm = [...theirs]
      .sort((a, b) => b.player.fvm.value - a.player.fvm.value)
      .slice(0, TRADE.theirPool);
    const pool = [...new Map([...byValue, ...byFvm].map((p) => [p.player.id, p])).values()];
    const perTeam: TradeSuggestion[] = [];
    for (const get of groups(pool)) {
      for (const give of ourGroups) {
        if (!looksFair(give, get)) continue;
        const evaluation = evaluateTrade(ours, theirs, give, get, replacement);
        if (evaluation.ourDelta < TRADE.minGain) continue;
        // A role can change by one player at most: the gap is filled at the auction.
        if (FIELD_ROLES.some((role) => Math.abs(evaluation.countDelta[role]) > 1)) continue;
        perTeam.push({ teamId, give, get, evaluation });
      }
    }
    perTeam.sort((a, b) => score(b) - score(a));
    const used = new Set<string>();
    let taken = 0;
    for (const suggestion of perTeam) {
      if (taken >= TRADE.maxPerTeam) break;
      const ids = [...suggestion.give, ...suggestion.get].map((p) => p.player.id);
      if (ids.some((id) => used.has(id))) continue;
      ids.forEach((id) => used.add(id));
      found.push(suggestion);
      taken++;
    }
  }
  found.sort((a, b) => score(b) - score(a));
  const perPlayer = new Map<string, number>();
  const result: TradeSuggestion[] = [];
  for (const suggestion of found) {
    if (result.length >= TRADE.maxSuggestions) break;
    if (suggestion.give.some((p) => (perPlayer.get(p.player.id) ?? 0) >= TRADE.maxPerPlayer)) {
      continue;
    }
    suggestion.give.forEach((p) =>
      perPlayer.set(p.player.id, (perPlayer.get(p.player.id) ?? 0) + 1),
    );
    result.push(suggestion);
  }
  return result;
}

/** Our gain, with a small bonus when they also lose by the model (they are the ones fooled). */
function score(s: TradeSuggestion): number {
  return s.evaluation.ourDelta + 0.25 * Math.max(0, -s.evaluation.theirDelta);
}
