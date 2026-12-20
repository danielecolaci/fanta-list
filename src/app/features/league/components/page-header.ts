import { ChangeDetectionStrategy, Component, input } from '@angular/core';

@Component({
  selector: 'app-page-header',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <div class="flex flex-wrap items-end justify-between gap-4 pt-6 pb-5 lg:pt-9 lg:pb-7">
      <div class="min-w-0">
        <p
          class="mb-2 flex items-center gap-2 text-[10px] font-bold tracking-[0.18em] text-emerald-700 uppercase sm:text-xs dark:text-emerald-400"
        >
          <span aria-hidden="true" class="h-1.5 w-5 rounded-full bg-emerald-600"></span
          >{{ eyebrow() }}
        </p>
        <h1 class="text-2xl font-extrabold tracking-tight sm:text-3xl lg:text-4xl">
          {{ heading() }}<span class="text-emerald-600">.</span>
        </h1>
        @if (description()) {
          <p class="mt-2 text-sm text-slate-500 dark:text-slate-400">{{ description() }}</p>
        }
      </div>
      <div class="flex flex-wrap items-center gap-2 print:hidden">
        <ng-content />
      </div>
    </div>
  `,
})
export class PageHeader {
  readonly eyebrow = input.required<string>();
  readonly heading = input.required<string>();
  readonly description = input<string>();
}
