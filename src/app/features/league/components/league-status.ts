import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { LeagueService } from '../services/league.service';

/** Loading skeleton and error message shared by the league pages. */
@Component({
  selector: 'app-league-status',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (league.loading()) {
      <div role="status" aria-live="polite" class="grid gap-3">
        <span class="sr-only">Caricamento dati della lega…</span>
        @for (row of [1, 2, 3]; track row) {
          <div class="h-24 animate-pulse rounded-2xl bg-slate-200/70 dark:bg-slate-800/70"></div>
        }
      </div>
    } @else if (league.error(); as message) {
      <div
        role="alert"
        class="rounded-2xl border border-rose-200 bg-rose-50 p-5 text-rose-900 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-200"
      >
        <p class="font-semibold">{{ message }}</p>
        <button
          type="button"
          (click)="league.load()"
          class="mt-3 min-h-11 rounded-lg bg-rose-700 px-4 text-sm font-semibold text-white hover:bg-rose-800"
        >
          Riprova
        </button>
      </div>
    }
  `,
})
export class LeagueStatus {
  readonly league = inject(LeagueService);
}
