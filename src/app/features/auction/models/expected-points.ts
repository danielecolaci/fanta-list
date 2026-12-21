/**
 * Expected-points model for the repair auction (defenders, midfielders, forwards).
 *
 * For every remaining fanta round it estimates two numbers per player:
 *  - p:   the probability the player gets a vote in that Serie A matchday;
 *  - xfv: the fantavoto he is expected to get when he does.
 * The season value is the sum over the rounds of p × (xfv + defence modifier share),
 * and the value over replacement subtracts what a bench player would give instead.
 *
 * Everything observed this season is shrunk towards a prior (by role, and by how the
 * listone prices the player), so that a player with 3 votes does not look like a star.
 */
import { Player } from '../../players/models/player.model';
import { AuctionConfig, Cup, nameKey, SerieAData, StatLine, StatsData } from './auction-data';

export type FieldRole = 'D' | 'C' | 'A';
export const FIELD_ROLES: readonly FieldRole[] = ['D', 'C', 'A'];

/** Classic bonus and malus. */
export const BONUS = {
  goal: 3,
  assist: 1,
  yellow: -0.5,
  red: -1,
  penaltyMissed: -3,
} as const;

/** Model constants, kept in one place so the verification page can show them. */
export const MODEL = {
  /** Prior matches of weight for vote probability, per-vote rates and average vote. */
  kVotes: 4,
  kRates: 8,
  /** Red cards are rare: one in 15 matches says little. */
  kReds: 30,
  kVote: 6,
  /** Matches of weight for team attack and defence ratings. */
  kTeam: 8,
  /** Penalty conversion rate in Serie A. */
  penaltyConversion: 0.78,
  /** Share of team penalties for the 1st, 2nd and 3rd taker in fantacalcio.it's list. */
  takerShare: [0.78, 0.15, 0.05],
  /** Extra assists per match for the 1st, 2nd and 3rd set-piece taker. */
  setPieceAssist: [0.03, 0.015, 0.0075],
  homeBonus: 0.08,
  homeVote: 0.05,
  /** Days around a cup match that cause turnover, with their weight. */
  cupWindow: [1, 1, 1, 1, 0.6, 0.3] as readonly number[],
  /** Serie A bans: one every 5 yellows (approximately, the thresholds tighten later). */
  yellowsPerBan: 5,
  /** Rounds of reduced availability after an injury's expected return. */
  comebackDays: 7,
  comebackFactor: 0.5,
} as const;

/**
 * What a player of this role and this market value usually does, per match with a vote.
 * Calibrated on Serie A 2026-27 by FVM percentile within the role (FVM reflects past
 * seasons too): a top player is expected to bring bonuses even in a bad patch.
 */
const PEDIGREE_PCT = [0.25, 0.625, 0.825, 0.935, 0.985] as const;
const ROLE_PRIOR: Record<
  FieldRole,
  { vote: readonly number[]; goals: readonly number[]; assists: readonly number[]; yellows: number }
> = {
  D: {
    vote: [5.75, 5.8, 5.92, 6.05, 6.25],
    goals: [0.015, 0.029, 0.056, 0.067, 0.1],
    assists: [0.03, 0.045, 0.073, 0.12, 0.2],
    yellows: 0.22,
  },
  C: {
    vote: [5.8, 5.92, 6.05, 6.25, 6.35],
    goals: [0.046, 0.083, 0.114, 0.25, 0.38],
    assists: [0.048, 0.084, 0.13, 0.14, 0.19],
    yellows: 0.2,
  },
  A: {
    vote: [5.75, 5.95, 6.05, 6.4, 6.55],
    goals: [0.07, 0.155, 0.3, 0.55, 0.75],
    assists: [0.042, 0.09, 0.1, 0.15, 0.2],
    yellows: 0.1,
  },
};

/** Linear interpolation of a pedigree table at a percentile. */
export function pedigree(table: readonly number[], pct: number): number {
  if (pct <= PEDIGREE_PCT[0]) return table[0];
  for (let i = 1; i < PEDIGREE_PCT.length; i++) {
    if (pct <= PEDIGREE_PCT[i]) {
      const t = (pct - PEDIGREE_PCT[i - 1]) / (PEDIGREE_PCT[i] - PEDIGREE_PCT[i - 1]);
      return table[i - 1] + t * (table[i] - table[i - 1]);
    }
  }
  return table[table.length - 1];
}

export interface ModelInput {
  listone: readonly Player[];
  stats: StatsData;
  serieA: SerieAData;
  config: AuctionConfig;
}

export interface ModelOptions {
  /** Rounds played on or after this date count. */
  auctionDate: string;
  /** Fanta rounds and the Serie A matchday each one uses. */
  rounds: readonly { fantaRound: number; serieARound: number }[];
  cups: boolean;
  /** Fantavoto a bench player gives instead, for the value over replacement. */
  replacement: number;
  /** Defence modifier points per point of a defender's vote above 6. */
  modifierWeight: number;
}

export const DEFAULT_OPTIONS: Omit<ModelOptions, 'auctionDate' | 'rounds'> = {
  cups: true,
  replacement: 6,
  modifierWeight: 1,
};

export interface TeamRating {
  code: string;
  games: number;
  goalsFor: number;
  goalsAgainst: number;
  /** Goals scored per match relative to the league average (shrunk). */
  attack: number;
  /** Goals conceded per match relative to the league average (shrunk). Above 1 = leaky. */
  defence: number;
  penaltiesPerMatch: number;
}

export interface FixtureProjection {
  fantaRound: number;
  serieARound: number;
  date: string;
  opponent: string;
  home: boolean;
  /** Probability of a vote. */
  p: number;
  /** Expected fantavoto when he plays, defence modifier share included. */
  xfv: number;
  /** Why p is lower than usual, if it is. */
  notes: string[];
}

export interface PlayerProjection {
  player: Player;
  role: FieldRole;
  /** Serie A team code. */
  team: string;
  stat: StatLine | null;
  teamGames: number;
  /** Vote probability before calendar, cups, bans and injuries. */
  pBase: number;
  /** Average vote probability over the remaining rounds. */
  pAvg: number;
  /** Expected parts of the fantavoto per match played (averaged over the remaining fixtures). */
  parts: {
    vote: number;
    goals: number;
    assists: number;
    penalties: number;
    cards: number;
    modifier: number;
  };
  /** Expected fantavoto when playing, modifier included. */
  xfv: number;
  expectedVotes: number;
  expectedBans: number;
  /** Sum of p × xfv over the remaining rounds. */
  points: number;
  /** Points above a replacement over the remaining rounds. */
  value: number;
  penaltyRank: number | null;
  setPieceRank: number | null;
  injury: { until: string | null; note: string } | null;
  fixtures: FixtureProjection[];
}

export interface ModelContext {
  input: ModelInput;
  ratings: Map<string, TeamRating>;
  statsById: Map<string, StatLine>;
  quotationPct: Map<string, number>;
  /** Percentile of the FVM within the role: the player's pedigree. */
  fvmPct: Map<string, number>;
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const shrink = (observed: number, n: number, prior: number, k: number) =>
  (observed + prior * k) / (n + k);
const DAY = 86_400_000;
const dayDiff = (a: string, b: string) => Math.round((Date.parse(a) - Date.parse(b)) / DAY);

export function teamRatings(stats: StatsData): Map<string, TeamRating> {
  const raw = new Map<string, { goalsFor: number; goalsAgainst: number; penalties: number }>();
  for (const code of Object.keys(stats.teamGames)) {
    raw.set(code, { goalsFor: 0, goalsAgainst: 0, penalties: 0 });
  }
  for (const line of stats.players) {
    const entry = raw.get(line.team);
    if (!entry) continue;
    entry.goalsFor += line.gol;
    entry.penalties += line.rigT;
    if (line.role === 'P') entry.goalsAgainst += line.gs;
  }
  let games = 0;
  let goals = 0;
  let penalties = 0;
  for (const [code, entry] of raw) {
    games += stats.teamGames[code];
    goals += entry.goalsFor;
    penalties += entry.penalties;
  }
  const goalsPerMatch = games ? goals / games : 1.3;
  const penaltiesPerMatch = games ? penalties / games : 0.25;
  const ratings = new Map<string, TeamRating>();
  for (const [code, entry] of raw) {
    const n = stats.teamGames[code];
    ratings.set(code, {
      code,
      games: n,
      goalsFor: entry.goalsFor,
      goalsAgainst: entry.goalsAgainst,
      attack: shrink(entry.goalsFor, n, goalsPerMatch, MODEL.kTeam) / goalsPerMatch,
      defence: shrink(entry.goalsAgainst, n, goalsPerMatch, MODEL.kTeam) / goalsPerMatch,
      penaltiesPerMatch: shrink(entry.penalties, n, penaltiesPerMatch, MODEL.kTeam),
    });
  }
  return ratings;
}

export function createContext(input: ModelInput): ModelContext {
  const statsById = new Map<string, StatLine>();
  for (const line of input.stats.players) if (line.id) statsById.set(line.id, line);

  // Percentile of each player's quotation within his role: the market's view of him.
  const quotationPct = percentiles(input.listone, (p) => p.quotation.value);
  const fvmPct = percentiles(input.listone, (p) => p.fvm.value);
  return { input, ratings: teamRatings(input.stats), statsById, quotationPct, fvmPct };
}

function percentiles(listone: readonly Player[], key: (p: Player) => number): Map<string, number> {
  const result = new Map<string, number>();
  for (const role of FIELD_ROLES) {
    const players = listone.filter((p) => p.macroRole === role);
    const sorted = players.map(key).sort((a, b) => a - b);
    for (const player of players) {
      const below = sorted.filter((q) => q < key(player)).length;
      const equal = sorted.filter((q) => q === key(player)).length;
      result.set(player.id, (below + equal / 2) / sorted.length);
    }
  }
  return result;
}

/** Share of a Serie A match's votes the team's players lose to cup turnover (0 to 1). */
export function cupPressure(
  cups: readonly Cup[],
  team: string,
  date: string,
): {
  pressure: number;
  notes: string[];
} {
  let keep = 1;
  // Closest cup match per stage, for the notes.
  const closest = new Map<string, number>();
  for (const cup of cups) {
    const inCup = cup.teams[team];
    if (!inCup) continue;
    for (const stage of cup.stages) {
      const dates = stage.teamDates?.[team] ?? stage.dates;
      for (const cupDate of dates) {
        const days = Math.abs(dayDiff(date, cupDate));
        const weight = MODEL.cupWindow[days] ?? 0;
        if (!weight) continue;
        const reach = stage.teamReach?.[team] ?? stage.reach;
        keep *= 1 - cup.turnover * weight * inCup * reach;
        const label = `${cup.name}, ${stage.name.toLowerCase()}`;
        closest.set(label, Math.min(days, closest.get(label) ?? Infinity));
      }
    }
  }
  const notes = [...closest].map(([label, days]) => `${label} a ${days} gg`);
  return { pressure: 1 - keep, notes };
}

function takerRank(list: readonly string[], player: Player): number | null {
  const key = nameKey(player.name);
  const index = list.findIndex((name) => nameKey(name) === key);
  return index === -1 ? null : index;
}

export function projectPlayer(
  context: ModelContext,
  player: Player,
  options: ModelOptions,
): PlayerProjection | null {
  const role = player.macroRole;
  if (role === 'P') return null;
  const { input, ratings } = context;
  const serieATeam = input.serieA.teams.find((team) => team.name === player.team);
  if (!serieATeam) return null;
  const team = serieATeam.code;
  const rating = ratings.get(team);
  if (!rating) return null;

  const stat = context.statsById.get(player.id) ?? null;
  const pv = stat?.pv ?? 0;
  const games = input.stats.teamGames[team] ?? 0;
  const pct = context.quotationPct.get(player.id) ?? 0.5;
  const prior = ROLE_PRIOR[role];
  const fvmPct = context.fvmPct.get(player.id) ?? 0.5;

  // Vote probability: share of the team's matches with a vote, shrunk to a prior set by price.
  const pPrior = 0.25 + 0.6 * pct;
  const pBase = clamp(shrink(pv, games, pPrior, MODEL.kVotes), 0, 0.97);

  // Per-vote rates.
  const penaltyGoals = stat?.rigS ?? 0;
  const goalsRate = shrink(
    (stat?.gol ?? 0) - penaltyGoals,
    pv,
    pedigree(prior.goals, fvmPct),
    MODEL.kRates,
  );
  const setPieceRank = takerRank(serieATeam.piazzati, player);
  const assistsRate =
    shrink(stat?.ass ?? 0, pv, pedigree(prior.assists, fvmPct), MODEL.kRates) +
    (setPieceRank === null ? 0 : MODEL.setPieceAssist[setPieceRank] * 0.5);
  const yellowsRate = shrink(stat?.amm ?? 0, pv, prior.yellows, MODEL.kRates);
  const redsRate = shrink(stat?.esp ?? 0, pv, 0.01, MODEL.kReds);
  const vote = shrink((stat?.mv ?? 0) * pv, pv, pedigree(prior.vote, fvmPct), MODEL.kVote);

  // Penalties: the team's rate × the player's share × net value of a kick.
  const penaltyRank = takerRank(serieATeam.rigori, player);
  const listShare = penaltyRank === null ? 0 : MODEL.takerShare[penaltyRank];
  const teamPenalties = input.stats.players
    .filter((line) => line.team === team)
    .reduce((sum, line) => sum + line.rigT, 0);
  const observedShare = teamPenalties ? (stat?.rigT ?? 0) / teamPenalties : 0;
  const listWeight = teamPenalties >= 3 ? 0.6 : 0.85;
  // The observed share counts all the team's matches: rescale it to the ones he played.
  const presence = games ? Math.max(pv / games, 0.3) : 1;
  const share = listWeight * listShare + (1 - listWeight) * Math.min(1, observedShare / presence);
  const kickValue =
    MODEL.penaltyConversion * BONUS.goal + (1 - MODEL.penaltyConversion) * BONUS.penaltyMissed;
  const penalties = rating.penaltiesPerMatch * share * kickValue;

  const cards = yellowsRate * BONUS.yellow + redsRate * BONUS.red;

  const injuryEntry = input.config.injuries.find((injury) => injury.id === player.id) ?? null;
  const injury = injuryEntry ? { until: injuryEntry.until, note: injuryEntry.note } : null;

  const matchesByMd = new Map<number, (typeof input.serieA.matches)[number]>();
  for (const match of input.serieA.matches) {
    if (match.home === team || match.away === team) matchesByMd.set(match.md, match);
  }

  const fixtures: FixtureProjection[] = [];
  const partsSum = { vote: 0, goals: 0, assists: 0, penalties: 0, cards: 0, modifier: 0 };
  for (const round of options.rounds) {
    const match = matchesByMd.get(round.serieARound);
    if (!match || match.date < options.auctionDate) continue;
    const home = match.home === team;
    const opponentCode = home ? match.away : match.home;
    const opponent = ratings.get(opponentCode);
    const oppDefence = opponent?.defence ?? 1;
    const oppAttack = opponent?.attack ?? 1;

    const voteShift =
      (home ? MODEL.homeVote : -MODEL.homeVote) +
      (role === 'D' ? -0.3 * (oppAttack - 1) : 0.25 * (oppDefence - 1));
    const attackMultiplier = (home ? 1 + MODEL.homeBonus : 1 - MODEL.homeBonus) * oppDefence;
    const parts = {
      vote: vote + voteShift,
      goals: goalsRate * BONUS.goal * attackMultiplier,
      assists: assistsRate * BONUS.assist * attackMultiplier,
      penalties: penalties * (home ? 1.05 : 0.95),
      cards,
      modifier: role === 'D' ? options.modifierWeight * (vote + voteShift - 6) : 0,
    };

    const notes: string[] = [];
    let p = pBase;
    if (injury) {
      if (injury.until === null || match.date < injury.until) {
        p = 0;
        notes.push(
          injury.until === null ? 'Fuori per la stagione' : `Infortunato fino al ${injury.until}`,
        );
      } else if (dayDiff(match.date, injury.until) < MODEL.comebackDays) {
        p *= MODEL.comebackFactor;
        notes.push('Rientro da infortunio');
      }
    }
    if (options.cups && p > 0) {
      const cup = cupPressure(input.config.cups, team, match.date);
      if (cup.pressure > 0) {
        // Regulars rotate less than squad players.
        p *= 1 - cup.pressure * clamp(1.25 - pBase, 0.2, 1);
        notes.push(...cup.notes);
      }
    }
    const xfv =
      parts.vote + parts.goals + parts.assists + parts.penalties + parts.cards + parts.modifier;
    fixtures.push({
      fantaRound: round.fantaRound,
      serieARound: round.serieARound,
      date: match.date,
      opponent: opponentCode,
      home,
      p,
      xfv,
      notes,
    });
    for (const key of Object.keys(partsSum) as (keyof typeof partsSum)[])
      partsSum[key] += parts[key];
  }

  // Suspensions: expected bans over the remaining matches, spread evenly.
  const plannedVotes = fixtures.reduce((sum, f) => sum + f.p, 0);
  const currentYellows = stat?.amm ?? 0;
  const towardsBan = currentYellows % MODEL.yellowsPerBan;
  const expectedBans =
    fixtures.length === 0
      ? 0
      : (yellowsRate * plannedVotes) / MODEL.yellowsPerBan +
        (towardsBan === 4 ? 0.6 : towardsBan === 3 ? 0.2 : 0) * Math.min(1, plannedVotes / 3) +
        redsRate * plannedVotes;
  const banFactor = fixtures.length ? clamp(1 - expectedBans / fixtures.length, 0.5, 1) : 1;
  if (banFactor < 1) for (const fixture of fixtures) fixture.p *= banFactor;

  const n = fixtures.length || 1;
  const parts = {
    vote: partsSum.vote / n,
    goals: partsSum.goals / n,
    assists: partsSum.assists / n,
    penalties: partsSum.penalties / n,
    cards: partsSum.cards / n,
    modifier: partsSum.modifier / n,
  };
  const expectedVotes = fixtures.reduce((sum, f) => sum + f.p, 0);
  const points = fixtures.reduce((sum, f) => sum + f.p * f.xfv, 0);
  const value = fixtures.reduce((sum, f) => sum + f.p * (f.xfv - options.replacement), 0);
  return {
    player,
    role,
    team,
    stat,
    teamGames: games,
    pBase,
    pAvg: fixtures.length ? expectedVotes / fixtures.length : 0,
    parts,
    xfv: expectedVotes ? points / expectedVotes : parts.vote + parts.goals + parts.assists,
    expectedVotes: expectedVotes,
    expectedBans: expectedBans,
    points: points,
    value: value,
    penaltyRank,
    setPieceRank,
    injury,
    fixtures,
  };
}

export function projectAll(context: ModelContext, options: ModelOptions): PlayerProjection[] {
  const projections: PlayerProjection[] = [];
  for (const player of context.input.listone) {
    const projection = projectPlayer(context, player, options);
    if (projection) projections.push(projection);
  }
  return projections.sort((a, b) => b.value - a.value);
}
