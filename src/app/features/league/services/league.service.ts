import { HttpClient } from '@angular/common/http';
import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import { Subscription } from 'rxjs';
import {
  computeStandings,
  isPlayed,
  League,
  LeagueTeam,
  parseLeague,
  StandingRow,
  teamFixtures,
} from '../models/league.model';

@Injectable({ providedIn: 'root' })
export class LeagueService {
  private readonly http = inject(HttpClient);
  private readonly state = signal<League | null>(null);
  private readonly loadingState = signal(true);
  private readonly errorState = signal<string | null>(null);
  private request?: Subscription;

  readonly data = this.state.asReadonly();
  readonly loading = this.loadingState.asReadonly();
  readonly error = this.errorState.asReadonly();

  readonly info = computed(() => this.state()?.league ?? null);
  readonly teams = computed(() => this.state()?.teams ?? []);
  readonly rounds = computed(() => this.state()?.rounds ?? []);
  readonly teamsById = computed(() => new Map(this.teams().map((team) => [team.id, team])));
  readonly myTeam = computed(() => {
    const info = this.info();
    return info ? (this.teamsById().get(info.myTeamId) ?? null) : null;
  });
  readonly standings = computed<StandingRow[]>(() => {
    const league = this.state();
    return league ? computeStandings(league) : [];
  });
  readonly playedRounds = computed(() => this.rounds().filter(isPlayed).length);
  /** First round still without results, or null once the season is over. */
  readonly nextRound = computed(() => this.rounds().find((round) => !isPlayed(round)) ?? null);
  readonly lastPlayedRound = computed(
    () => [...this.rounds()].reverse().find((round) => isPlayed(round)) ?? null,
  );

  constructor() {
    inject(DestroyRef).onDestroy(() => this.request?.unsubscribe());
    this.load();
  }

  load(): void {
    this.request?.unsubscribe();
    this.loadingState.set(true);
    this.errorState.set(null);
    this.request = this.http.get<unknown>('/data/league.json').subscribe({
      next: (data) => {
        try {
          this.state.set(parseLeague(data));
        } catch (error: unknown) {
          this.state.set(null);
          this.errorState.set(
            error instanceof Error ? error.message : 'Dati della lega non validi.',
          );
        }
        this.loadingState.set(false);
      },
      error: () => {
        this.state.set(null);
        this.errorState.set('Impossibile caricare i dati della lega.');
        this.loadingState.set(false);
      },
    });
  }

  team(id: string): LeagueTeam | null {
    return this.teamsById().get(id) ?? null;
  }

  standingOf(id: string): StandingRow | null {
    return this.standings().find((row) => row.team.id === id) ?? null;
  }

  fixturesOf(id: string) {
    const league = this.state();
    return league ? teamFixtures(league, id) : [];
  }

  isMine(id: string): boolean {
    return this.info()?.myTeamId === id;
  }
}
