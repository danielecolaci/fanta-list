import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { MatchOutcome, OUTCOME_LABELS } from '../models/league.model';

@Component({
  selector: 'app-outcome-pill',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'inline-flex' },
  template: `
    <span
      [attr.title]="label()"
      class="flex items-center justify-center rounded-md font-black print:border print:border-current"
      [class]="classes()"
      ><span aria-hidden="true">{{ outcome() }}</span
      ><span class="sr-only">{{ label() }}</span></span
    >
  `,
})
export class OutcomePill {
  readonly outcome = input.required<MatchOutcome>();
  readonly size = input<'sm' | 'md'>('md');
  readonly label = computed(() => OUTCOME_LABELS[this.outcome()]);
  readonly classes = computed(() => {
    const size = this.size() === 'sm' ? 'size-5 text-[10px]' : 'size-7 text-xs';
    const color = {
      V: 'bg-emerald-600 text-white',
      N: 'bg-slate-400 text-white dark:bg-slate-600',
      P: 'bg-rose-600 text-white',
    }[this.outcome()];
    return `${size} ${color}`;
  });
}
