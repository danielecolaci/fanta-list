import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ExportMenu } from '../../../../shared/export-menu/export-menu';
import { LeagueStatus } from '../../components/league-status';
import { MatchRow } from '../../components/match-row';
import { PageHeader } from '../../components/page-header';
import { calendarExport } from '../../models/league-export';
import { isPlayed, LeagueRound } from '../../models/league.model';
import { LeagueService } from '../../services/league.service';

export type RoundFilter = 'tutte' | 'giocate' | 'da-giocare';

@Component({
  selector: 'app-calendar-page',
  imports: [RouterLink, LeagueStatus, MatchRow, PageHeader, ExportMenu],
  templateUrl: './calendar-page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CalendarPage {
  /** Query parameters. */
  readonly squadra = input<string>();
  readonly stato = input<string>();

  readonly league = inject(LeagueService);
  private readonly router = inject(Router);
  private readonly document = inject(DOCUMENT);
  private readonly fragment = toSignal(inject(ActivatedRoute).fragment);
  readonly isPlayed = isPlayed;
  private scrolledTo: string | null = null;

  readonly filters: ReadonlyArray<{ value: RoundFilter; label: string }> = [
    { value: 'tutte', label: 'Tutte' },
    { value: 'giocate', label: 'Giocate' },
    { value: 'da-giocare', label: 'Da giocare' },
  ];

  readonly team = computed(() => {
    const id = this.squadra();
    return id ? this.league.team(id) : null;
  });
  readonly filter = computed<RoundFilter>(() => {
    const value = this.stato();
    return value === 'giocate' || value === 'da-giocare' ? value : 'tutte';
  });

  readonly visibleRounds = computed<LeagueRound[]>(() => {
    const team = this.team();
    const filter = this.filter();
    return this.league
      .rounds()
      .filter((round) => filter === 'tutte' || (filter === 'giocate') === isPlayed(round))
      .map((round) =>
        team
          ? {
              ...round,
              matches: round.matches.filter((m) => m.home === team.id || m.away === team.id),
            }
          : round,
      )
      .filter((round) => round.matches.length > 0);
  });

  readonly payload = computed(() => {
    const info = this.league.info();
    if (!info) return null;
    const team = this.team();
    const filterLabel = this.filters.find((f) => f.value === this.filter())!.label.toLowerCase();
    const parts = [
      team ? `Calendario ${team.name}` : 'Calendario',
      this.filter() === 'tutte' ? '' : filterLabel,
    ];
    const subtitle =
      team || this.filter() !== 'tutte' ? parts.filter(Boolean).join(' ') : 'Calendario completo';
    return calendarExport(this.visibleRounds(), this.league.teamsById(), info, subtitle);
  });

  constructor() {
    // The data arrives after navigation: scroll to the requested round once it is on screen.
    effect(() => {
      const fragment = this.fragment();
      if (!fragment || fragment === this.scrolledTo || !this.visibleRounds().length) return;
      this.scrolledTo = fragment;
      setTimeout(() => this.document.getElementById(fragment)?.scrollIntoView({ block: 'start' }));
    });
  }

  update(params: { squadra?: string | null; stato?: string | null }): void {
    void this.router.navigate([], {
      queryParams: params,
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  goTo(round: number): void {
    const id = `giornata-${round}`;
    if (!this.document.getElementById(id)) {
      // The round may be hidden by the filters.
      this.scrolledTo = null;
      void this.router.navigate([], {
        queryParams: { stato: null },
        queryParamsHandling: 'merge',
        fragment: id,
      });
      return;
    }
    this.scrolledTo = id;
    void this.router.navigate([], {
      queryParamsHandling: 'preserve',
      fragment: id,
      replaceUrl: true,
    });
    const target = this.document.getElementById(id);
    target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    target?.focus({ preventScroll: true });
  }
}
