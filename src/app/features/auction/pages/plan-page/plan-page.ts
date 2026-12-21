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
import { Router } from '@angular/router';
import { ExportPayload } from '../../../../core/export.service';
import { ExportMenu } from '../../../../shared/export-menu/export-menu';
import { PageHeader } from '../../../league/components/page-header';
import { LeagueService } from '../../../league/services/league.service';
import { AuctionTabs } from '../../components/auction-tabs';
import { nameKey } from '../../models/auction-data';
import { FIELD_ROLES, FieldRole } from '../../models/expected-points';
import { REFUND_RULES, RefundRule } from '../../models/market';
import {
  bidAdvice,
  BuyState,
  buyStateOf,
  gainAt,
  OwnedForPlan,
  PLAN,
  PlanCandidate,
  PlanChoices,
  planAuction,
  ROSTER_SIZE,
  withCandidate,
} from '../../models/plan';
import { AuctionDataService, Caution, CAUTIONS } from '../../services/auction-data.service';
import {
  EMPTY_PLAN_STATE,
  parsePlanState,
  PLAN_STORAGE_KEY,
  PlanState,
  ReleaseChoice,
} from './plan-state';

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

const CHOICE_OPTIONS: readonly { value: ReleaseChoice; label: string }[] = [
  { value: 'release', label: 'Svincolo' },
  { value: 'auto', label: 'Decide il piano' },
  { value: 'keep', label: 'Tengo' },
];

const LONG_DATE = new Intl.DateTimeFormat('it-IT', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

/** How many of the best candidates per role outside the plan get a "fino a". */
const TARGETS_PER_ROLE = 14;
/** A player is a cheap call if we expect to win him for at most this. */
const CHEAP_CALL = 8;

export function parseRefund(value: string | undefined): RefundRule {
  return REFUND_RULES.some((r) => r.value === value) ? (value as RefundRule) : 'meta';
}

export function parseCaution(value: string | undefined): Caution {
  return CAUTIONS.some((c) => c.value === value) ? (value as Caution) : 'media';
}

export interface Advice {
  candidate: PlanCandidate;
  /** Median price to win him against the others. */
  median: number;
  /** Highest price at which he still improves the plan; 0 = let him go. */
  maxBid: number;
  backup: PlanCandidate | null;
  inPlan: boolean;
}

export interface OwnedRow {
  owned: OwnedForPlan;
  choice: ReleaseChoice;
  /** Released in the plan (decided or suggested). */
  released: boolean;
  /** Points the plan gains by releasing him, when it suggests it. */
  gain: number | null;
}

/**
 * Our plan for the repair auction, and the sheet to follow it live: our choices and every
 * purchase recompute who to aim for and how far to go.
 */
@Component({
  selector: 'app-plan-page',
  imports: [PageHeader, ExportMenu, AuctionTabs],
  templateUrl: './plan-page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PlanPage {
  /** Query parameters. */
  readonly data = input<string>();
  readonly coppe = input<string>();
  readonly rimborso = input<string>();
  readonly prudenza = input<string>();

  readonly auction = inject(AuctionDataService);
  private readonly league = inject(LeagueService);
  private readonly router = inject(Router);
  private readonly document = inject(DOCUMENT);

  readonly roles = FIELD_ROLES;
  readonly roleLabels = ROLE_LABELS;
  readonly roleBadges = ROLE_BADGES;
  readonly refundRules = REFUND_RULES;
  readonly cautions = CAUTIONS;
  readonly choiceOptions = CHOICE_OPTIONS;
  readonly minGain = PLAN.minReleaseGain;
  readonly discount = PLAN.buyDiscount;
  readonly cheapCall = CHEAP_CALL;

  readonly saved = signal<PlanState>(EMPTY_PLAN_STATE);
  readonly storageError = signal<string | null>(null);
  readonly query = signal('');
  readonly selectedId = signal<string | null>(null);
  readonly price = signal('');

  constructor() {
    afterNextRender(() => {
      try {
        this.saved.set(
          parsePlanState(this.document.defaultView?.localStorage.getItem(PLAN_STORAGE_KEY) ?? null),
        );
      } catch {
        this.storageError.set(
          'Impossibile leggere il piano salvato: si riparte dalle scelte base.',
        );
      }
    });
  }

  readonly auctionDate = computed(() => this.auction.auctionDate(this.data()));
  readonly dateOptions = computed(() => this.auction.config()?.auctionDateOptions ?? []);
  readonly cupsOn = computed(() => this.coppe() !== '0');
  readonly refund = computed(() => parseRefund(this.rimborso()));
  readonly refundKnown = computed(() => this.auction.config()?.releaseRefund ?? null);
  readonly refundLabel = computed(
    () => REFUND_RULES.find((r) => r.value === this.refund())?.label ?? '',
  );
  readonly caution = computed(() => parseCaution(this.prudenza()));

  readonly context = computed(() =>
    this.auction.planContext({
      auctionDate: this.auctionDate(),
      cups: this.cupsOn(),
      refund: this.refund(),
      caution: this.caution(),
    }),
  );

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

  /** Our choice for a player: what we set here, else what asta.json says, else the plan. */
  choiceOf(id: string): ReleaseChoice {
    const set = this.saved().choices[id];
    if (set) return set;
    const config = this.auction.config()?.ourChoices;
    if (config?.release.includes(id)) return 'release';
    if (config?.keep.includes(id)) return 'keep';
    return 'auto';
  }

  readonly bought = computed(() =>
    this.saved()
      .bought.map((b) => ({ ...b, candidate: this.byId().get(b.id) }))
      .filter((b): b is { id: string; price: number; candidate: PlanCandidate } => !!b.candidate),
  );

  readonly gone = computed(() =>
    this.saved()
      .gone.map((id) => this.byId().get(id))
      .filter((c): c is PlanCandidate => !!c),
  );

  private readonly choices = computed<PlanChoices>(() => {
    const ids = (this.context()?.input.owned ?? []).map((o) => o.projection.player.id);
    const saved = this.saved();
    return {
      release: new Set(ids.filter((id) => this.choiceOf(id) === 'release')),
      keep: new Set(ids.filter((id) => this.choiceOf(id) === 'keep')),
      bought: this.bought().map(({ candidate, price }) => ({ candidate, price })),
      gone: new Set(saved.gone),
    };
  });

  readonly plan = computed(() => {
    const context = this.context();
    return context ? planAuction(context.input, this.choices()) : null;
  });

  readonly state = computed<BuyState | null>(() => {
    const context = this.context();
    const plan = this.plan();
    if (!context || !plan) return null;
    return buyStateOf(
      context.input,
      new Set(plan.releases.map((r) => r.owned.projection.player.id)),
      this.choices(),
    );
  });

  readonly ownedRows = computed<OwnedRow[]>(() => {
    const releases = new Map(
      (this.plan()?.releases ?? []).map((r) => [r.owned.projection.player.id, r] as const),
    );
    // Read the saved state so the rows follow the choices.
    this.saved();
    return [...(this.context()?.input.owned ?? [])]
      .sort(
        (a, b) =>
          FIELD_ROLES.indexOf(a.projection.role) - FIELD_ROLES.indexOf(b.projection.role) ||
          b.projection.value - a.projection.value,
      )
      .map((owned) => {
        const id = owned.projection.player.id;
        const release = releases.get(id);
        return {
          owned,
          choice: this.choiceOf(id),
          released: !!release,
          gain: release && !release.decided ? release.gain : null,
        };
      });
  });

  readonly money = computed(() => {
    const context = this.context();
    const plan = this.plan();
    const state = this.state();
    if (!context || !plan || !state) return null;
    const refunds = plan.releases.reduce((sum, r) => sum + r.owned.refund, 0);
    const spent = this.bought().reduce((sum, b) => sum + b.price, 0);
    return { credits: context.input.credits, refunds, spent, left: state.budget };
  });

  readonly slots = computed(() => {
    const state = this.state();
    return FIELD_ROLES.map((role) => ({
      role,
      filled: state?.kept[role].length ?? 0,
      size: ROSTER_SIZE[role],
    }));
  });

  private advise(state: BuyState, candidate: PlanCandidate, inPlan: boolean): Advice {
    const advice = bidAdvice(state, candidate.projection.player.id);
    return {
      candidate,
      median: this.medians().get(candidate.projection.player.id) ?? candidate.price,
      maxBid: advice.maxBid,
      backup: advice.backup,
      inPlan,
    };
  }

  /** Who to aim for, per role: the plan's picks first, then whoever is still worth a bid. */
  readonly targets = computed(() => {
    const state = this.state();
    const plan = this.plan();
    const result = { D: [], C: [], A: [] } as Record<FieldRole, Advice[]>;
    if (!state || !plan) return result;
    const planned = new Set(plan.buy.buys.map((b) => b.projection.player.id));
    for (const role of FIELD_ROLES) {
      if (state.kept[role].length >= ROSTER_SIZE[role]) continue;
      const pool = state.candidates
        .filter((c) => c.projection.role === role)
        .sort((a, b) => b.projection.value - a.projection.value);
      const chosen = [
        ...pool.filter((c) => planned.has(c.projection.player.id)),
        ...pool.filter((c) => !planned.has(c.projection.player.id)).slice(0, TARGETS_PER_ROLE),
      ];
      result[role] = chosen
        .map((c) => this.advise(state, c, planned.has(c.projection.player.id)))
        .filter((a) => a.maxBid > 0)
        .sort((a, b) => Number(b.inPlan) - Number(a.inPlan) || b.maxBid - a.maxBid);
    }
    return result;
  });

  /** Cheap players worth calling ourselves: others care little, they still help us. */
  readonly toCall = computed(() => {
    const state = this.state();
    if (!state) return [];
    return FIELD_ROLES.flatMap((role) => this.targets()[role])
      .filter((a) => a.median <= CHEAP_CALL && a.median <= a.maxBid)
      .map((a) => ({
        ...a,
        gain: gainAt(state, a.candidate.projection.player.id, Math.max(1, a.median)),
      }))
      .filter((a) => a.gain > 0)
      .sort((a, b) => b.gain - a.gain)
      .slice(0, 8);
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
    if (this.saved().bought.some((b) => b.id === id)) return 'bought';
    if (this.saved().gone.includes(id)) return 'gone';
    return 'open';
  });

  readonly selectedAdvice = computed<Advice | null>(() => {
    const candidate = this.selected();
    const state = this.state();
    if (!candidate || !state || this.selectedStatus() !== 'open') return null;
    const inPlan = !!this.plan()?.buy.buys.some(
      (b) => b.projection.player.id === candidate.projection.player.id,
    );
    return this.advise(withCandidate(state, candidate), candidate, inPlan);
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

  readonly payload = computed<ExportPayload | null>(() => {
    const plan = this.plan();
    const money = this.money();
    if (!plan || !money) return null;
    const title = `Piano d'asta Beermingham · ${this.longDate(this.auctionDate())}`;
    const targets = FIELD_ROLES.flatMap((role) => this.targets()[role]);
    return {
      filename: `piano-asta-${this.auctionDate()}`,
      title,
      headers: ['Tipo', 'Ruolo', 'Calciatore', 'Squadra', 'Crediti', 'Serve circa', 'Fino a'],
      rows: [
        ...plan.releases.map((r) => [
          r.decided ? 'Svincolo deciso' : 'Svincolo consigliato',
          r.owned.projection.role,
          r.owned.projection.player.name,
          r.owned.projection.player.team,
          r.owned.refund,
          null,
          null,
        ]),
        ...this.bought().map((b) => [
          'Preso',
          b.candidate.projection.role,
          b.candidate.projection.player.name,
          b.candidate.projection.player.team,
          b.price,
          null,
          null,
        ]),
        ...targets.map((t) => [
          t.inPlan ? 'Obiettivo' : 'Alternativa',
          t.candidate.projection.role,
          t.candidate.projection.player.name,
          t.candidate.projection.player.team,
          null,
          t.median,
          t.maxBid,
        ]),
      ],
      text: [
        title,
        `Rimborso: ${this.refundLabel()}${this.refundKnown() ? '' : ' (ipotesi)'} · prudenza ${this.caution()}`,
        `Crediti ${money.credits} + rimborsi ${money.refunds} − spesi ${money.spent} = ${money.left}`,
        '',
        `SVINCOLI: ${plan.releases.map((r) => r.owned.projection.player.name).join(', ') || 'nessuno'}`,
        '',
        'OBIETTIVI (serve circa · fino a)',
        ...targets.map(
          (t) =>
            `${t.inPlan ? '★' : '·'} ${t.candidate.projection.role} ${t.candidate.projection.player.name} · ${t.median} · ${t.maxBid}`,
        ),
      ].join('\n'),
    };
  });

  owner(id: string | null): string {
    return id ? (this.league.team(id)?.short ?? id) : 'Libero';
  }

  num(value: number): string {
    return (Math.abs(value) < 0.05 ? 0 : value).toLocaleString('it-IT', {
      maximumFractionDigits: 1,
    });
  }

  longDate(iso: string): string {
    return iso ? LONG_DATE.format(new Date(`${iso}T12:00:00`)) : '';
  }

  setParam(name: string, value: string | null): void {
    void this.router.navigate([], {
      queryParams: { [name]: value || null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  setChoice(id: string, choice: ReleaseChoice): void {
    this.save({ ...this.saved(), choices: { ...this.saved().choices, [id]: choice } });
  }

  select(id: string): void {
    this.selectedId.set(id);
    this.price.set('');
    this.document.getElementById('plan-call')?.scrollIntoView?.({ block: 'start' });
  }

  buy(): void {
    const id = this.selectedId();
    const raw = this.price().trim();
    if (!id || !raw || this.priceError()) return;
    this.save({ ...this.saved(), bought: [...this.saved().bought, { id, price: Number(raw) }] });
    this.clearSelection();
  }

  lose(): void {
    const id = this.selectedId();
    if (!id) return;
    this.save({ ...this.saved(), gone: [...this.saved().gone, id] });
    this.clearSelection();
  }

  undoBuy(id: string): void {
    this.save({ ...this.saved(), bought: this.saved().bought.filter((b) => b.id !== id) });
  }

  undoGone(id: string): void {
    this.save({ ...this.saved(), gone: this.saved().gone.filter((g) => g !== id) });
  }

  reset(): void {
    if (
      this.document.defaultView?.confirm(
        'Cancellare acquisti segnati e scelte sugli svincoli fatte qui?',
      ) === false
    ) {
      return;
    }
    this.save(EMPTY_PLAN_STATE);
    this.clearSelection();
  }

  private clearSelection(): void {
    this.selectedId.set(null);
    this.query.set('');
    this.price.set('');
  }

  private save(state: PlanState): void {
    this.saved.set(state);
    try {
      this.document.defaultView?.localStorage.setItem(PLAN_STORAGE_KEY, JSON.stringify(state));
      this.storageError.set(null);
    } catch {
      this.storageError.set(
        'Il browser non salva il piano: resta valido solo finché la pagina è aperta.',
      );
    }
  }
}
