import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';

/** Switches between the repair-auction pages, keeping the shared settings in the URL. */
@Component({
  selector: 'app-auction-tabs',
  imports: [RouterLink, RouterLinkActive],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block print:hidden' },
  template: `
    <nav aria-label="Pagine dell'asta" class="mb-4 overflow-x-auto">
      <ul
        class="inline-flex gap-1 rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-slate-900"
      >
        @for (tab of tabs; track tab.path) {
          <li>
            <a
              [routerLink]="tab.path"
              [queryParams]="shared()"
              routerLinkActive="bg-emerald-700! text-white!"
              ariaCurrentWhenActive="page"
              class="flex min-h-10 items-center rounded-lg px-3 text-sm whitespace-nowrap sm:px-4 font-semibold text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
              >{{ tab.label }}</a
            >
          </li>
        }
      </ul>
    </nav>
  `,
})
export class AuctionTabs {
  readonly tabs = [
    { path: '/asta/modello', label: 'Punti attesi' },
    { path: '/asta/avversari', label: 'Avversari' },
    { path: '/asta/piano', label: 'Piano' },
    { path: '/asta/scheda', label: 'Scheda' },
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
