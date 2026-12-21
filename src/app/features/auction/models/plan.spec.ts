import { Player } from '../../players/models/player.model';
import { FieldRole, PlayerProjection } from './expected-points';
import {
  bestBuys,
  bidAdvice,
  BuyState,
  gainAt,
  OwnedForPlan,
  planAuction,
  PlanCandidate,
  ROSTER_SIZE,
} from './plan';

function projection(id: string, role: FieldRole, value: number): PlayerProjection {
  const player: Player = {
    id,
    originalIndex: 0,
    name: id,
    team: 'Alfa',
    macroRole: role,
    roles: [],
    fvm: { value: 1, secondaryValue: null },
    quotation: { value: 1, secondaryValue: null },
  };
  return {
    player,
    role,
    team: 'AAA',
    stat: null,
    teamGames: 10,
    pBase: 0.8,
    pAvg: 0.8,
    parts: { vote: 6, goals: 0, assists: 0, penalties: 0, cards: 0, modifier: 0 },
    xfv: 6,
    expectedVotes: 10,
    expectedBans: 0,
    points: 60,
    value,
    penaltyRank: null,
    setPieceRank: null,
    injury: null,
    fixtures: [],
  };
}

/** A full roster: D 8, C 8, A 6, all of the given value. */
function roster(value: number, refund = 0): OwnedForPlan[] {
  const owned: OwnedForPlan[] = [];
  for (const role of ['D', 'C', 'A'] as FieldRole[]) {
    for (let i = 0; i < ROSTER_SIZE[role]; i++) {
      owned.push({ projection: projection(`${role}${i}`, role, value - i), refund, cost: 10 });
    }
  }
  return owned;
}

function candidate(id: string, role: FieldRole, value: number, price: number): PlanCandidate {
  return { projection: projection(id, role, value), price, pAvailable: 1, owner: null };
}

describe('auction plan', () => {
  it('changes nothing when nothing better is affordable', () => {
    const plan = planAuction({
      credits: 5,
      owned: roster(10),
      candidates: [candidate('star', 'A', 30, 50)],
    })!;
    expect(plan.releases).toEqual([]);
    expect(plan.buy.buys).toEqual([]);
    expect(plan.buy.value).toBeCloseTo(plan.baseValue, 6);
  });

  it('releases the worst forward to buy a much better one it can afford', () => {
    const plan = planAuction({
      credits: 20,
      owned: roster(10),
      candidates: [candidate('star', 'A', 30, 15), candidate('cheap', 'C', 4, 1)],
    })!;
    expect(plan.releases.map((r) => r.owned.projection.player.id)).toEqual(['A5']);
    expect(plan.buy.buys.map((b) => b.projection.player.id)).toEqual(['star']);
    expect(plan.buy.spent).toBe(15);
    expect(plan.buy.value).toBeGreaterThan(plan.baseValue);
    // Every role stays complete.
    for (const role of ['D', 'C', 'A'] as FieldRole[]) {
      expect(plan.buy.picks[role].length).toBe(ROSTER_SIZE[role]);
    }
  });

  it('uses refunds to afford what credits alone do not', () => {
    const owned = roster(10, 20);
    const candidates = [candidate('star', 'A', 30, 25)];
    const noRefund = planAuction({ credits: 5, owned: roster(10, 0), candidates })!;
    expect(noRefund.buy.buys).toEqual([]);
    const withRefund = planAuction({ credits: 5, owned, candidates })!;
    expect(withRefund.buy.buys.map((b) => b.projection.player.id)).toEqual(['star']);
  });

  it('fills open slots and never exceeds the budget', () => {
    const state: BuyState = {
      budget: 10,
      kept: {
        D: roster(10)
          .filter((o) => o.projection.role === 'D')
          .map((o) => ({ projection: o.projection, price: 0 })),
        C: roster(10)
          .filter((o) => o.projection.role === 'C')
          .map((o) => ({ projection: o.projection, price: 0 })),
        A: roster(10)
          .filter((o) => o.projection.role === 'A')
          .slice(0, 4)
          .map((o) => ({ projection: o.projection, price: 0 })),
      },
      candidates: [
        candidate('a1', 'A', 20, 8),
        candidate('a2', 'A', 18, 6),
        candidate('a3', 'A', 5, 1),
      ],
      filler: { D: 0, C: 0, A: 0 },
    };
    const plan = bestBuys(state)!;
    expect(plan.spent).toBeLessThanOrEqual(10);
    expect(plan.picks.A.length).toBe(6);
    // 8 + 6 is over budget: the best affordable pair is a1 + a3 (9) or a2 + a3 (7).
    expect(plan.buys.map((b) => b.projection.player.id).sort()).toEqual(['a1', 'a3']);

    const advice = bidAdvice(state, 'a1');
    expect(advice.maxBid).toBeGreaterThanOrEqual(8);
    expect(advice.maxBid).toBeLessThanOrEqual(9);
    expect(advice.backup?.projection.player.id).toBe('a2');
    // Nothing to gain from a player worse than the filler: let him go.
    expect(bidAdvice({ ...state, filler: { D: 0, C: 0, A: 6 } }, 'a3').maxBid).toBe(0);
  });

  it('applies our releases and never releases a player we keep', () => {
    const owned = roster(10, 20);
    const candidates = [candidate('star', 'A', 30, 25)];
    const kept = planAuction(
      { credits: 5, owned, candidates },
      { keep: new Set(['A0', 'A1', 'A2', 'A3', 'A4', 'A5']) },
    )!;
    expect(kept.releases).toEqual([]);
    const forced = planAuction(
      { credits: 5, owned, candidates },
      { release: new Set(['D0']), keep: new Set(owned.map((o) => o.projection.player.id)) },
    )!;
    expect(forced.releases.map((r) => [r.owned.projection.player.id, r.decided])).toEqual([
      ['D0', true],
    ]);
    // The free defender slot is filled.
    expect(forced.buy.picks.D.length).toBe(ROSTER_SIZE.D);
  });

  it('counts what we already bought and what others took', () => {
    const owned = roster(10).filter((o) => o.projection.player.id !== 'A5');
    const star = candidate('star', 'A', 30, 25);
    const other = candidate('other', 'A', 20, 10);
    const plan = planAuction(
      { credits: 40, owned, candidates: [star, other] },
      { bought: [{ candidate: star, price: 35 }], gone: new Set(['other']) },
      false,
    )!;
    expect(plan.buy.budget).toBe(5);
    expect(plan.buy.buys).toEqual([]);
    expect(plan.buy.picks.A.some((p) => p.projection?.player.id === 'star')).toBeTrue();
  });

  it('measures what a player adds at a given price', () => {
    const state: BuyState = {
      budget: 30,
      kept: { D: [], C: [], A: [] },
      candidates: [candidate('a', 'A', 10, 2)],
      filler: { D: -1, C: -1, A: -1 },
    };
    expect(gainAt(state, 'a', 2)).toBeGreaterThan(0);
    // Too expensive to still complete the roster.
    expect(gainAt(state, 'a', 25)).toBe(-Infinity);
  });
});
