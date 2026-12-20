import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TeamBadge } from '../../../shared/team-badge/team-badge';
import { formatScore, LeagueMatch } from '../models/league.model';
import { LeagueService } from '../services/league.service';

/** One fixture: home team, score (or "vs"), away team. Our team is highlighted. */
@Component({
  selector: 'app-match-row',
  imports: [RouterLink, TeamBadge],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    @let home = league.team(match().home)!;
    @let away = league.team(match().away)!;
    @let result = match().result;
    <div
      class="grid grid-cols-[1fr_auto_1fr] items-center gap-1.5 rounded-xl px-1.5 py-2 sm:gap-3 sm:px-3"
      [class]="
        mine()
          ? 'bg-emerald-50 ring-1 ring-emerald-300 dark:bg-emerald-950/40 dark:ring-emerald-800'
          : ''
      "
    >
      <a
        [routerLink]="['/squadre', home.id]"
        class="flex min-h-11 min-w-0 items-center justify-end gap-2 rounded-lg text-right hover:underline"
        [class.font-bold]="winner() === 'home'"
      >
        <span class="min-w-0">
          <span class="line-clamp-2 block text-[13px] leading-tight break-words sm:text-sm">{{
            home.name
          }}</span>
          @if (result) {
            <span class="block text-[11px] text-slate-500 tabular-nums dark:text-slate-400">{{
              fmt(result.homeScore)
            }}</span>
          }
        </span>
        <app-team-badge [team]="home" size="sm" class="max-[400px]:hidden" />
      </a>
      @if (result) {
        <span
          class="min-w-14 rounded-lg bg-slate-900 px-1.5 py-1.5 text-center text-base font-black text-white tabular-nums dark:bg-slate-100 dark:text-slate-900 print:border print:border-slate-900 print:bg-white print:text-slate-900"
          [attr.aria-label]="
            home.name + ' ' + result.homeGoals + ', ' + away.name + ' ' + result.awayGoals
          "
          >{{ result.homeGoals }}<span class="mx-1 text-slate-400">–</span
          >{{ result.awayGoals }}</span
        >
      } @else {
        <span
          class="min-w-14 rounded-lg border border-dashed border-slate-300 px-2 py-1.5 text-center text-xs font-bold text-slate-500 dark:border-slate-700 dark:text-slate-400"
          >VS</span
        >
      }
      <a
        [routerLink]="['/squadre', away.id]"
        class="flex min-h-11 min-w-0 items-center gap-2 rounded-lg hover:underline"
        [class.font-bold]="winner() === 'away'"
      >
        <app-team-badge [team]="away" size="sm" class="max-[400px]:hidden" />
        <span class="min-w-0">
          <span class="line-clamp-2 block text-[13px] leading-tight break-words sm:text-sm">{{
            away.name
          }}</span>
          @if (result) {
            <span class="block text-[11px] text-slate-500 tabular-nums dark:text-slate-400">{{
              fmt(result.awayScore)
            }}</span>
          }
        </span>
      </a>
    </div>
  `,
})
export class MatchRow {
  readonly match = input.required<LeagueMatch>();
  readonly league = inject(LeagueService);
  readonly mine = computed(
    () => this.league.isMine(this.match().home) || this.league.isMine(this.match().away),
  );
  readonly winner = computed(() => {
    const result = this.match().result;
    if (!result || result.homeGoals === result.awayGoals) return null;
    return result.homeGoals > result.awayGoals ? 'home' : 'away';
  });
  readonly fmt = formatScore;
}
