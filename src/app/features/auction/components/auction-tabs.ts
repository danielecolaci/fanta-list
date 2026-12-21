import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';

/** Switches between the repair-auction pages, keeping the shared settings in the URL. */
@Component({
  selector: 'app-auction-tabs',
  imports: [RouterLink, RouterLinkActive],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block print:hidden' },
  template: `
    <nav aria-label="Pagine dell'asta" class="mb-4">
      <ul
        class="grid grid-cols-4 gap-1 sm:inline-flex rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-slate-900"
      >
        @for (tab of tabs; track tab.path) {
          <li>
            <a
              [routerLink]="tab.path"
              [queryParams]="shared()"
              routerLinkActive="bg-emerald-700! text-white!"
              ariaCurrentWhenActive="page"
              class="flex min-h-10 items-center justify-center rounded-lg px-1 text-xs whitespace-nowrap min-[400px]:text-sm sm:px-4 font-semibold text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
              ><span class="sm:hidden">{{ tab.short }}</span
              ><span class="hidden sm:inline">{{ tab.label }}</span></a
            >
          </li>
        }
      </ul>
    </nav>
  `,
})
export class AuctionTabs {
  readonly tabs = [
    { path: '/asta/modello', label: 'Giocatori', short: 'Giocatori' },
    { path: '/asta/avversari', label: 'Avversari', short: 'Avversari' },
    { path: '/asta/piano', label: 'Piano', short: 'Piano' },
    { path: '/asta/scambi', label: 'Scambi', short: 'Scambi' },
  ];

  /** Settings both pages read, passed on when switching page. */
  readonly data = input<string>();
  readonly coppe = input<string>();
  readonly rimborso = input<string>();
  readonly prudenza = input<string>();
  readonly shared = computed(() => ({
    data: this.data() || null,
    coppe: this.coppe() || null,
    rimborso: this.rimborso() || null,
    prudenza: this.prudenza() || null,
  }));
}
