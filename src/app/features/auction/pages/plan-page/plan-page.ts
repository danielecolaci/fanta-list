import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { ExportPayload } from '../../../../core/export.service';
import { ExportMenu } from '../../../../shared/export-menu/export-menu';
import { PageHeader } from '../../../league/components/page-header';
import { LeagueService } from '../../../league/services/league.service';
import { AuctionTabs } from '../../components/auction-tabs';
import { FIELD_ROLES, FieldRole } from '../../models/expected-points';
import { REFUND_RULES, RefundRule } from '../../models/market';
import { bidAdvice, buyStateOf, PLAN, PlanCandidate, planAuction } from '../../models/plan';
import { AuctionDataService, Caution, CAUTIONS } from '../../services/auction-data.service';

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

const LONG_DATE = new Intl.DateTimeFormat('it-IT', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

export function parseRefund(value: string | undefined): RefundRule {
  return REFUND_RULES.some((r) => r.value === value) ? (value as RefundRule) : 'meta';
}

export function parseCaution(value: string | undefined): Caution {
  return CAUTIONS.some((c) => c.value === value) ? (value as Caution) : 'media';
}

export interface TargetRow {
  candidate: PlanCandidate;
  /** Median price to win him. */
  median: number;
  maxBid: number;
  backup: PlanCandidate | null;
  inPlan: boolean;
}

@Component({
  selector: 'app-plan-page',
  imports: [RouterLink, PageHeader, ExportMenu, AuctionTabs],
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
  readonly league = inject(LeagueService);
  private readonly router = inject(Router);

  readonly roles = FIELD_ROLES;
  readonly roleLabels = ROLE_LABELS;
  readonly roleBadges = ROLE_BADGES;
  readonly refundRules = REFUND_RULES;
  readonly cautions = CAUTIONS;
  readonly minGain = PLAN.minReleaseGain;
  readonly discount = PLAN.buyDiscount;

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

  readonly plan = computed(() => {
    const context = this.context();
    return context ? planAuction(context.input) : null;
  });

  readonly medians = computed(
    () =>
      new Map(
        (this.context()?.forecast.players ?? []).map((p) => [
          p.projection.player.id,
          p.priceToWin.median,
        ]),
      ),
  );

  private readonly state = computed(() => {
    const context = this.context();
    const plan = this.plan();
    if (!context || !plan) return null;
    return buyStateOf(
      context.input,
      new Set(plan.releases.map((r) => r.owned.projection.player.id)),
    );
  });

  /** The plan's purchases with how far to go for each. */
  readonly targets = computed<TargetRow[]>(() => {
    const plan = this.plan();
    const state = this.state();
    if (!plan || !state) return [];
    return plan.buy.buys.map((candidate) => this.row(candidate, true));
  });

  /** Other players worth a bid if they come cheap, per role. */
  readonly alternatives = computed(() => {
    const context = this.context();
    const plan = this.plan();
    if (!context || !plan) return [];
    const planned = new Set(plan.buy.buys.map((b) => b.projection.player.id));
    return FIELD_ROLES.map((role) => ({
      role,
      rows: context.input.candidates
        .filter((c) => c.projection.role === role && !planned.has(c.projection.player.id))
        .slice(0, 8)
        .map((c) => this.row(c, false))
        .filter((row) => row.maxBid > 0),
    }));
  });

  readonly totals = computed(() => {
    const plan = this.plan();
    const context = this.context();
    if (!plan || !context) return null;
    const refunds = plan.releases.reduce((sum, r) => sum + r.owned.refund, 0);
    return {
      credits: context.input.credits,
      refunds,
      budget: context.input.credits + refunds,
      spent: plan.buy.spent,
      gain: plan.buy.value - plan.baseValue,
    };
  });

  readonly payload = computed<ExportPayload | null>(() => {
    const plan = this.plan();
    const totals = this.totals();
    if (!plan || !totals) return null;
    const title = `Piano d'asta Beermingham · ${this.longDate(this.auctionDate())}`;
    const lines = [
      title,
      `Rimborso: ${this.refundLabel()}${this.refundKnown() ? '' : ' (ipotesi)'} · prudenza ${this.caution()}`,
      `Crediti ${totals.credits} + rimborsi ${totals.refunds} = ${totals.budget} · spesa prevista ${totals.spent}`,
      '',
      'SVINCOLI',
      ...plan.releases.map(
        (r) =>
          `${r.owned.projection.role} ${r.owned.projection.player.name} · +${r.owned.refund} cr · +${this.num(r.gain)} punti`,
      ),
      '',
      'OBIETTIVI',
      ...this.targets().map(
        (t) =>
          `${t.candidate.projection.role} ${t.candidate.projection.player.name} (${t.candidate.projection.player.team}) · serve ~${t.median} · fino a ${t.maxBid}${t.backup ? ` · se no ${t.backup.projection.player.name}` : ''}`,
      ),
    ];
    return {
      filename: `piano-asta-${this.auctionDate()}`,
      title,
      headers: [
        'Tipo',
        'Ruolo',
        'Calciatore',
        'Squadra',
        'Crediti',
        'Prezzo mediano',
        'Rilancia fino a',
        'Alternativa',
        'Valore',
      ],
      rows: [
        ...plan.releases.map((r) => [
          'Svincolo',
          r.owned.projection.role,
          r.owned.projection.player.name,
          r.owned.projection.player.team,
          r.owned.refund,
          null,
          null,
          null,
          round(r.owned.projection.value),
        ]),
        ...this.targets().map((t) => [
          'Acquisto',
          t.candidate.projection.role,
          t.candidate.projection.player.name,
          t.candidate.projection.player.team,
          t.candidate.price,
          t.median,
          t.maxBid,
          t.backup?.projection.player.name ?? null,
          round(t.candidate.projection.value),
        ]),
      ],
      text: lines.join('\n'),
    };
  });

  private row(candidate: PlanCandidate, inPlan: boolean): TargetRow {
    const advice = bidAdvice(this.state()!, candidate.projection.player.id);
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

  pct(value: number): string {
    return `${Math.round(value * 100)}%`;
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
}

function round(value: number): number {
  return Math.round(value * 10) / 10;
}
