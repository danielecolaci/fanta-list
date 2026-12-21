/** Data read by the repair-auction model: season statistics, Serie A calendar, settings. */

export type StatRole = 'P' | 'D' | 'C' | 'A';

/** One row of fantacalcio.it's season statistics. Rates are over matches with a vote. */
export interface StatLine {
  /** Listone id, or null when the player is not in the listone. */
  id: string | null;
  name: string;
  /** Three-letter Serie A team code, e.g. LAZ. */
  team: string;
  role: StatRole;
  /** Partite a voto. */
  pv: number;
  /** Media voto. */
  mv: number;
  /** Fantamedia. */
  fm: number;
  gol: number;
  /** Goals conceded (goalkeepers only). */
  gs: number;
  rigS: number;
  rigT: number;
  ass: number;
  amm: number;
  esp: number;
}

export interface StatsData {
  source: string;
  fetchedAt: string;
  /** Serie A matches played so far, per team code. */
  teamGames: Record<string, number>;
  players: StatLine[];
}

export interface SerieATeam {
  code: string;
  /** Name as used by the listone and the league rosters, e.g. Lazio. */
  name: string;
  /** Penalty takers in order. */
  rigori: string[];
  /** Free-kick and corner takers in order. */
  piazzati: string[];
}

export interface SerieAMatch {
  md: number;
  date: string;
  home: string;
  away: string;
  score?: [number, number];
}

export interface SerieAData {
  season: string;
  fetchedAt: string;
  teams: SerieATeam[];
  matches: SerieAMatch[];
}

export interface Injury {
  id: string;
  /** First day the player is available again; null means out for the season. */
  until: string | null;
  note: string;
}

export interface CupStage {
  name: string;
  dates: string[];
  /** Per-team dates when the teams of one stage play on different days. */
  teamDates?: Record<string, string[]>;
  /** Probability that a team still in the cup gets to this stage. */
  reach: number;
  /** Per-team probability, when some teams are already through and others are not. */
  teamReach?: Record<string, number>;
  note?: string;
}

export interface Cup {
  id: string;
  name: string;
  /** Share of a regular's Serie A votes lost next to a cup match (before scaling). */
  turnover: number;
  datesEstimated: boolean;
  /** Teams in the cup, with the probability they are still in at the first stage listed. */
  teams: Record<string, number>;
  teamsIncomplete?: boolean;
  stages: CupStage[];
}

export interface AuctionConfig {
  updatedAt: string;
  auctionDate: string;
  auctionDateOptions: string[];
  releaseRefund: string | null;
  releaseRefundNote: string;
  injuries: Injury[];
  cups: Cup[];
  /** Our decisions so far: players we release for sure and players we never release. */
  ourChoices: { release: string[]; keep: string[] };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function fail(what: string): never {
  throw new Error(`Dati per l'asta non validi: ${what}.`);
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const ROLES: readonly StatRole[] = ['P', 'D', 'C', 'A'];
const NUMERIC_STATS = ['pv', 'mv', 'fm', 'gol', 'gs', 'rigS', 'rigT', 'ass', 'amm', 'esp'] as const;

export function parseStats(data: unknown): StatsData {
  if (!isRecord(data) || !Array.isArray(data['players']) || !isRecord(data['teamGames'])) {
    fail('statistiche');
  }
  const players = data['players'].map((row, index): StatLine => {
    if (
      !isRecord(row) ||
      typeof row['name'] !== 'string' ||
      typeof row['team'] !== 'string' ||
      !ROLES.includes(row['role'] as StatRole) ||
      !(row['id'] === null || typeof row['id'] === 'string') ||
      NUMERIC_STATS.some((key) => typeof row[key] !== 'number' || !Number.isFinite(row[key]))
    ) {
      fail(`statistica ${index + 1}`);
    }
    return row as unknown as StatLine;
  });
  const teamGames = data['teamGames'] as Record<string, unknown>;
  for (const [team, games] of Object.entries(teamGames)) {
    if (typeof games !== 'number' || games < 0) fail(`partite giocate di ${team}`);
  }
  return {
    source: String(data['source'] ?? ''),
    fetchedAt: String(data['fetchedAt'] ?? ''),
    teamGames: teamGames as Record<string, number>,
    players,
  };
}

export function parseSerieA(data: unknown): SerieAData {
  if (!isRecord(data) || !Array.isArray(data['teams']) || !Array.isArray(data['matches'])) {
    fail('calendario di Serie A');
  }
  const teams = data['teams'].map((team, index): SerieATeam => {
    if (
      !isRecord(team) ||
      typeof team['code'] !== 'string' ||
      typeof team['name'] !== 'string' ||
      !Array.isArray(team['rigori']) ||
      !Array.isArray(team['piazzati'])
    ) {
      fail(`squadra di Serie A ${index + 1}`);
    }
    return team as unknown as SerieATeam;
  });
  const codes = new Set(teams.map((team) => team.code));
  const matches = data['matches'].map((match, index): SerieAMatch => {
    if (
      !isRecord(match) ||
      typeof match['md'] !== 'number' ||
      typeof match['date'] !== 'string' ||
      !ISO_DATE.test(match['date']) ||
      !codes.has(match['home'] as string) ||
      !codes.has(match['away'] as string)
    ) {
      fail(`partita di Serie A ${index + 1}`);
    }
    return match as unknown as SerieAMatch;
  });
  return {
    season: String(data['season'] ?? ''),
    fetchedAt: String(data['fetchedAt'] ?? ''),
    teams,
    matches,
  };
}

export function parseAuctionConfig(data: unknown): AuctionConfig {
  if (
    !isRecord(data) ||
    typeof data['auctionDate'] !== 'string' ||
    !ISO_DATE.test(data['auctionDate']) ||
    !Array.isArray(data['injuries']) ||
    !Array.isArray(data['cups'])
  ) {
    fail('impostazioni');
  }
  for (const injury of data['injuries']) {
    if (
      !isRecord(injury) ||
      typeof injury['id'] !== 'string' ||
      !(
        injury['until'] === null ||
        (typeof injury['until'] === 'string' && ISO_DATE.test(injury['until']))
      )
    ) {
      fail('infortuni');
    }
  }
  for (const cup of data['cups']) {
    if (
      !isRecord(cup) ||
      typeof cup['turnover'] !== 'number' ||
      !isRecord(cup['teams']) ||
      !Array.isArray(cup['stages']) ||
      cup['stages'].some(
        (stage) =>
          !isRecord(stage) ||
          typeof stage['reach'] !== 'number' ||
          !Array.isArray(stage['dates']) ||
          stage['dates'].some((date) => typeof date !== 'string' || !ISO_DATE.test(date)),
      )
    ) {
      fail('coppe');
    }
  }
  return {
    updatedAt: String(data['updatedAt'] ?? ''),
    auctionDate: data['auctionDate'],
    auctionDateOptions: Array.isArray(data['auctionDateOptions'])
      ? data['auctionDateOptions'].filter(
          (d): d is string => typeof d === 'string' && ISO_DATE.test(d),
        )
      : [],
    releaseRefund: typeof data['releaseRefund'] === 'string' ? data['releaseRefund'] : null,
    releaseRefundNote: String(data['releaseRefundNote'] ?? ''),
    injuries: data['injuries'] as Injury[],
    cups: data['cups'] as Cup[],
    ourChoices: {
      release: idList(isRecord(data['ourChoices']) ? data['ourChoices']['release'] : null),
      keep: idList(isRecord(data['ourChoices']) ? data['ourChoices']['keep'] : null),
    },
  };
}

function idList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : [];
}

/** Same folding the data scripts use to match names: no accents, case, spaces or dots. */
export function nameKey(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[\s.'’`-]/g, '');
}
