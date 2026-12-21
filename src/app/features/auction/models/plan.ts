/**
 * Our plan for the repair auction.
 *
 * The roster value counts each role by depth: the best players weigh fully (they play),
 * the deep bench very little (they only cover absences). Buying is an exact dynamic
 * programme per role over the credits, combined across roles; releases are chosen
 * greedily on top of it, one at a time, while they improve the team.
 *
 * Prices are what we would have to offer to beat the others (from the market forecast
 * run without us), at a chosen level of caution.
 */
import { FieldRole, FIELD_ROLES, PlayerProjection } from './expected-points';

export const ROSTER_SIZE: Record<FieldRole, number> = { D: 8, C: 8, A: 6 };

/** Weight of the 1st, 2nd... best player of each role in the team value. */
export const DEPTH_WEIGHTS: Record<FieldRole, readonly number[]> = {
  D: [1, 1, 1, 0.9, 0.45, 0.25, 0.1, 0.05],
  C: [1, 1, 1, 0.9, 0.45, 0.25, 0.1, 0.05],
  A: [1, 1, 0.9, 0.45, 0.2, 0.1],
};

export const PLAN = {
  /** Candidates per role considered for buying. */
  candidatesPerRole: 40,
  /** Minimum odds a player of another team is released to count on him. */
  minAvailable: 0.8,
  /** A release must gain at least this many points: releasing is certain, buying is not. */
  minReleaseGain: 4,
  /**
   * Bought players count a bit less than the ones we keep: we may not get them, and a
   * projection is less reliable than a player we know.
   */
  buyDiscount: 0.9,
  maxReleases: 8,
} as const;

export interface PlanCandidate {
  projection: PlayerProjection;
  /** Credits we expect to need to win him. */
  price: number;
  /** Probability he is up for auction. */
  pAvailable: number;
  /** Fanta team owning him now, or null if free. */
  owner: string | null;
}

export interface OwnedForPlan {
  projection: PlayerProjection;
  refund: number;
  cost: number;
}

export interface PlanInput {
  credits: number;
  owned: readonly OwnedForPlan[];
  candidates: readonly PlanCandidate[];
}

export interface PlanPick {
  kind: 'kept' | 'bought' | 'filler';
  projection: PlayerProjection | null;
  value: number;
  price: number;
  weight: number;
}

export interface BuyPlan {
  value: number;
  budget: number;
  spent: number;
  picks: Record<FieldRole, PlanPick[]>;
  buys: PlanCandidate[];
  fillers: Record<FieldRole, number>;
}

export interface Release {
  owned: OwnedForPlan;
  /** Team value gained by this release, given the ones before it (0 if we decided it). */
  gain: number;
  /** True if we decided it, false if the plan suggests it. */
  decided: boolean;
}

/** What we decided and what happened at the auction so far. */
export interface PlanChoices {
  /** Our players we release for sure. */
  release?: ReadonlySet<string>;
  /** Our players we never release. */
  keep?: ReadonlySet<string>;
  /** Players we bought, with the price. */
  bought?: readonly { candidate: PlanCandidate; price: number }[];
  /** Players others bought. */
  gone?: ReadonlySet<string>;
}

export interface AuctionPlan {
  /** Team value if we change nothing. */
  baseValue: number;
  releases: Release[];
  buy: BuyPlan;
}

/** State of the buy-only problem (releases already decided). */
export interface BuyState {
  budget: number;
  /** Players we keep, by role: they stay in the roster whatever happens. */
  kept: Record<FieldRole, readonly { projection: PlayerProjection; price: number }[]>;
  candidates: readonly PlanCandidate[];
  /** Value of a 1-credit filler when no candidate is left, per role. */
  filler: Record<FieldRole, number>;
}

interface Item {
  projection: PlayerProjection | null;
  candidate: PlanCandidate | null;
  value: number;
  price: number;
  mandatory: boolean;
  kind: PlanPick['kind'];
}

const NEG = -1e9;

/** Values above zero shrink, values below stay: a risky purchase is never a safer bet. */
const discounted = (value: number) => (value > 0 ? value * PLAN.buyDiscount : value);

/** Best value of one role for every budget: exact over the items sorted by value. */
function solveRole(
  role: FieldRole,
  items: Item[],
  budget: number,
): { best: Float64Array; pick: (spend: number) => Item[] } {
  const size = ROSTER_SIZE[role];
  const weights = DEPTH_WEIGHTS[role];
  const sorted = [...items].sort((a, b) => b.value - a.value);
  const n = sorted.length;
  const width = budget + 1;
  // dp[i][c][b]: best value using the first i items, c chosen, b spent exactly.
  const layer = (size + 1) * width;
  const dp = new Float64Array((n + 1) * layer).fill(NEG);
  const took = new Uint8Array(n * layer);
  dp[0] = 0;
  for (let i = 0; i < n; i++) {
    const item = sorted[i];
    const from = i * layer;
    const to = (i + 1) * layer;
    for (let c = 0; c <= size; c++) {
      for (let b = 0; b <= budget; b++) {
        const current = dp[from + c * width + b];
        if (current <= NEG / 2) continue;
        if (!item.mandatory) {
          const skip = to + c * width + b;
          if (current > dp[skip]) {
            dp[skip] = current;
            took[i * layer + c * width + b] = 0;
          }
        }
        if (c < size && b + item.price <= budget) {
          const take = to + (c + 1) * width + b + item.price;
          const value = current + weights[c] * item.value;
          if (value > dp[take]) {
            dp[take] = value;
            took[i * layer + (c + 1) * width + b + item.price] = 1;
          }
        }
      }
    }
  }
  const best = new Float64Array(width).fill(NEG);
  for (let b = 0; b <= budget; b++) best[b] = dp[n * layer + size * width + b];
  const pick = (spend: number) => {
    const chosen: Item[] = [];
    let c = size;
    let b = spend;
    for (let i = n - 1; i >= 0; i--) {
      if (took[i * layer + c * width + b]) {
        chosen.push(sorted[i]);
        c--;
        b -= sorted[i].price;
      }
    }
    return chosen.reverse();
  };
  return { best, pick };
}

export interface BuyOptions {
  /** Candidate forced into the plan at this price. */
  force?: { id: string; price: number };
  /** Candidates left out. */
  exclude?: ReadonlySet<string>;
}

/** Best purchases for the slots left, within the budget. Null if the roster can't be completed. */
export function bestBuys(state: BuyState, options: BuyOptions = {}): BuyPlan | null {
  const budget = Math.max(0, Math.floor(state.budget));
  const roles = FIELD_ROLES.map((role) => {
    const items: Item[] = state.kept[role].map((k) => ({
      projection: k.projection,
      candidate: null,
      value: k.projection.value,
      price: 0,
      mandatory: true,
      kind: 'kept' as const,
    }));
    const open = ROSTER_SIZE[role] - items.length;
    for (const candidate of state.candidates) {
      if (candidate.projection.role !== role) continue;
      const id = candidate.projection.player.id;
      if (options.exclude?.has(id)) continue;
      const forced = options.force?.id === id;
      items.push({
        projection: candidate.projection,
        candidate,
        value: discounted(candidate.projection.value),
        price: Math.max(1, Math.round(forced ? options.force!.price : candidate.price)),
        mandatory: forced,
        kind: 'bought',
      });
    }
    for (let k = 0; k < Math.max(0, open); k++) {
      items.push({
        projection: null,
        candidate: null,
        value: state.filler[role],
        price: 1,
        mandatory: false,
        kind: 'filler',
      });
    }
    return { role, ...solveRole(role, items, budget) };
  });

  // Combine the roles over the budget.
  const [first, second, third] = roles;
  let bestValue = NEG;
  let bestSplit: [number, number, number] = [0, 0, 0];
  const bestOfTwo = new Float64Array(budget + 1).fill(NEG);
  const splitOfTwo = new Int32Array(budget + 1);
  for (let a = 0; a <= budget; a++) {
    if (first.best[a] <= NEG / 2) continue;
    for (let b = 0; a + b <= budget; b++) {
      if (second.best[b] <= NEG / 2) continue;
      const value = first.best[a] + second.best[b];
      if (value > bestOfTwo[a + b]) {
        bestOfTwo[a + b] = value;
        splitOfTwo[a + b] = a;
      }
    }
  }
  for (let ab = 0; ab <= budget; ab++) {
    if (bestOfTwo[ab] <= NEG / 2) continue;
    for (let c = 0; ab + c <= budget; c++) {
      if (third.best[c] <= NEG / 2) continue;
      const value = bestOfTwo[ab] + third.best[c];
      // Equal value: keep the cheaper plan.
      if (value > bestValue + 1e-9) {
        bestValue = value;
        bestSplit = [splitOfTwo[ab], ab - splitOfTwo[ab], c];
      }
    }
  }
  if (bestValue <= NEG / 2) return null;

  const picks = {} as Record<FieldRole, PlanPick[]>;
  const fillers = { D: 0, C: 0, A: 0 };
  const buys: PlanCandidate[] = [];
  let spent = 0;
  roles.forEach((role, index) => {
    const chosen = role.pick(bestSplit[index]);
    picks[role.role] = chosen.map((item, rank) => ({
      kind: item.kind,
      projection: item.projection,
      value: item.value,
      price: item.price,
      weight: DEPTH_WEIGHTS[role.role][rank],
    }));
    for (const item of chosen) {
      spent += item.price;
      if (item.kind === 'filler') fillers[role.role]++;
      if (item.candidate) buys.push(item.candidate);
    }
  });
  buys.sort((a, b) => b.price - a.price || b.projection.value - a.projection.value);
  return { value: bestValue, budget, spent, picks, buys, fillers };
}

function stateFor(
  input: PlanInput,
  released: ReadonlySet<string>,
  choices: PlanChoices = {},
): BuyState {
  const kept = { D: [], C: [], A: [] } as Record<
    FieldRole,
    { projection: PlayerProjection; price: number }[]
  >;
  let budget = input.credits;
  for (const owned of input.owned) {
    if (released.has(owned.projection.player.id)) budget += owned.refund;
    else kept[owned.projection.role].push({ projection: owned.projection, price: 0 });
  }
  const taken = new Set(choices.gone ?? []);
  for (const { candidate, price } of choices.bought ?? []) {
    budget -= price;
    taken.add(candidate.projection.player.id);
    kept[candidate.projection.role].push({ projection: candidate.projection, price: 0 });
  }
  return {
    budget,
    kept,
    candidates: input.candidates.filter((c) => !taken.has(c.projection.player.id)),
    filler: fillerValues(input.candidates),
  };
}

/** A 1-credit player nobody wants: worse than every candidate, and never above replacement. */
export function fillerValues(candidates: readonly PlanCandidate[]): Record<FieldRole, number> {
  const result = {} as Record<FieldRole, number>;
  for (const role of FIELD_ROLES) {
    const values = candidates
      .filter((c) => c.projection.role === role)
      .map((c) => c.projection.value);
    result[role] = Math.min(0, ...values) - 0.5;
  }
  return result;
}

/**
 * Our releases (the ones we decided, then the ones the plan suggests, one at a time while
 * each gains enough) and the best purchases.
 */
export function planAuction(
  input: PlanInput,
  choices: PlanChoices = {},
  allowReleases = true,
): AuctionPlan | null {
  const decided = input.owned.filter((o) => choices.release?.has(o.projection.player.id));
  const released = new Set(decided.map((o) => o.projection.player.id));
  const releases: Release[] = decided.map((owned) => ({ owned, gain: 0, decided: true }));
  const base = bestBuys(stateFor(input, new Set(), choices));
  let current = bestBuys(stateFor(input, released, choices));
  if (!current) return null;
  const open = input.owned.filter(
    (o) => !released.has(o.projection.player.id) && !choices.keep?.has(o.projection.player.id),
  );
  while (allowReleases && releases.length - decided.length < PLAN.maxReleases) {
    let bestGain = PLAN.minReleaseGain;
    let bestOwned: OwnedForPlan | null = null;
    let bestPlan: BuyPlan | null = null;
    for (const owned of open) {
      const id = owned.projection.player.id;
      if (released.has(id)) continue;
      released.add(id);
      const plan = bestBuys(stateFor(input, released, choices));
      released.delete(id);
      if (plan && plan.value - current.value > bestGain) {
        bestGain = plan.value - current.value;
        bestOwned = owned;
        bestPlan = plan;
      }
    }
    if (!bestOwned || !bestPlan) break;
    released.add(bestOwned.projection.player.id);
    releases.push({ owned: bestOwned, gain: bestGain, decided: false });
    current = bestPlan;
  }
  return { baseValue: base?.value ?? current.value, releases, buy: current };
}

/** The buy-only state of a plan: releases done, purchases so far counted. */
export function buyStateOf(
  input: PlanInput,
  releasedIds: ReadonlySet<string>,
  choices: PlanChoices = {},
): BuyState {
  return stateFor(input, releasedIds, choices);
}

/** The state with one more candidate (a player outside the usual list, just called). */
export function withCandidate(state: BuyState, candidate: PlanCandidate): BuyState {
  const id = candidate.projection.player.id;
  if (state.candidates.some((c) => c.projection.player.id === id)) return state;
  return { ...state, candidates: [...state.candidates, candidate] };
}

/**
 * Points gained by buying him at this price instead of doing without him: worth calling
 * him ourselves when it is clearly positive at the price we expect to pay.
 */
export function gainAt(state: BuyState, id: string, price: number): number {
  const without = bestBuys(state, { exclude: new Set([id]) });
  const withHim = bestBuys(state, { force: { id, price } });
  if (!withHim) return -Infinity;
  return withHim.value - (without?.value ?? NEG);
}

export interface BidAdvice {
  /** Highest price at which buying him still beats the best plan without him. 0 = let go. */
  maxBid: number;
  /** Who enters the plan if we don't get him. */
  backup: PlanCandidate | null;
}

/** How far to go for a candidate, given the state of the auction. */
export function bidAdvice(state: BuyState, id: string): BidAdvice {
  const without = bestBuys(state, { exclude: new Set([id]) });
  const withoutValue = without?.value ?? NEG;
  const ok = (price: number) => {
    const plan = bestBuys(state, { force: { id, price } });
    return plan !== null && plan.value >= withoutValue - 1e-9;
  };
  const current = bestBuys(state);
  const backup =
    current && without
      ? (without.buys.find(
          (b) =>
            !current.buys.some((c) => c.projection.player.id === b.projection.player.id) &&
            b.projection.role ===
              state.candidates.find((c) => c.projection.player.id === id)?.projection.role,
        ) ?? null)
      : null;
  if (!ok(1)) return { maxBid: 0, backup };
  let low = 1;
  let high = Math.max(1, Math.floor(state.budget));
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (ok(mid)) low = mid;
    else high = mid - 1;
  }
  return { maxBid: low, backup };
}
