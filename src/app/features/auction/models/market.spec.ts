import { LeagueTeam } from '../../league/models/league.model';
import { Player } from '../../players/models/player.model';
import { FieldRole, PlayerProjection } from './expected-points';
import {
  forecastMarket,
  MarketTeam,
  mulberry32,
  OwnedPlayer,
  refundFor,
  releaseOdds,
  tendencyOf,
} from './market';

function projection(
  id: string,
  role: FieldRole,
  value: number,
  extra: Partial<PlayerProjection> = {},
): PlayerProjection {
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
    stat: {
      id,
      name: id,
      team: 'AAA',
      role,
      pv: 10,
      mv: 6,
      fm: 6,
      gol: 0,
      gs: 0,
      rigS: 0,
      rigT: 0,
      ass: 0,
      amm: 0,
      esp: 0,
    },
    teamGames: 12,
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
    ...extra,
  };
}

function team(id: string, credits: number): LeagueTeam {
  return { id, short: id.toUpperCase(), name: id, owners: [], credits, color: '#000', roster: [] };
}

function marketTeam(t: LeagueTeam, position: number, gapToTop: number): MarketTeam {
  return { team: t, position, points: 30 - gapToTop, gapToTop, teamsCount: 10 };
}

describe('market forecast', () => {
  it('computes refunds for every rule', () => {
    expect(refundFor('meta', 15, 8)).toBe(7);
    expect(refundFor('quotazione', 15, 8)).toBe(8);
    expect(refundFor('pieno', 15, 8)).toBe(15);
    expect(refundFor('nessuno', 15, 8)).toBe(0);
  });

  it('gives title contenders a small push and the others none', () => {
    expect(tendencyOf(marketTeam(team('a', 1), 1, 0)).factor).toBe(1.1);
    expect(tendencyOf(marketTeam(team('b', 1), 2, 20)).factor).toBe(1);
  });

  it('is reproducible with the same seed', () => {
    const a = mulberry32(7);
    const b = mulberry32(7);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
  });

  it('releases players out for the season and keeps the good ones', () => {
    const out = projection('out', 'A', 0, { injury: { until: null, note: 'Crociato' } });
    expect(releaseOdds(out, 0, 5).p).toBeGreaterThan(0.9);
    expect(releaseOdds(projection('good', 'A', 20), 0, 5).p).toBeLessThan(0.05);
    // A refund makes releasing a mediocre player more tempting.
    const meh = projection('meh', 'A', 2);
    expect(releaseOdds(meh, 20, 5).p).toBeGreaterThan(releaseOdds(meh, 0, 5).p);
  });

  describe('simulation', () => {
    const rich = team('rich', 40);
    const poor = team('poor', 0);
    const star = projection('star', 'A', 30);
    const decent = projection('decent', 'A', 12);
    const filler = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) =>
      projection(`filler${n}`, 'A', 0.5 - n * 0.01),
    );
    const injured = projection('injured', 'A', 0, { injury: { until: null, note: 'Crociato' } });
    const keeper = projection('keeper', 'A', 25);
    const owned: OwnedPlayer[] = [
      { teamId: 'rich', projection: injured, cost: 20, quotation: 5 },
      { teamId: 'rich', projection: keeper, cost: 30, quotation: 20 },
      {
        teamId: 'poor',
        projection: projection('poorInjured', 'A', 0, {
          injury: { until: null, note: 'Crociato' },
        }),
        cost: 10,
        quotation: 2,
      },
    ];
    const input = {
      teams: [marketTeam(rich, 1, 0), marketTeam(poor, 2, 5)],
      projections: [star, decent, ...filler, injured, keeper, owned[2].projection],
      owned,
    };

    it('lets the team with credits buy the best player and pay for it', () => {
      const forecast = forecastMarket(input, { refund: 'meta', runs: 200 });
      const rich = forecast.teams.find((t) => t.team.id === 'rich')!;
      expect(rich.releases[0].projection.player.id).toBe('injured');
      expect(rich.releases.map((r) => r.projection.player.id)).not.toContain('keeper');
      const starForecast = forecast.players.find((p) => p.projection.player.id === 'star')!;
      expect(starForecast.pAvailable).toBe(1);
      expect(starForecast.buyers[0].teamId).toBe('rich');
      expect(rich.budget.median).toBe(50);
    });

    it('does not let a team without credits or refunds release anyone', () => {
      const forecast = forecastMarket(input, { refund: 'nessuno', runs: 200 });
      const poor = forecast.teams.find((t) => t.team.id === 'poor')!;
      expect(poor.releases).toEqual([]);
      expect(poor.slots.A).toBe(0);
      // With a refund it can release and refill.
      const withRefund = forecastMarket(input, { refund: 'pieno', runs: 200 });
      expect(withRefund.teams.find((t) => t.team.id === 'poor')!.releases.length).toBe(1);
    });

    it('shows a scenario where purchases match releases role by role', () => {
      const forecast = forecastMarket(input, { refund: 'pieno', runs: 200 });
      for (const t of forecast.teams) {
        for (const role of ['D', 'C', 'A']) {
          const out = t.scenario.releases.filter((r) => r.projection.role === role).length;
          const into = t.scenario.buys.filter((b) => b.projection.role === role).length;
          expect(into).toBeLessThanOrEqual(out);
        }
        expect(t.scenario.share).toBeGreaterThan(0);
      }
      const rich = forecast.teams.find((t) => t.team.id === 'rich')!;
      expect(rich.scenario.releases.map((r) => r.projection.player.id)).toEqual(['injured']);
      expect(rich.scenario.buys.map((b) => b.projection.player.id)).toEqual(['star']);
    });

    it('never spends more than the budget', () => {
      const forecast = forecastMarket(input, { refund: 'meta', runs: 200 });
      for (const t of forecast.teams) expect(t.spend.p90).toBeLessThanOrEqual(t.budget.p90);
    });

    it('sells contested players above 1 credit and uncontested ones at 1', () => {
      const forecast = forecastMarket(
        { ...input, teams: [marketTeam(rich, 1, 0)], owned: owned.slice(0, 2) },
        { refund: 'meta', runs: 100 },
      );
      // Only one team is shopping: nobody bids against it.
      const starForecast = forecast.players.find((p) => p.projection.player.id === 'star')!;
      expect(starForecast.price!.median).toBe(1);
    });
  });
});
