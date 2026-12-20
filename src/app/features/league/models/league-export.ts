import { ExportPayload, slugify } from '../../../core/export.service';
import {
  formatScore,
  isPlayed,
  LeagueInfo,
  LeagueRound,
  LeagueTeam,
  OUTCOME_LABELS,
  ROSTER_ROLES,
  rosterTotals,
  StandingRow,
  TeamFixture,
} from './league.model';

const ROSTER_HEADERS = ['Ruolo', 'Calciatore', 'Squadra', 'Q. att.', 'FVMp', 'V. acq.'];

function signed(value: number): string {
  return value > 0 ? `+${value}` : String(value);
}

function teamLine(team: LeagueTeam): string {
  return `${team.name} (${team.owners.join(', ')})`;
}

function rosterText(team: LeagueTeam, budget: number): string {
  const totals = rosterTotals(team.roster);
  const lines = [
    `🛡️ ${teamLine(team)}`,
    `Spesi ${totals.cost} · Crediti ${team.credits}/${budget} · Q. att. ${totals.quotation} · FVMp ${totals.fvm}`,
  ];
  for (const role of ROSTER_ROLES) {
    const players = team.roster.filter((player) => player.role === role.value);
    if (!players.length) continue;
    lines.push('', `${role.label.toUpperCase()} (${players.length})`);
    for (const player of players) {
      lines.push(`${role.value} · ${player.name} (${player.team}) · ${player.cost} cr`);
    }
  }
  return lines.join('\n');
}

export function rosterExport(team: LeagueTeam, info: LeagueInfo): ExportPayload {
  return {
    filename: `rosa-${slugify(team.name)}`,
    title: `Rosa ${team.name} · ${info.name}`,
    headers: ROSTER_HEADERS,
    rows: team.roster.map((player) => [
      player.role,
      player.name,
      player.team,
      player.quotation,
      player.fvm,
      player.cost,
    ]),
    text: `${info.name}\n\n${rosterText(team, info.budget)}`,
  };
}

export function allRostersExport(teams: readonly LeagueTeam[], info: LeagueInfo): ExportPayload {
  return {
    filename: `rose-${slugify(info.name)}`,
    title: `Tutte le rose · ${info.name}`,
    headers: ['Fantasquadra', 'Allenatori', 'Crediti residui', ...ROSTER_HEADERS],
    rows: teams.flatMap((team) =>
      team.roster.map((player) => [
        team.name,
        team.owners.join(', '),
        team.credits,
        player.role,
        player.name,
        player.team,
        player.quotation,
        player.fvm,
        player.cost,
      ]),
    ),
    text: [
      `${info.name} · Tutte le rose`,
      ...teams.map((team) => rosterText(team, info.budget)),
    ].join('\n\n————————\n\n'),
  };
}

export function creditsExport(teams: readonly LeagueTeam[], info: LeagueInfo): ExportPayload {
  const sorted = [...teams].sort(
    (a, b) => b.credits - a.credits || a.name.localeCompare(b.name, 'it'),
  );
  return {
    filename: `crediti-${slugify(info.name)}`,
    title: `Crediti residui · ${info.name}`,
    headers: ['Fantasquadra', 'Allenatori', 'Crediti residui', 'Spesi', 'Calciatori'],
    rows: sorted.map((team) => [
      team.name,
      team.owners.join(', '),
      team.credits,
      rosterTotals(team.roster).cost,
      team.roster.length,
    ]),
    text: [
      `💰 Crediti residui · ${info.name}`,
      '',
      ...sorted.map((team) => `${team.name}: ${team.credits} crediti`),
    ].join('\n'),
  };
}

export function standingsExport(rows: readonly StandingRow[], info: LeagueInfo): ExportPayload {
  return {
    filename: `classifica-${slugify(info.name)}`,
    title: `Classifica · ${info.name}`,
    headers: ['Pos', 'Squadra', 'G', 'V', 'N', 'P', 'GF', 'GS', 'DR', 'Pt', 'Pt totali', 'Forma'],
    rows: rows.map((row) => [
      row.position,
      row.team.name,
      row.played,
      row.won,
      row.drawn,
      row.lost,
      row.goalsFor,
      row.goalsAgainst,
      row.goalDifference,
      row.points,
      row.totalScore,
      row.form.join(' '),
    ]),
    text: [
      `🏆 Classifica · ${info.name}`,
      `${info.competition}`,
      '',
      ...rows.map(
        (row) =>
          `${row.position}. ${row.team.name} · ${row.points} pt · ${formatScore(row.totalScore)} pt tot · DR ${signed(row.goalDifference)}`,
      ),
    ].join('\n'),
  };
}

function matchText(round: LeagueRound, teams: ReadonlyMap<string, LeagueTeam>): string[] {
  return round.matches.map((match) => {
    const home = teams.get(match.home)!.name;
    const away = teams.get(match.away)!.name;
    const result = match.result;
    return result
      ? `${home} ${result.homeGoals}-${result.awayGoals} ${away} (${formatScore(result.homeScore)} - ${formatScore(result.awayScore)})`
      : `${home} - ${away}`;
  });
}

export function calendarExport(
  rounds: readonly LeagueRound[],
  teams: ReadonlyMap<string, LeagueTeam>,
  info: LeagueInfo,
  subtitle = 'Calendario completo',
): ExportPayload {
  return {
    filename: `calendario-${slugify(info.name)}${subtitle === 'Calendario completo' ? '' : `-${slugify(subtitle)}`}`,
    title: `${subtitle} · ${info.name}`,
    headers: [
      'Giornata',
      'Giornata Serie A',
      'Casa',
      'Trasferta',
      'Gol casa',
      'Gol trasferta',
      'Punti casa',
      'Punti trasferta',
    ],
    rows: rounds.flatMap((round) =>
      round.matches.map((match) => [
        round.round,
        round.serieARound,
        teams.get(match.home)!.name,
        teams.get(match.away)!.name,
        match.result?.homeGoals,
        match.result?.awayGoals,
        match.result?.homeScore,
        match.result?.awayScore,
      ]),
    ),
    text: [
      `📅 ${subtitle} · ${info.name}`,
      ...rounds.map((round) =>
        [
          '',
          `${round.round}ª giornata (${round.serieARound}ª Serie A)${isPlayed(round) ? '' : ' · da giocare'}`,
          ...matchText(round, teams),
        ].join('\n'),
      ),
    ].join('\n'),
  };
}

export function fixturesExport(
  team: LeagueTeam,
  fixtures: readonly TeamFixture[],
  info: LeagueInfo,
): ExportPayload {
  return {
    filename: `calendario-${slugify(team.name)}`,
    title: `Calendario ${team.name} · ${info.name}`,
    headers: [
      'Giornata',
      'Giornata Serie A',
      'Casa/Trasferta',
      'Avversario',
      'Gol fatti',
      'Gol subiti',
      'Punti',
      'Punti avversario',
      'Esito',
    ],
    rows: fixtures.map((fixture) => [
      fixture.round.round,
      fixture.round.serieARound,
      fixture.home ? 'Casa' : 'Trasferta',
      fixture.opponent.name,
      fixture.goalsFor,
      fixture.goalsAgainst,
      fixture.scoreFor,
      fixture.scoreAgainst,
      fixture.outcome ? OUTCOME_LABELS[fixture.outcome] : 'Da giocare',
    ]),
    text: [
      `📅 Calendario ${team.name} · ${info.name}`,
      '',
      ...fixtures.map((fixture) => {
        const venue = fixture.home ? 'vs' : '@';
        const result =
          fixture.outcome === null
            ? 'da giocare'
            : `${fixture.goalsFor}-${fixture.goalsAgainst} ${fixture.outcome} (${formatScore(fixture.scoreFor!)} - ${formatScore(fixture.scoreAgainst!)})`;
        return `${fixture.round.round}ª ${venue} ${fixture.opponent.name}: ${result}`;
      }),
    ].join('\n'),
  };
}
