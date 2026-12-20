import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { initials, LeagueTeam } from '../../features/league/models/league.model';

/** Colored monogram standing in for the team logo. */
@Component({
  selector: 'app-team-badge',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'inline-flex shrink-0', 'aria-hidden': 'true' },
  template: `
    <span
      class="flex items-center justify-center rounded-xl font-black tracking-tight text-white shadow-sm ring-1 ring-black/10 ring-inset print:shadow-none"
      [class]="sizeClass()"
      [style.background]="background()"
      >{{ letters() }}</span
    >
  `,
})
export class TeamBadge {
  readonly team = input.required<LeagueTeam>();
  readonly size = input<'sm' | 'md' | 'lg' | 'xl'>('md');
  readonly letters = computed(() => this.team().short || initials(this.team().name));
  readonly background = computed(
    () =>
      `linear-gradient(135deg, ${this.team().color}, color-mix(in oklab, ${this.team().color} 62%, black))`,
  );
  readonly sizeClass = computed(
    () =>
      ({
        sm: 'size-7 rounded-lg text-[10px]',
        md: 'size-10 text-xs',
        lg: 'size-14 text-base',
        xl: 'size-20 rounded-2xl text-2xl',
      })[this.size()],
  );
}
