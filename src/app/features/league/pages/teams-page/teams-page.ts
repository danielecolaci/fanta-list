import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ExportMenu } from '../../../../shared/export-menu/export-menu';
import { TeamBadge } from '../../../../shared/team-badge/team-badge';
import { FormStrip } from '../../components/form-strip';
import { LeagueStatus } from '../../components/league-status';
import { PageHeader } from '../../components/page-header';
import { allRostersExport, creditsExport } from '../../models/league-export';
import { rosterTotals } from '../../models/league.model';
import { LeagueService } from '../../services/league.service';

type TeamSort = 'standing' | 'credits' | 'name';

@Component({
  selector: 'app-teams-page',
  imports: [RouterLink, TeamBadge, FormStrip, LeagueStatus, PageHeader, ExportMenu],
  templateUrl: './teams-page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TeamsPage {
  readonly league = inject(LeagueService);
  readonly sort = signal<TeamSort>('standing');
  readonly sorts: ReadonlyArray<{ value: TeamSort; label: string }> = [
    { value: 'standing', label: 'Classifica' },
    { value: 'credits', label: 'Crediti' },
    { value: 'name', label: 'Nome' },
  ];

  readonly cards = computed(() => {
    const rows = this.league.teams().map((team) => ({
      team,
      standing: this.league.standingOf(team.id),
      totals: rosterTotals(team.roster),
      mine: this.league.isMine(team.id),
    }));
    const sort = this.sort();
    return rows.sort((a, b) => {
      if (a.mine !== b.mine) return a.mine ? -1 : 1;
      if (sort === 'credits')
        return b.team.credits - a.team.credits || a.team.name.localeCompare(b.team.name, 'it');
      if (sort === 'name') return a.team.name.localeCompare(b.team.name, 'it');
      return (a.standing?.position ?? 99) - (b.standing?.position ?? 99);
    });
  });

  readonly rostersPayload = computed(() => {
    const info = this.league.info();
    return info ? allRostersExport(this.league.teams(), info) : null;
  });

  readonly creditsPayload = computed(() => {
    const info = this.league.info();
    return info ? creditsExport(this.league.teams(), info) : null;
  });
}
