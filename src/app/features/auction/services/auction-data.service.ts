import { HttpClient } from '@angular/common/http';
import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import { forkJoin, Subscription } from 'rxjs';
import { parsePlayers } from '../../players/models/player.model';
import { LeagueService } from '../../league/services/league.service';
import { nameKey, parseAuctionConfig, parseSerieA, parseStats } from '../models/auction-data';
import { createContext, ModelContext } from '../models/expected-points';

/** Loads the listone and the data the repair-auction model reads. */
@Injectable({ providedIn: 'root' })
export class AuctionDataService {
  private readonly http = inject(HttpClient);
  private readonly league = inject(LeagueService);
  private readonly state = signal<ModelContext | null>(null);
  private readonly loadingState = signal(true);
  private readonly errorState = signal<string | null>(null);
  private request?: Subscription;

  readonly context = this.state.asReadonly();
  readonly loading = computed(() => this.loadingState() || this.league.loading());
  readonly error = computed(() => this.errorState() ?? this.league.error());
  readonly config = computed(() => this.state()?.input.config ?? null);

  /** Fanta team id owning each listone id. */
  readonly owners = computed(() => {
    const context = this.state();
    const owners = new Map<string, string>();
    if (!context) return owners;
    const ids = new Map(
      context.input.listone.map((player) => [`${nameKey(player.name)}|${player.team}`, player.id]),
    );
    for (const team of this.league.teams()) {
      for (const player of team.roster) {
        const id = ids.get(`${nameKey(player.name)}|${player.team}`);
        if (id) owners.set(id, team.id);
      }
    }
    return owners;
  });

  /** Fanta rounds with the Serie A matchday each one uses. */
  readonly rounds = computed(() =>
    this.league.rounds().map((round) => ({
      fantaRound: round.round,
      serieARound: round.serieARound,
    })),
  );

  constructor() {
    inject(DestroyRef).onDestroy(() => this.request?.unsubscribe());
    this.load();
  }

  load(): void {
    this.request?.unsubscribe();
    this.loadingState.set(true);
    this.errorState.set(null);
    this.request = forkJoin({
      listone: this.http.get<unknown>('/data/listone.json'),
      stats: this.http.get<unknown>('/data/stats.json'),
      serieA: this.http.get<unknown>('/data/serie-a.json'),
      config: this.http.get<unknown>('/data/asta.json'),
    }).subscribe({
      next: (data) => {
        try {
          this.state.set(
            createContext({
              listone: parsePlayers(data.listone),
              stats: parseStats(data.stats),
              serieA: parseSerieA(data.serieA),
              config: parseAuctionConfig(data.config),
            }),
          );
        } catch (error: unknown) {
          this.state.set(null);
          this.errorState.set(
            error instanceof Error ? error.message : 'Dati per l’asta non validi.',
          );
        }
        this.loadingState.set(false);
      },
      error: () => {
        this.state.set(null);
        this.errorState.set('Impossibile caricare i dati per l’asta.');
        this.loadingState.set(false);
      },
    });
  }
}
