import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { MatchOutcome, OUTCOME_LABELS } from '../models/league.model';
import { OutcomePill } from './outcome-pill';

/** Last results, oldest first. */
@Component({
  selector: 'app-form-strip',
  imports: [OutcomePill],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'inline-flex' },
  template: `
    <span role="img" [attr.aria-label]="label()" class="flex gap-1">
      @for (outcome of form(); track $index) {
        <app-outcome-pill [outcome]="outcome" [size]="size()" aria-hidden="true" />
      }
    </span>
  `,
})
export class FormStrip {
  readonly form = input.required<readonly MatchOutcome[]>();
  readonly size = input<'sm' | 'md'>('sm');
  readonly label = computed(
    () =>
      `Ultime ${this.form().length}: ${this.form()
        .map((o) => OUTCOME_LABELS[o])
        .join(', ')}`,
  );
}
