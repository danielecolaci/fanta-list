import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ExportMenu } from '../../../../shared/export-menu/export-menu';
import { TeamBadge } from '../../../../shared/team-badge/team-badge';
import { FormStrip } from '../../components/form-strip';
import { LeagueStatus } from '../../components/league-status';
import { MatchRow } from '../../components/match-row';
import { OutcomePill } from '../../components/outcome-pill';
import { creditsExport } from '../../models/league-export';
import { formatScore, rosterTotals } from '../../models/league.model';
import { LeagueService } from '../../services/league.service';

@Component({
  selector: 'app-home-page',
  imports: [RouterLink, TeamBadge, FormStrip, LeagueStatus, MatchRow, OutcomePill, ExportMenu],
  templateUrl: './home-page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HomePage {
  readonly league = inject(LeagueService);
  readonly fmt = formatScore;

  readonly me = computed(() => {
    const team = this.league.myTeam();
    return team ? this.league.standingOf(team.id) : null;
  });

  readonly fixtures = computed(() => {
    const team = this.league.myTeam();
    return team ? this.league.fixturesOf(team.id) : [];
  });

  readonly nextFixture = computed(
    () => this.fixtures().find((fixture) => fixture.outcome === null) ?? null,
  );
  readonly upcoming = computed(() =>
    this.fixtures()
      .filter((fixture) => fixture.outcome === null)
      .slice(1, 4),
  );
  readonly recent = computed(() =>
    this.fixtures()
      .filter((fixture) => fixture.outcome !== null)
      .slice(-5)
      .reverse(),
  );

  /** Previous meetings with the next opponent. */
  readonly headToHead = computed(() => {
    const next = this.nextFixture();
    if (!next) return [];
    return this.fixtures().filter(
      (fixture) => fixture.outcome !== null && fixture.opponent.id === next.opponent.id,
    );
  });

  readonly opponentStanding = computed(() => {
    const next = this.nextFixture();
    return next ? this.league.standingOf(next.opponent.id) : null;
  });

  /** Points to the team right above and to the top. */
  readonly gaps = computed(() => {
    const me = this.me();
    const rows = this.league.standings();
    if (!me || !rows.length) return null;
    const above = rows[me.position - 2] ?? null;
    return {
      leader: rows[0].points - me.points,
      above: above ? { team: above.team, points: above.points - me.points } : null,
    };
  });

  readonly credits = computed(() => {
    const budget = this.league.info()?.budget ?? 500;
    return [...this.league.teams()]
      .sort((a, b) => b.credits - a.credits || a.name.localeCompare(b.name, 'it'))
      .map((team) => ({
        team,
        spent: rosterTotals(team.roster).cost,
        share: (team.credits / budget) * 100,
      }));
  });
  readonly maxCredits = computed(() =>
    Math.max(1, ...this.credits().map((row) => row.team.credits)),
  );

  readonly creditsPayload = computed(() => {
    const info = this.league.info();
    return info ? creditsExport(this.league.teams(), info) : null;
  });
}
