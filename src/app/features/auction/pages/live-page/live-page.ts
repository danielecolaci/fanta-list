import { DOCUMENT } from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { PageHeader } from '../../../league/components/page-header';
import { LeagueService } from '../../../league/services/league.service';
import { AuctionTabs } from '../../components/auction-tabs';
import { nameKey } from '../../models/auction-data';
import { FIELD_ROLES, FieldRole, PlayerProjection } from '../../models/expected-points';
import {
  bestBuys,
  bidAdvice,
  BuyState,
  fillerValues,
  PlanCandidate,
  planAuction,
  ROSTER_SIZE,
} from '../../models/plan';
import { AuctionDataService } from '../../services/auction-data.service';
import { parseCaution, parseRefund } from '../plan-page/plan-page';
import { EMPTY_LIVE, LIVE_STORAGE_KEY, LiveState, parseLiveState } from './live-state';

const ROLE_LABELS: Record<FieldRole, string> = {
  D: 'Difensori',
  C: 'Centrocampisti',
  A: 'Attaccanti',
};

const ROLE_BADGES: Record<FieldRole, string> = {
  D: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300',
  C: 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300',
  A: 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300',
};

export interface LiveAdvice {
  candidate: PlanCandidate;
  median: number;
  maxBid: number;
  backup: PlanCandidate | null;
  inPlan: boolean;
}

/** The plan during the auction: mark what happens and it is recomputed at once. */
@Component({
  selector: 'app-live-page',
  imports: [RouterLink, PageHeader, AuctionTabs],
  templateUrl: './live-page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LivePage {
  /** Query parameters. */
  readonly data = input<string>();
  readonly coppe = input<string>();
  readonly rimborso = input<string>();
  readonly prudenza = input<string>();

  readonly auction = inject(AuctionDataService);
  private readonly league = inject(LeagueService);
  private readonly document = inject(DOCUMENT);

  readonly roles = FIELD_ROLES;
  readonly roleLabels = ROLE_LABELS;
  readonly roleBadges = ROLE_BADGES;

  readonly live = signal<LiveState>(EMPTY_LIVE);
  readonly storageError = signal<string | null>(null);
  readonly query = signal('');
  readonly selectedId = signal<string | null>(null);
  readonly price = signal('');

  constructor() {
    afterNextRender(() => {
      try {
        this.live.set(
          parseLiveState(this.document.defaultView?.localStorage.getItem(LIVE_STORAGE_KEY) ?? null),
        );
      } catch {
        this.storageError.set('Impossibile leggere la scheda salvata: si riparte da zero.');
      }
    });
  }

  private readonly auctionDate = computed(() => this.auction.auctionDate(this.data()));

  readonly context = computed(() =>
    this.auction.planContext({
      auctionDate: this.auctionDate(),
      cups: this.coppe() !== '0',
      refund: parseRefund(this.rimborso()),
      caution: parseCaution(this.prudenza()),
    }),
  );

  private readonly plan = computed(() => {
    const context = this.context();
    return context ? planAuction(context.input) : null;
  });

  private readonly byId = computed(
    () => new Map((this.context()?.all ?? []).map((c) => [c.projection.player.id, c])),
  );

  private readonly medians = computed(
    () =>
      new Map(
        (this.context()?.forecast.players ?? []).map((p) => [
          p.projection.player.id,
          p.priceToWin.median,
        ]),
      ),
  );

  /** Our players and whether they are released. */
  readonly released = computed(
    () =>
      new Set(
        this.live().released ??
          this.plan()?.releases.map((r) => r.owned.projection.player.id) ??
          [],
      ),
  );

  readonly owned = computed(() =>
    [...(this.context()?.input.owned ?? [])].sort(
      (a, b) =>
        FIELD_ROLES.indexOf(a.projection.role) - FIELD_ROLES.indexOf(b.projection.role) ||
        a.projection.value - b.projection.value,
    ),
  );

  readonly bought = computed(() =>
    this.live()
      .bought.map((b) => ({ ...b, candidate: this.byId().get(b.id) }))
      .filter((b): b is { id: string; price: number; candidate: PlanCandidate } => !!b.candidate),
  );

  readonly gone = computed(() =>
    this.live()
      .gone.map((id) => this.byId().get(id))
      .filter((c): c is PlanCandidate => !!c),
  );

  readonly money = computed(() => {
    const context = this.context();
    if (!context) return null;
    const refunds = context.input.owned
      .filter((o) => this.released().has(o.projection.player.id))
      .reduce((sum, o) => sum + o.refund, 0);
    const spent = this.bought().reduce((sum, b) => sum + b.price, 0);
    return {
      credits: context.input.credits,
      refunds,
      spent,
      left: context.input.credits + refunds - spent,
    };
  });

  /** Kept players by role, bought ones included. */
  private readonly kept = computed(() => {
    const kept = { D: [], C: [], A: [] } as Record<
      FieldRole,
      { projection: PlayerProjection; price: number }[]
    >;
    for (const owned of this.context()?.input.owned ?? []) {
      if (!this.released().has(owned.projection.player.id)) {
        kept[owned.projection.role].push({ projection: owned.projection, price: 0 });
      }
    }
    for (const b of this.bought()) {
      kept[b.candidate.projection.role].push({ projection: b.candidate.projection, price: 0 });
    }
    return kept;
  });

  readonly slots = computed(() =>
    FIELD_ROLES.map((role) => ({
      role,
      filled: this.kept()[role].length,
      size: ROSTER_SIZE[role],
    })),
  );

  private readonly taken = computed(
    () => new Set([...this.live().gone, ...this.live().bought.map((b) => b.id)]),
  );

  private stateWith(extra: PlanCandidate | null): BuyState | null {
    const context = this.context();
    const money = this.money();
    if (!context || !money) return null;
    const candidates = context.input.candidates.filter(
      (c) => !this.taken().has(c.projection.player.id),
    );
    if (
      extra &&
      !this.taken().has(extra.projection.player.id) &&
      !candidates.some((c) => c.projection.player.id === extra.projection.player.id)
    ) {
      candidates.push(extra);
    }
    return {
      budget: money.left,
      kept: this.kept(),
      candidates,
      filler: fillerValues(context.input.candidates),
    };
  }

  private readonly state = computed(() => this.stateWith(null));

  /** Best purchases from here on; null if the roster can't be completed any more. */
  readonly current = computed(() => {
    const state = this.state();
    return state ? bestBuys(state) : null;
  });

  readonly targets = computed<LiveAdvice[]>(() => {
    const state = this.state();
    const current = this.current();
    if (!state || !current) return [];
    return current.buys.map((candidate) => this.advise(state, candidate, true));
  });

  readonly results = computed(() => {
    const key = nameKey(this.query());
    if (key.length < 2) return [];
    return (this.context()?.all ?? [])
      .filter((c) => nameKey(c.projection.player.name).includes(key))
      .sort((a, b) => b.projection.value - a.projection.value)
      .slice(0, 8);
  });

  readonly selected = computed(() => {
    const id = this.selectedId();
    return id ? (this.byId().get(id) ?? null) : null;
  });

  readonly selectedStatus = computed(() => {
    const id = this.selectedId();
    if (!id) return null;
    if (this.live().bought.some((b) => b.id === id)) return 'bought';
    if (this.live().gone.includes(id)) return 'gone';
    return 'open';
  });

  readonly selectedAdvice = computed<LiveAdvice | null>(() => {
    const candidate = this.selected();
    if (!candidate || this.selectedStatus() !== 'open') return null;
    const state = this.stateWith(candidate);
    if (!state) return null;
    const inPlan = this.current()?.buys.some(
      (b) => b.projection.player.id === candidate.projection.player.id,
    );
    return this.advise(state, candidate, !!inPlan);
  });

  readonly priceError = computed(() => {
    const raw = this.price().trim();
    if (!raw) return null;
    const value = Number(raw);
    const left = this.money()?.left ?? 0;
    if (!Number.isInteger(value) || value < 1) return 'Scrivi un prezzo intero da 1 in su.';
    if (value > left) return `Restano solo ${left} crediti.`;
    return null;
  });

  private advise(state: BuyState, candidate: PlanCandidate, inPlan: boolean): LiveAdvice {
    const advice = bidAdvice(state, candidate.projection.player.id);
    return {
      candidate,
      median: this.medians().get(candidate.projection.player.id) ?? candidate.price,
      maxBid: advice.maxBid,
      backup: advice.backup,
      inPlan,
    };
  }

  owner(id: string | null): string {
    return id ? (this.league.team(id)?.short ?? id) : 'Libero';
  }

  num(value: number): string {
    return (Math.abs(value) < 0.05 ? 0 : value).toLocaleString('it-IT', {
      maximumFractionDigits: 1,
    });
  }

  select(id: string): void {
    this.selectedId.set(id);
    this.price.set('');
  }

  toggleRelease(id: string): void {
    const next = new Set(this.released());
    if (next.has(id)) next.delete(id);
    else next.add(id);
    this.save({ ...this.live(), released: [...next] });
  }

  buy(): void {
    const id = this.selectedId();
    const value = Number(this.price().trim());
    if (!id || !this.price().trim() || this.priceError()) return;
    this.save({ ...this.live(), bought: [...this.live().bought, { id, price: value }] });
    this.clearSelection();
  }

  lose(): void {
    const id = this.selectedId();
    if (!id) return;
    this.save({ ...this.live(), gone: [...this.live().gone, id] });
    this.clearSelection();
  }

  undoBuy(id: string): void {
    this.save({ ...this.live(), bought: this.live().bought.filter((b) => b.id !== id) });
  }

  undoGone(id: string): void {
    this.save({ ...this.live(), gone: this.live().gone.filter((g) => g !== id) });
  }

  reset(): void {
    if (this.document.defaultView?.confirm('Cancellare tutta la scheda dell’asta?') === false) {
      return;
    }
    this.save(EMPTY_LIVE);
    this.clearSelection();
  }

  private clearSelection(): void {
    this.selectedId.set(null);
    this.query.set('');
    this.price.set('');
  }

  private save(state: LiveState): void {
    this.live.set(state);
    try {
      this.document.defaultView?.localStorage.setItem(LIVE_STORAGE_KEY, JSON.stringify(state));
      this.storageError.set(null);
    } catch {
      this.storageError.set(
        'Il browser non salva la scheda: resta valida solo finché la pagina è aperta.',
      );
    }
  }
}
