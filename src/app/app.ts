import { ViewportScroller } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, inject } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet, Scroll } from '@angular/router';
import { ThemeService } from './core/theme.service';
import { LeagueService } from './features/league/services/league.service';

export interface NavItem {
  path: string;
  label: string;
  short: string;
  exact: boolean;
  icon: string;
}

/** SVG path data for 24×24 outline icons. */
export const NAV_ITEMS: readonly NavItem[] = [
  {
    path: '/',
    label: 'Home',
    short: 'Home',
    exact: true,
    icon: 'M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-5v-6h-4v6H5a1 1 0 0 1-1-1z',
  },
  {
    path: '/listone',
    label: 'Listone',
    short: 'Listone',
    exact: false,
    icon: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
  },
  {
    path: '/squadre',
    label: 'Squadre',
    short: 'Squadre',
    exact: false,
    icon: 'M12 3 5 6v5c0 4.5 3 8.3 7 10 4-1.7 7-5.5 7-10V6z',
  },
  {
    path: '/calendario',
    label: 'Calendario',
    short: 'Calendario',
    exact: false,
    icon: 'M7 3v3m10-3v3M4 9h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z',
  },
  {
    path: '/classifica',
    label: 'Classifica',
    short: 'Classifica',
    exact: false,
    icon: 'M8 21V11M16 21V7M12 21V3M4 21h16',
  },
  {
    path: '/asta',
    label: 'Asta',
    short: 'Asta',
    exact: false,
    icon: 'm14 13-7.5 7.5a2.12 2.12 0 0 1-3-3L11 10m5 6 6-6M8 8l6-6m-5 5 8 8',
  },
];

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  templateUrl: './app.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {
  readonly nav = NAV_ITEMS;
  readonly league = inject(LeagueService);
  // Instantiated here so the theme applies on every page.
  protected readonly theme = inject(ThemeService);

  constructor() {
    // Back/forward restores the position, a new page starts at the top, anchors scroll into view.
    // Query-only changes (listone filters, tabs) keep the current position.
    const scroller = inject(ViewportScroller);
    let previousPath: string | null = null;
    const subscription = inject(Router).events.subscribe((event) => {
      if (!(event instanceof Scroll)) return;
      const routerEvent = event.routerEvent;
      const url =
        'urlAfterRedirects' in routerEvent ? routerEvent.urlAfterRedirects : routerEvent.url;
      const path = url.split(/[?#]/)[0];
      const pathChanged = path !== previousPath;
      previousPath = path;
      if (event.position) {
        setTimeout(() => scroller.scrollToPosition(event.position!));
      } else if (event.anchor) {
        setTimeout(() => scroller.scrollToAnchor(event.anchor!));
      } else if (pathChanged) {
        scroller.scrollToPosition([0, 0]);
      }
    });
    inject(DestroyRef).onDestroy(() => subscription.unsubscribe());
  }
}
