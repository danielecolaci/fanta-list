import { Player } from '../../players/models/player.model';
import { FieldRole, PlayerProjection } from './expected-points';
import { ROSTER_SIZE } from './plan';
import { evaluateTrade, looksFair, perceived, rosterValue, suggestTrades } from './trade';

function projection(id: string, role: FieldRole, value: number, fvm = value): PlayerProjection {
  const player: Player = {
    id,
    originalIndex: 0,
    name: id,
    team: 'Alfa',
    macroRole: role,
    roles: [],
    fvm: { value: fvm, secondaryValue: null },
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

/** A full roster: D 8, C 8, A 6, values from `top` down by one. */
function roster(prefix: string, top: number): PlayerProjection[] {
  const players: PlayerProjection[] = [];
  for (const role of ['D', 'C', 'A'] as FieldRole[]) {
    for (let i = 0; i < ROSTER_SIZE[role]; i++) {
      players.push(projection(`${prefix}${role}${i}`, role, top - i));
    }
  }
  return players;
}

const REPLACEMENT: Record<FieldRole, number> = { D: 0, C: 0, A: 0 };
const find = (list: PlayerProjection[], id: string) => list.find((p) => p.player.id === id)!;

describe('trades', () => {
  it('counts the starters fully and the deep bench very little', () => {
    const ours = roster('n', 10);
    const base = rosterValue(ours, REPLACEMENT);
    const lessStarter = rosterValue(
      ours.map((p) => (p.player.id === 'nA0' ? projection('x', 'A', 0) : p)),
      REPLACEMENT,
    );
    const lessBench = rosterValue(
      ours.map((p) => (p.player.id === 'nA5' ? projection('x', 'A', 0) : p)),
      REPLACEMENT,
    );
    expect(base - lessStarter).toBeGreaterThan(base - lessBench);
  });

  it('judges the trade as a whole', () => {
    const ours = roster('n', 10);
    const theirs = roster('l', 10);
    theirs.push(projection('star', 'A', 40));
    // Two bench forwards for their star: each of ours is worth less, together we win.
    const evaluation = evaluateTrade(
      ours,
      theirs,
      [find(ours, 'nA4'), find(ours, 'nA5')],
      [find(theirs, 'star')],
      REPLACEMENT,
    );
    expect(evaluation.verdict).toBe('conviene');
    expect(evaluation.ourDelta).toBeGreaterThan(0);
    expect(evaluation.theirDelta).toBeLessThan(0);
    expect(evaluation.countDelta).toEqual({ D: 0, C: 0, A: -1 });
  });

  it('calls an even swap even and a bad one bad', () => {
    const ours = roster('n', 10);
    const theirs = roster('l', 10);
    const even = evaluateTrade(
      ours,
      theirs,
      [find(ours, 'nC0')],
      [find(theirs, 'lC0')],
      REPLACEMENT,
    );
    expect(even.verdict).toBe('pari');
    expect(even.ourDelta).toBeCloseTo(0, 6);
    const bad = evaluateTrade(
      ours,
      theirs,
      [find(ours, 'nC0')],
      [find(theirs, 'lC7')],
      REPLACEMENT,
    );
    expect(bad.verdict).toBe('non-conviene');
  });

  it('sees packages the way people do: the best piece counts most', () => {
    const star = projection('star', 'A', 30, 100);
    const two = [projection('a', 'A', 20, 55), projection('b', 'A', 20, 55)];
    expect(perceived(two)).toBeLessThan(perceived([star]) * 1);
    expect(looksFair(two, [star])).toBeFalse();
    expect(looksFair([projection('c', 'A', 10, 110)], [star])).toBeTrue();
  });

  it('suggests trades they would accept and that make us better', () => {
    const ours = roster('n', 10);
    // A forward who looks great but the model rates low: the bait.
    ours[ours.findIndex((p) => p.player.id === 'nA0')] = projection('bait', 'A', 10, 200);
    const theirs = roster('l', 10);
    theirs.push(projection('gem', 'A', 40, 150));
    const suggestions = suggestTrades(ours, new Map([['rivals', theirs]]), REPLACEMENT);
    expect(suggestions.length).toBeGreaterThan(0);
    const best = suggestions[0];
    expect(best.give.map((p) => p.player.id)).toContain('bait');
    expect(best.get.map((p) => p.player.id)).toContain('gem');
    for (const s of suggestions) {
      expect(s.evaluation.ourDelta).toBeGreaterThan(0);
      expect(looksFair(s.give, s.get)).toBeTrue();
    }
  });

  it('never offers the players we keep', () => {
    const ours = roster('n', 10);
    ours[ours.findIndex((p) => p.player.id === 'nA0')] = projection('bait', 'A', 10, 200);
    const theirs = roster('l', 10);
    theirs.push(projection('gem', 'A', 40, 150));
    const suggestions = suggestTrades(
      ours,
      new Map([['rivals', theirs]]),
      REPLACEMENT,
      new Set(['bait']),
    );
    expect(suggestions.every((s) => s.give.every((p) => p.player.id !== 'bait'))).toBeTrue();
  });
});
