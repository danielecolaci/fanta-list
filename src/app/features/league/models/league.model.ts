export type RosterRole = 'P' | 'D' | 'C' | 'A';
export type MatchOutcome = 'V' | 'N' | 'P';

export interface RosterPlayer {
  role: RosterRole;
  name: string;
  team: string;
  quotation: number;
  fvm: number;
  cost: number;
}

export interface LeagueTeam {
  id: string;
  short: string;
  name: string;
  owners: string[];
  credits: number;
  color: string;
  roster: RosterPlayer[];
}

export interface MatchResult {
  homeGoals: number;
  awayGoals: number;
  homeScore: number;
  awayScore: number;
}

export interface LeagueMatch {
  home: string;
  away: string;
  result: MatchResult | null;
}

export interface LeagueRound {
  round: number;
  serieARound: number;
  matches: LeagueMatch[];
}

export interface LeagueInfo {
  name: string;
  competition: string;
  budget: number;
  myTeamId: string;
  updatedAt: string;
}

export interface League {
  league: LeagueInfo;
  teams: LeagueTeam[];
  rounds: LeagueRound[];
}

export interface StandingRow {
  position: number;
  team: LeagueTeam;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDifference: number;
  points: number;
  totalScore: number;
  form: MatchOutcome[];
}

/** One match seen from a single team's side. */
export interface TeamFixture {
  round: LeagueRound;
  match: LeagueMatch;
  home: boolean;
  opponent: LeagueTeam;
  goalsFor: number | null;
  goalsAgainst: number | null;
  scoreFor: number | null;
  scoreAgainst: number | null;
  outcome: MatchOutcome | null;
}

export const ROSTER_ROLES: ReadonlyArray<{ value: RosterRole; label: string; short: string }> = [
  { value: 'P', label: 'Portieri', short: 'Por' },
  { value: 'D', label: 'Difensori', short: 'Dif' },
  { value: 'C', label: 'Centrocampisti', short: 'Cen' },
  { value: 'A', label: 'Attaccanti', short: 'Att' },
];

export const OUTCOME_LABELS: Record<MatchOutcome, string> = {
  V: 'Vittoria',
  N: 'Pareggio',
  P: 'Sconfitta',
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function text(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function count(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

function score(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function fail(message: string): never {
  throw new Error(`Dati della lega non validi: ${message}.`);
}

/** Validate the whole league file: a broken row must never disappear silently. */
export function parseLeague(data: unknown): League {
  if (!isRecord(data) || !isRecord(data['league'])) fail('intestazione mancante');
  const info = data['league'];
  if (!text(info['name']) || !text(info['competition']) || !text(info['myTeamId']))
    fail('nome della lega');
  if (!count(info['budget'])) fail('budget');

  const teams = data['teams'];
  if (!Array.isArray(teams) || teams.length < 2) fail('squadre');
  const ids = new Set<string>();
  for (const team of teams) {
    if (!isRecord(team) || !text(team['id']) || !text(team['name']) || !text(team['short']))
      fail('squadra');
    if (ids.has(team['id'])) fail(`squadra duplicata ${team['id']}`);
    ids.add(team['id']);
    if (!count(team['credits']) || !text(team['color'])) fail(`crediti di ${team['name']}`);
    if (!Array.isArray(team['owners']) || !team['owners'].every(text))
      fail(`allenatori di ${team['name']}`);
    if (!Array.isArray(team['roster'])) fail(`rosa di ${team['name']}`);
    for (const player of team['roster']) {
      if (
        !isRecord(player) ||
        !ROSTER_ROLES.some((role) => role.value === player['role']) ||
        !text(player['name']) ||
        !text(player['team']) ||
        !count(player['quotation']) ||
        !count(player['fvm']) ||
        !count(player['cost'])
      )
        fail(`calciatore della rosa di ${team['name']}`);
    }
  }
  if (!ids.has(info['myTeamId'])) fail('squadra personale');

  const rounds = data['rounds'];
  if (!Array.isArray(rounds) || rounds.length === 0) fail('calendario');
  for (const [index, round] of rounds.entries()) {
    if (!isRecord(round) || round['round'] !== index + 1 || !count(round['serieARound']))
      fail(`giornata ${index + 1}`);
    if (!Array.isArray(round['matches'])) fail(`partite della giornata ${index + 1}`);
    for (const match of round['matches']) {
      if (
        !isRecord(match) ||
        !ids.has(match['home'] as string) ||
        !ids.has(match['away'] as string)
      )
        fail(`partita della giornata ${index + 1}`);
      const result = match['result'];
      if (
        result !== null &&
        (!isRecord(result) ||
          !count(result['homeGoals']) ||
          !count(result['awayGoals']) ||
          !score(result['homeScore']) ||
          !score(result['awayScore']))
      )
        fail(`risultato della giornata ${index + 1}`);
    }
  }
  return data as unknown as League;
}

export function outcomeOf(goalsFor: number, goalsAgainst: number): MatchOutcome {
  return goalsFor > goalsAgainst ? 'V' : goalsFor === goalsAgainst ? 'N' : 'P';
}

export function isPlayed(round: LeagueRound): boolean {
  return round.matches.length > 0 && round.matches.every((match) => match.result !== null);
}

/**
 * Standings from the played matches: 3 points for a win, 1 for a draw.
 * Ties: league points, total fantasy points, goal difference, goals scored, name.
 */
export function computeStandings(league: League, upToRound = Infinity): StandingRow[] {
  const rows = new Map<string, Omit<StandingRow, 'position'>>(
    league.teams.map((team) => [
      team.id,
      {
        team,
        played: 0,
        won: 0,
        drawn: 0,
        lost: 0,
        goalsFor: 0,
        goalsAgainst: 0,
        goalDifference: 0,
        points: 0,
        totalScore: 0,
        form: [],
      },
    ]),
  );
  for (const round of league.rounds) {
    if (round.round > upToRound) break;
    for (const match of round.matches) {
      if (!match.result) continue;
      const sides = [
        [match.home, match.result.homeGoals, match.result.awayGoals, match.result.homeScore],
        [match.away, match.result.awayGoals, match.result.homeGoals, match.result.awayScore],
      ] as const;
      for (const [id, goalsFor, goalsAgainst, fantasy] of sides) {
        const row = rows.get(id)!;
        const outcome = outcomeOf(goalsFor, goalsAgainst);
        row.played++;
        row.goalsFor += goalsFor;
        row.goalsAgainst += goalsAgainst;
        row.goalDifference = row.goalsFor - row.goalsAgainst;
        row.totalScore += fantasy;
        if (outcome === 'V') row.won++;
        else if (outcome === 'N') row.drawn++;
        else row.lost++;
        row.points = row.won * 3 + row.drawn;
        row.form = [...row.form, outcome].slice(-5);
      }
    }
  }
  return [...rows.values()]
    .sort(
      (a, b) =>
        b.points - a.points ||
        b.totalScore - a.totalScore ||
        b.goalDifference - a.goalDifference ||
        b.goalsFor - a.goalsFor ||
        a.team.name.localeCompare(b.team.name, 'it'),
    )
    .map((row, index) => ({ ...row, position: index + 1 }));
}

export function teamFixtures(league: League, teamId: string): TeamFixture[] {
  const teams = new Map(league.teams.map((team) => [team.id, team]));
  const fixtures: TeamFixture[] = [];
  for (const round of league.rounds) {
    for (const match of round.matches) {
      if (match.home !== teamId && match.away !== teamId) continue;
      const home = match.home === teamId;
      const result = match.result;
      const goalsFor = result ? (home ? result.homeGoals : result.awayGoals) : null;
      const goalsAgainst = result ? (home ? result.awayGoals : result.homeGoals) : null;
      fixtures.push({
        round,
        match,
        home,
        opponent: teams.get(home ? match.away : match.home)!,
        goalsFor,
        goalsAgainst,
        scoreFor: result ? (home ? result.homeScore : result.awayScore) : null,
        scoreAgainst: result ? (home ? result.awayScore : result.homeScore) : null,
        outcome:
          goalsFor === null || goalsAgainst === null ? null : outcomeOf(goalsFor, goalsAgainst),
      });
    }
  }
  return fixtures;
}

export function rosterTotals(roster: readonly RosterPlayer[]) {
  return roster.reduce(
    (totals, player) => ({
      quotation: totals.quotation + player.quotation,
      fvm: totals.fvm + player.fvm,
      cost: totals.cost + player.cost,
    }),
    { quotation: 0, fvm: 0, cost: 0 },
  );
}

export function formatScore(value: number): string {
  return value.toLocaleString('it-IT', { maximumFractionDigits: 1 });
}

export function initials(name: string): string {
  const words = name
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((word) => word && !/^(ac|fc|i|ma|non)$/i.test(word));
  const source = words.length ? words : [name];
  return source
    .slice(0, 2)
    .map((word) => word[0])
    .join('')
    .toUpperCase();
}
