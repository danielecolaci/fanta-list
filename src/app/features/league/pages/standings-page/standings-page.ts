import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { ExportMenu } from '../../../../shared/export-menu/export-menu';
import { TeamBadge } from '../../../../shared/team-badge/team-badge';
import { FormStrip } from '../../components/form-strip';
import { LeagueStatus } from '../../components/league-status';
import { PageHeader } from '../../components/page-header';
import { standingsExport } from '../../models/league-export';
import { computeStandings, formatScore } from '../../models/league.model';
import { LeagueService } from '../../services/league.service';

@Component({
  selector: 'app-standings-page',
  imports: [RouterLink, TeamBadge, FormStrip, LeagueStatus, PageHeader, ExportMenu],
  templateUrl: './standings-page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StandingsPage {
  /** Query parameter: standings after this round. */
  readonly giornata = input<string>();

  readonly league = inject(LeagueService);
  private readonly router = inject(Router);
  readonly fmt = formatScore;

  readonly round = computed(() => {
    const last = this.league.playedRounds();
    const value = Number(this.giornata());
    return Number.isInteger(value) && value >= 1 && value <= last ? value : last;
  });

  readonly rows = computed(() => {
    const data = this.league.data();
    return data ? computeStandings(data, this.round()) : [];
  });

  /** Positions gained (+) or lost (−) compared with the round before. */
  readonly movement = computed(() => {
    const data = this.league.data();
    const round = this.round();
    if (!data || round < 2) return new Map<string, number>();
    const before = new Map(
      computeStandings(data, round - 1).map((row) => [row.team.id, row.position]),
    );
    return new Map(
      this.rows().map((row) => [
        row.team.id,
        (before.get(row.team.id) ?? row.position) - row.position,
      ]),
    );
  });

  readonly payload = computed(() => {
    const info = this.league.info();
    if (!info) return null;
    const payload = standingsExport(this.rows(), info);
    if (this.round() === this.league.playedRounds()) return payload;
    return {
      ...payload,
      filename: `${payload.filename}-giornata-${this.round()}`,
      title: `${payload.title} dopo la ${this.round()}ª giornata`,
      text: payload.text.replace('\n', ` · dopo la ${this.round()}ª giornata\n`),
    };
  });

  readonly rounds = computed(() =>
    Array.from({ length: this.league.playedRounds() }, (_, i) => i + 1),
  );

  setRound(value: string): void {
    const round = Number(value);
    void this.router.navigate([], {
      queryParams: { giornata: round === this.league.playedRounds() ? null : round },
      replaceUrl: true,
    });
  }
}
