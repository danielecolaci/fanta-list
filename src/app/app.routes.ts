import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    title: 'Home · BEERMINGHAM · FantaList',
    loadComponent: () =>
      import('./features/league/pages/home-page/home-page').then((m) => m.HomePage),
  },
  {
    path: 'listone',
    title: 'Listone Fantacalcio 2026/27 · FantaList',
    loadComponent: () =>
      import('./features/players/pages/players-page/players-page').then((m) => m.PlayersPage),
  },
  {
    path: 'squadre',
    title: 'Squadre e rose · FantaList',
    loadComponent: () =>
      import('./features/league/pages/teams-page/teams-page').then((m) => m.TeamsPage),
  },
  {
    path: 'squadre/:id',
    title: 'Squadra · FantaList',
    loadComponent: () =>
      import('./features/league/pages/team-page/team-page').then((m) => m.TeamPage),
  },
  {
    path: 'calendario',
    title: 'Calendario · FantaList',
    loadComponent: () =>
      import('./features/league/pages/calendar-page/calendar-page').then((m) => m.CalendarPage),
  },
  {
    path: 'classifica',
    title: 'Classifica · FantaList',
    loadComponent: () =>
      import('./features/league/pages/standings-page/standings-page').then((m) => m.StandingsPage),
  },
  { path: 'asta', pathMatch: 'full', redirectTo: 'asta/modello' },
  {
    path: 'asta/modello',
    title: 'Modello punti attesi · Asta di riparazione · FantaList',
    loadComponent: () =>
      import('./features/auction/pages/model-page/model-page').then((m) => m.ModelPage),
  },
  {
    path: 'asta/avversari',
    title: 'Previsione avversari · Asta di riparazione · FantaList',
    loadComponent: () =>
      import('./features/auction/pages/opponents-page/opponents-page').then((m) => m.OpponentsPage),
  },
  {
    path: 'asta/piano',
    title: 'Piano d’asta · Asta di riparazione · FantaList',
    loadComponent: () =>
      import('./features/auction/pages/plan-page/plan-page').then((m) => m.PlanPage),
  },
  {
    path: 'asta/scambi',
    title: 'Confronto e scambi · Asta di riparazione · FantaList',
    loadComponent: () =>
      import('./features/auction/pages/trade-page/trade-page').then((m) => m.TradePage),
  },
  { path: 'asta/scheda', redirectTo: 'asta/piano' },
  { path: '**', redirectTo: '' },
];
