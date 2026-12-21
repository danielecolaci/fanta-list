import { Player } from '../../players/models/player.model';
import {
  AuctionConfig,
  parseAuctionConfig,
  parseSerieA,
  parseStats,
  SerieAData,
  StatLine,
  StatsData,
} from './auction-data';
import {
  createContext,
  cupPressure,
  DEFAULT_OPTIONS,
  ModelOptions,
  projectAll,
  projectPlayer,
  teamRatings,
} from './expected-points';

function player(id: string, macroRole: Player['macroRole'], team: string, quotation = 10): Player {
  return {
    id,
    originalIndex: 0,
    name: id,
    team,
    macroRole,
    roles: [],
    fvm: { value: 10, secondaryValue: null },
    quotation: { value: quotation, secondaryValue: null },
  };
}

function line(
  id: string,
  role: StatLine['role'],
  team: string,
  values: Partial<StatLine>,
): StatLine {
  return {
    id,
    name: id,
    team,
    role,
    pv: 0,
    mv: 0,
    fm: 0,
    gol: 0,
    gs: 0,
    rigS: 0,
    rigT: 0,
    ass: 0,
    amm: 0,
    esp: 0,
    ...values,
  };
}

const serieA: SerieAData = {
  season: '2026/27',
  fetchedAt: '2026-12-20',
  teams: [
    { code: 'AAA', name: 'Alfa', rigori: ['Bomber'], piazzati: ['Regista'] },
    { code: 'BBB', name: 'Beta', rigori: [], piazzati: [] },
  ],
  matches: [
    { md: 20, date: '2027-01-10', home: 'AAA', away: 'BBB' },
    { md: 21, date: '2027-01-17', home: 'BBB', away: 'AAA' },
    { md: 22, date: '2027-01-24', home: 'AAA', away: 'BBB' },
  ],
};

const stats: StatsData = {
  source: '',
  fetchedAt: '2026-12-20',
  teamGames: { AAA: 10, BBB: 10 },
  players: [
    line('Bomber', 'A', 'AAA', {
      pv: 10,
      mv: 6.5,
      fm: 9,
      gol: 8,
      rigS: 3,
      rigT: 4,
      ass: 2,
      amm: 1,
    }),
    line('Riserva', 'A', 'AAA', { pv: 2, mv: 5.8, fm: 5.8 }),
    line('Regista', 'C', 'AAA', { pv: 9, mv: 6.3, fm: 6.8, ass: 4, amm: 4 }),
    line('Muro', 'D', 'BBB', { pv: 10, mv: 6.4, fm: 6.5, amm: 2 }),
    line('PortA', 'P', 'AAA', { pv: 10, gs: 8 }),
    line('PortB', 'P', 'BBB', { pv: 10, gs: 16 }),
  ],
};

const config: AuctionConfig = {
  ourChoices: { release: [], keep: [] },
  updatedAt: '2026-12-20',
  auctionDate: '2027-01-01',
  auctionDateOptions: [],
  releaseRefund: null,
  releaseRefundNote: '',
  injuries: [{ id: 'Infortunato', until: null, note: 'Crociato' }],
  cups: [
    {
      id: 'ucl',
      name: 'Champions League',
      turnover: 0.2,
      datesEstimated: true,
      teams: { AAA: 1 },
      stages: [{ name: 'Ottavi', dates: ['2027-01-13'], reach: 1 }],
    },
  ],
};

const listone = [
  player('Bomber', 'A', 'Alfa', 30),
  player('Riserva', 'A', 'Alfa', 2),
  player('Regista', 'C', 'Alfa'),
  player('Muro', 'D', 'Beta'),
  player('Infortunato', 'C', 'Beta', 20),
  player('Portiere', 'P', 'Alfa'),
];

const rounds = [
  { fantaRound: 17, serieARound: 20 },
  { fantaRound: 18, serieARound: 21 },
  { fantaRound: 19, serieARound: 22 },
];

function options(extra: Partial<ModelOptions> = {}): ModelOptions {
  return { ...DEFAULT_OPTIONS, auctionDate: '2027-01-01', rounds, cups: false, ...extra };
}

describe('expected points model', () => {
  const context = createContext({ listone, stats, serieA, config });

  it('parses the data files strictly', () => {
    expect(parseStats(stats).players.length).toBe(6);
    expect(parseSerieA(serieA).matches.length).toBe(3);
    expect(parseAuctionConfig(config).injuries[0].until).toBeNull();
    expect(() => parseStats({ players: [{ name: 'x' }], teamGames: {} })).toThrowError(
      /non validi/,
    );
    expect(() => parseAuctionConfig({ ...config, auctionDate: '31/01/2027' })).toThrowError(
      /non validi/,
    );
  });

  it('rates teams from goals scored and conceded', () => {
    const ratings = teamRatings(stats);
    // AAA scored 8, BBB 0; BBB conceded 16, AAA 8.
    expect(ratings.get('AAA')!.attack).toBeGreaterThan(1);
    expect(ratings.get('BBB')!.defence).toBeGreaterThan(ratings.get('AAA')!.defence);
  });

  it('leaves goalkeepers out', () => {
    const all = projectAll(context, options());
    expect(all.map((p) => p.player.id)).not.toContain('Portiere');
    expect(all[0].player.id).toBe('Bomber');
  });

  it('gives a regular a high vote probability and a bench player a low one', () => {
    const bomber = projectPlayer(context, listone[0], options())!;
    const reserve = projectPlayer(context, listone[1], options())!;
    expect(bomber.pBase).toBeGreaterThan(0.8);
    expect(reserve.pBase).toBeLessThan(0.35);
    expect(bomber.fixtures.length).toBe(3);
  });

  it('values penalties for the first taker and set pieces for the first kicker', () => {
    const bomber = projectPlayer(context, listone[0], options())!;
    expect(bomber.penaltyRank).toBe(0);
    expect(bomber.parts.penalties).toBeGreaterThan(0.2);
    const regista = projectPlayer(context, listone[2], options())!;
    expect(regista.setPieceRank).toBe(0);
    expect(regista.parts.penalties).toBe(0);
  });

  it('expects more at home against a leaky defence', () => {
    const bomber = projectPlayer(context, listone[0], options())!;
    const [home, away] = bomber.fixtures;
    expect(home.home).toBeTrue();
    expect(home.xfv).toBeGreaterThan(away.xfv);
  });

  it('counts only the rounds after the auction date', () => {
    const later = projectPlayer(context, listone[0], options({ auctionDate: '2027-01-15' }))!;
    expect(later.fixtures.map((f) => f.serieARound)).toEqual([21, 22]);
  });

  it('gives no votes to a player out for the season', () => {
    const injured = projectPlayer(context, listone[4], options())!;
    expect(injured.expectedVotes).toBe(0);
    expect(injured.points).toBe(0);
    expect(injured.fixtures[0].notes).toContain('Fuori per la stagione');
  });

  it('lowers vote probability next to a cup match, within five days', () => {
    expect(cupPressure(config.cups, 'AAA', '2027-01-10').pressure).toBeCloseTo(0.2, 5);
    expect(cupPressure(config.cups, 'AAA', '2027-01-17').pressure).toBeCloseTo(0.12, 5);
    expect(cupPressure(config.cups, 'AAA', '2027-01-24').pressure).toBe(0);
    expect(cupPressure(config.cups, 'BBB', '2027-01-10').pressure).toBe(0);

    const without = projectPlayer(context, listone[2], options())!;
    const withCups = projectPlayer(context, listone[2], options({ cups: true }))!;
    expect(withCups.fixtures[0].p).toBeLessThan(without.fixtures[0].p);
    expect(withCups.fixtures[0].notes[0]).toContain('Champions League');
    expect(withCups.fixtures[2].notes).toEqual([]);
    // Far from the cup only the (slightly smaller) suspension risk changes p.
    expect(withCups.fixtures[2].p).toBeGreaterThanOrEqual(without.fixtures[2].p);
  });

  it('adds the defence modifier share for defenders only', () => {
    const muro = projectPlayer(context, listone[3], options())!;
    expect(muro.parts.modifier).not.toBe(0);
    const none = projectPlayer(context, listone[3], options({ modifierWeight: 0 }))!;
    expect(none.parts.modifier).toBe(0);
    expect(projectPlayer(context, listone[2], options())!.parts.modifier).toBe(0);
  });

  it('expects suspensions from a yellow-card habit', () => {
    const regista = projectPlayer(context, listone[2], options())!;
    // 4 yellows already: the next one is a ban.
    expect(regista.expectedBans).toBeGreaterThan(0.3);
  });

  it('measures value against the replacement', () => {
    const bomber = projectPlayer(context, listone[0], options())!;
    const higher = projectPlayer(context, listone[0], options({ replacement: 7 }))!;
    expect(bomber.value - higher.value).toBeCloseTo(bomber.expectedVotes, 6);
  });
});

describe('expected points model on the real data', () => {
  const load = async (file: string) => (await fetch(`/data/${file}`)).json();

  it('ranks sensibly and the data files are consistent', async () => {
    const [listone, rawStats, rawSerieA, rawConfig, league] = await Promise.all(
      ['listone.json', 'stats.json', 'serie-a.json', 'asta.json', 'league.json'].map(load),
    );
    const realConfig = parseAuctionConfig(rawConfig);
    const realSerieA = parseSerieA(rawSerieA);
    expect(realSerieA.matches.length).toBe(380);
    const realContext = createContext({
      listone,
      stats: parseStats(rawStats),
      serieA: realSerieA,
      config: realConfig,
    });
    for (const injury of realConfig.injuries) {
      expect(listone.some((p: Player) => p.id === injury.id))
        .withContext(injury.id)
        .toBeTrue();
    }
    const all = projectAll(realContext, {
      ...DEFAULT_OPTIONS,
      auctionDate: realConfig.auctionDate,
      rounds: league.rounds.map((r: { round: number; serieARound: number }) => ({
        fantaRound: r.round,
        serieARound: r.serieARound,
      })),
    });
    const byId = new Map(all.map((p) => [p.player.id, p]));
    expect(all.every((p) => p.role !== ('P' as string))).toBeTrue();
    expect(all.every((p) => Number.isFinite(p.value) && p.pAvg >= 0 && p.pAvg <= 1)).toBeTrue();
    expect(byId.get('A-colombo-genoa')!.points).toBe(0);
    expect(byId.get('A-noslin-lazio')!.value).toBeGreaterThan(byId.get('A-colombo-genoa')!.value);
    expect(byId.get('C-zaccagni-lazio')!.penaltyRank).toBe(0);
  });
});
