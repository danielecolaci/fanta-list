import { TestBed } from '@angular/core/testing';
import { ExportService } from '../../../core/export.service';
import {
  allRostersExport,
  calendarExport,
  fixturesExport,
  rosterExport,
  standingsExport,
} from './league-export';
import {
  computeStandings,
  formatScore,
  initials,
  isPlayed,
  League,
  parseLeague,
  rosterTotals,
  teamFixtures,
} from './league.model';

async function loadLeague(): Promise<League> {
  const response = await fetch('/data/league.json');
  return parseLeague(await response.json());
}

describe('league model', () => {
  let league: League;

  beforeAll(async () => {
    league = await loadLeague();
  });

  it('carica 10 squadre da 28 calciatori e 35 giornate', () => {
    expect(league.teams.length).toBe(10);
    expect(league.teams.every((team) => team.roster.length === 28)).toBeTrue();
    expect(league.rounds.length).toBe(35);
    expect(league.rounds.filter(isPlayed).length).toBe(12);
    expect(league.rounds.every((round) => round.serieARound === round.round + 3)).toBeTrue();
  });

  it('ogni squadra ha 6 P, 8 D, 8 C, 6 A e spesi + crediti = budget', () => {
    for (const team of league.teams) {
      const byRole = (role: string) => team.roster.filter((player) => player.role === role).length;
      expect([byRole('P'), byRole('D'), byRole('C'), byRole('A')])
        .withContext(team.name)
        .toEqual([6, 8, 8, 6]);
      expect(rosterTotals(team.roster).cost + team.credits)
        .withContext(team.name)
        .toBe(league.league.budget);
    }
  });

  it('ogni squadra gioca una sola partita per giornata', () => {
    for (const round of league.rounds) {
      const ids = round.matches.flatMap((match) => [match.home, match.away]);
      expect(new Set(ids).size).withContext(`giornata ${round.round}`).toBe(10);
    }
  });

  it('la classifica calcolata coincide con quella ufficiale', () => {
    const rows = computeStandings(league).map((row) => [
      row.team.short,
      row.points,
      row.totalScore,
    ]);
    expect(rows).toEqual([
      ['RAG', 26, 890],
      ['LAL', 26, 890],
      ['ATH', 23, 886],
      ['HEL', 20, 855.5],
      ['YAY', 17, 822],
      ['GOO', 15, 879.5],
      ['FRA', 12, 813],
      ['DEN', 11, 820.5],
      ['BEE', 9, 809.5],
      ['PEG', 8, 817],
    ]);
    const bee = computeStandings(league).find((row) => row.team.id === 'beermingham')!;
    expect([bee.won, bee.drawn, bee.lost, bee.goalsFor, bee.goalsAgainst]).toEqual([
      2, 3, 7, 13, 25,
    ]);
  });

  it('la classifica può essere calcolata a una giornata precedente', () => {
    const afterFirst = computeStandings(league, 1);
    expect(afterFirst.every((row) => row.played === 1)).toBeTrue();
    expect(afterFirst.reduce((sum, row) => sum + row.points, 0)).toBeGreaterThan(0);
  });

  it('il calendario di una squadra è visto dal suo lato', () => {
    const fixtures = teamFixtures(league, 'beermingham');
    expect(fixtures.length).toBe(35);
    expect(fixtures[0]).toEqual(
      jasmine.objectContaining({ home: true, goalsFor: 2, goalsAgainst: 3, outcome: 'P' }),
    );
    const next = fixtures.find((fixture) => fixture.outcome === null)!;
    expect(next.round.round).toBe(13);
    expect(next.opponent.id).toBe('peggy-team');
    expect(next.home).toBeTrue();
  });

  it('rifiuta dati non validi', () => {
    expect(() => parseLeague(null)).toThrowError(/Dati della lega non validi/);
    const broken = structuredClone(league) as unknown as {
      rounds: { matches: { home: string }[] }[];
    };
    broken.rounds[0].matches[0].home = 'sconosciuta';
    expect(() => parseLeague(broken)).toThrowError(/giornata 1/);
    const noTeam = { ...structuredClone(league), league: { ...league.league, myTeamId: 'x' } };
    expect(() => parseLeague(noTeam)).toThrowError(/squadra personale/);
  });

  it('formatta punteggi e sigle', () => {
    expect(formatScore(855.5)).toBe('855,5');
    expect(formatScore(890)).toBe('890');
    expect(initials('AC Athletic ma non troppo')).toBe('AT');
    expect(initials('Fc Better Call Frank')).toBe('BC');
  });
});

describe('league export', () => {
  let league: League;
  let exporter: ExportService;

  beforeAll(async () => {
    league = await loadLeague();
  });

  beforeEach(() => {
    exporter = TestBed.inject(ExportService);
  });

  it('esporta la rosa con una riga per calciatore', () => {
    const team = league.teams.find((t) => t.id === 'beermingham')!;
    const payload = rosterExport(team, league.league);
    expect(payload.filename).toBe('rosa-beermingham');
    expect(payload.rows.length).toBe(28);
    expect(payload.text).toContain('Crediti 34/500');
    const csv = exporter.toCsv(payload).split('\r\n');
    expect(csv[0]).toBe('Ruolo;Calciatore;Squadra;Q. att.;FVMp;V. acq.');
    expect(csv.length).toBe(29);
  });

  it('esporta tutte le rose, la classifica e i calendari', () => {
    expect(allRostersExport(league.teams, league.league).rows.length).toBe(280);
    const standings = standingsExport(computeStandings(league), league.league);
    expect(exporter.toCsv(standings)).toContain('I Ragazzi Occhi Cielo;12;8;2;2');
    expect(exporter.toCsv(standings)).toContain('855,5');
    const teams = new Map(league.teams.map((team) => [team.id, team]));
    expect(calendarExport(league.rounds, teams, league.league).rows.length).toBe(175);
    const fixtures = fixturesExport(
      league.teams[0],
      teamFixtures(league, league.teams[0].id),
      league.league,
    );
    expect(fixtures.rows.length).toBe(35);
    expect(fixtures.text).toContain('13ª vs Peggy team: da giocare');
  });

  it('il CSV protegge separatori e virgolette', () => {
    expect(exporter.toCsv({ headers: ['a'], rows: [['x;y'], ['"q"'], [1.5], [null]] })).toBe(
      'a\r\n"x;y"\r\n"""q"""\r\n1,5\r\n',
    );
  });
});
