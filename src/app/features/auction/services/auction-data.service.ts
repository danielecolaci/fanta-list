import { HttpClient } from '@angular/common/http';
import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import { forkJoin, Subscription } from 'rxjs';
import { parsePlayers } from '../../players/models/player.model';
import { RosterPlayer } from '../../league/models/league.model';
import { LeagueService } from '../../league/services/league.service';
import { nameKey, parseAuctionConfig, parseSerieA, parseStats } from '../models/auction-data';
import {
  createContext,
  DEFAULT_OPTIONS,
  ModelContext,
  PlayerProjection,
  projectAll,
} from '../models/expected-points';
import {
  forecastMarket,
  MarketForecast,
  OwnedPlayer,
  refundFor,
  RefundRule,
} from '../models/market';
import { OwnedForPlan, PLAN, PlanCandidate, PlanInput } from '../models/plan';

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

  /** Roster entry and fanta team of each listone player in a league roster. */
  readonly rosterEntries = computed(() => {
    const context = this.state();
    const entries = new Map<string, { teamId: string; player: RosterPlayer }>();
    if (!context) return entries;
    const ids = new Map(
      context.input.listone.map((player) => [`${nameKey(player.name)}|${player.team}`, player.id]),
    );
    for (const team of this.league.teams()) {
      for (const player of team.roster) {
        const id = ids.get(`${nameKey(player.name)}|${player.team}`);
        if (id) entries.set(id, { teamId: team.id, player });
      }
    }
    return entries;
  });

  /** Fanta team id owning each listone id. */
  readonly owners = computed(
    () => new Map([...this.rosterEntries()].map(([id, entry]) => [id, entry.teamId])),
  );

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

  /** Projections of every defender, midfielder and forward for an auction date. */
  project(auctionDate: string, cups: boolean): PlayerProjection[] {
    const context = this.state();
    if (!context || !auctionDate) return [];
    return projectAll(context, {
      ...DEFAULT_OPTIONS,
      auctionDate,
      rounds: this.rounds(),
      cups,
    });
  }

  /** The auction date of the settings, or the one in the URL if it is one of the options. */
  auctionDate(fromUrl: string | undefined): string {
    const config = this.config();
    if (fromUrl && config?.auctionDateOptions.includes(fromUrl)) return fromUrl;
    return config?.auctionDate ?? '';
  }

  /**
   * Everything our plan needs: the market forecast without us (what we must beat), our
   * field players with their refunds and the candidates with the price to win them.
   */
  planContext(options: {
    auctionDate: string;
    cups: boolean;
    refund: RefundRule;
    caution: Caution;
  }): PlanContext | null {
    const projections = this.project(options.auctionDate, options.cups);
    const standings = this.league.standings();
    const myId = this.league.info()?.myTeamId;
    const me = myId ? this.league.team(myId) : null;
    if (!projections.length || !standings.length || !me) return null;
    const byId = new Map(projections.map((p) => [p.player.id, p]));
    const others: OwnedPlayer[] = [];
    const mine: OwnedForPlan[] = [];
    for (const [id, entry] of this.rosterEntries()) {
      const projection = byId.get(id);
      if (!projection) continue;
      const { cost, quotation } = entry.player;
      if (entry.teamId === me.id) {
        mine.push({ projection, cost, refund: refundFor(options.refund, cost, quotation) });
      } else {
        others.push({ teamId: entry.teamId, projection, cost, quotation });
      }
    }
    const leader = standings[0].points;
    const forecast = forecastMarket(
      {
        teams: standings
          .filter((row) => row.team.id !== me.id)
          .map((row) => ({
            team: row.team,
            position: row.position,
            points: row.points,
            gapToTop: leader - row.points,
            teamsCount: standings.length,
          })),
        projections,
        owned: others,
      },
      { refund: options.refund },
    );
    const mineIds = new Set(mine.map((m) => m.projection.player.id));
    const all: PlanCandidate[] = forecast.players
      .filter((p) => !mineIds.has(p.projection.player.id))
      .map((p) => ({
        projection: p.projection,
        price: p.priceToWin[CAUTION_QUANTILE[options.caution]],
        pAvailable: p.pAvailable,
        owner: p.owner,
      }));
    const candidates: PlanCandidate[] = [];
    for (const role of ['D', 'C', 'A'] as const) {
      candidates.push(
        ...all
          .filter((c) => c.projection.role === role && c.pAvailable >= PLAN.minAvailable)
          .sort((a, b) => b.projection.value - a.projection.value)
          .slice(0, PLAN.candidatesPerRole),
      );
    }
    return {
      forecast,
      input: { credits: me.credits, owned: mine, candidates },
      all,
    };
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

export type Caution = 'bassa' | 'media' | 'alta';

/** Which price to plan with: the higher, the likelier we win at that price. */
export const CAUTION_QUANTILE = { bassa: 'median', media: 'p75', alta: 'p90' } as const;

export const CAUTIONS: readonly { value: Caution; label: string }[] = [
  { value: 'media', label: 'Media: prezzi che vincono 3 volte su 4' },
  { value: 'alta', label: 'Alta: prezzi che vincono 9 volte su 10' },
  { value: 'bassa', label: 'Bassa: prezzi mediani' },
];

export interface PlanContext {
  forecast: MarketForecast;
  input: PlanInput;
  /** Every player that may be up for auction, not ours, with the price to win him. */
  all: PlanCandidate[];
}
