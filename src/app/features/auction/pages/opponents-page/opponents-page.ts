import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { ExportPayload } from '../../../../core/export.service';
import { ExportMenu } from '../../../../shared/export-menu/export-menu';
import { TeamBadge } from '../../../../shared/team-badge/team-badge';
import { PageHeader } from '../../../league/components/page-header';
import { LeagueService } from '../../../league/services/league.service';
import { AuctionTabs } from '../../components/auction-tabs';
import { FIELD_ROLES, FieldRole } from '../../models/expected-points';
import {
  forecastMarket,
  MARKET,
  OwnedPlayer,
  PlayerForecast,
  REFUND_RULES,
  RefundRule,
  TeamForecast,
} from '../../models/market';
import { AuctionDataService } from '../../services/auction-data.service';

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

@Component({
  selector: 'app-opponents-page',
  imports: [RouterLink, PageHeader, ExportMenu, TeamBadge, AuctionTabs],
  templateUrl: './opponents-page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OpponentsPage {
  /** Query parameters. */
  readonly data = input<string>();
  readonly coppe = input<string>();
  readonly rimborso = input<string>();
  readonly ruolo = input<string>();
  /** Setting of the plan page, passed on by the tabs. */
  readonly prudenza = input<string>();

  readonly auction = inject(AuctionDataService);
  readonly league = inject(LeagueService);
  private readonly router = inject(Router);

  readonly roles = FIELD_ROLES;
  readonly roleLabels = ROLE_LABELS;
  readonly roleBadges = ROLE_BADGES;
  readonly refundRules = REFUND_RULES;
  readonly runs = MARKET.runs;

  readonly limit = signal(40);

  readonly auctionDate = computed(() => this.auction.auctionDate(this.data()));
  readonly dateOptions = computed(() => this.auction.config()?.auctionDateOptions ?? []);
  readonly cupsOn = computed(() => this.coppe() !== '0');
  readonly refundKnown = computed(() => this.auction.config()?.releaseRefund ?? null);
  readonly refund = computed<RefundRule>(() => {
    const value = this.rimborso();
    return REFUND_RULES.some((r) => r.value === value) ? (value as RefundRule) : 'meta';
  });
  readonly refundLabel = computed(
    () => REFUND_RULES.find((r) => r.value === this.refund())?.label ?? '',
  );
  readonly role = computed<FieldRole | null>(() => {
    const value = this.ruolo()?.toUpperCase();
    return FIELD_ROLES.includes(value as FieldRole) ? (value as FieldRole) : null;
  });

  readonly forecast = computed(() => {
    const projections = this.auction.project(this.auctionDate(), this.cupsOn());
    const standings = this.league.standings();
    if (!projections.length || !standings.length) return null;
    const byId = new Map(projections.map((p) => [p.player.id, p]));
    const owned: OwnedPlayer[] = [];
    for (const [id, entry] of this.auction.rosterEntries()) {
      const projection = byId.get(id);
      if (!projection) continue;
      owned.push({
        teamId: entry.teamId,
        projection,
        cost: entry.player.cost,
        quotation: entry.player.quotation,
      });
    }
    const leader = standings[0].points;
    return forecastMarket(
      {
        teams: standings.map((row) => ({
          team: row.team,
          position: row.position,
          points: row.points,
          gapToTop: leader - row.points,
          teamsCount: standings.length,
        })),
        projections,
        owned,
      },
      { refund: this.refund() },
    );
  });

  /** Our team last: the cards are about the others. */
  readonly teams = computed(() => {
    const teams = this.forecast()?.teams ?? [];
    return [
      ...teams.filter((t) => !this.league.isMine(t.team.id)),
      ...teams.filter((t) => this.league.isMine(t.team.id)),
    ];
  });

  readonly players = computed(() => {
    const role = this.role();
    return (this.forecast()?.players ?? []).filter(
      (p) => p.pSold >= 0.05 && (!role || p.projection.role === role),
    );
  });
  readonly visiblePlayers = computed(() => this.players().slice(0, this.limit()));

  readonly payload = computed<ExportPayload | null>(() => {
    const forecast = this.forecast();
    if (!forecast) return null;
    const title = `Previsione avversari · asta del ${this.longDate(this.auctionDate())}`;
    const teamLines = this.teams().flatMap((t) => [
      '',
      `🛡️ ${t.team.name} (${t.position}°, ${t.credits} cr)`,
      ...t.profile,
      `Scenario più probabile (${this.pct(t.scenario.share)} delle simulazioni)`,
      `Svincola: ${t.scenario.releases.map((r) => r.projection.player.name).join(', ') || 'nessuno'}`,
      `Compra: ${
        t.scenario.buys
          .map((x) => `${x.projection.player.name} ~${Math.round(x.price)} cr`)
          .join(', ') || 'nessuno'
      }`,
    ]);
    return {
      filename: `previsione-avversari-${this.auctionDate()}`,
      title,
      headers: [
        'Ruolo',
        'Calciatore',
        'Squadra',
        'Ora a',
        'Prob. all’asta',
        'Prob. venduto',
        'Prezzo mediano',
        'Prezzo 10%',
        'Prezzo 90%',
        'Favorito',
        'Prob. favorito',
        'Secondo',
        'Prob. secondo',
        'Valore',
      ],
      rows: this.players().map((p) => [
        p.projection.role,
        p.projection.player.name,
        p.projection.player.team,
        this.teamShort(p.owner),
        round(p.pAvailable, 2),
        round(p.pSold, 2),
        p.price?.median ?? null,
        p.price?.p10 ?? null,
        p.price?.p90 ?? null,
        this.teamShort(p.buyers[0]?.teamId ?? null),
        round(p.buyers[0]?.p ?? 0, 2),
        this.teamShort(p.buyers[1]?.teamId ?? null),
        round(p.buyers[1]?.p ?? 0, 2),
        round(p.projection.value, 1),
      ]),
      text: [
        title,
        `Rimborso svincoli: ${this.refundLabel()}${this.refundKnown() ? '' : ' (ipotesi)'}`,
        ...teamLines,
        '',
        'PREZZI PREVISTI',
        ...this.players()
          .slice(0, 30)
          .map(
            (p) =>
              `${p.projection.role} ${p.projection.player.name} (${p.projection.player.team}) · ${p.price?.median ?? 1} cr (${p.price?.p10 ?? 1}–${p.price?.p90 ?? 1}) · ${p.buyers
                .slice(0, 2)
                .map((b) => `${this.teamShort(b.teamId)} ${this.pct(b.p)}`)
                .join(', ')}`,
          ),
      ].join('\n'),
    };
  });

  team(id: string | null) {
    return id ? this.league.team(id) : null;
  }

  teamShort(id: string | null): string {
    if (!id) return 'Libero';
    return this.league.team(id)?.short ?? id;
  }

  slotsText(t: TeamForecast): string {
    return FIELD_ROLES.map((role) => `${role} ${this.num(t.slots[role])}`).join(' · ');
  }

  originText(p: PlayerForecast): string {
    if (!p.owner) return 'Libero';
    return `Svincolo ${this.teamShort(p.owner)} (${this.pct(p.pAvailable)})`;
  }

  /** Releases outside the most likely scenario that still have a fair chance. */
  otherReleases(t: TeamForecast): TeamForecast['releases'] {
    const inScenario = new Set(t.scenario.releases.map((r) => r.projection.player.id));
    return t.releases.filter((r) => !inScenario.has(r.projection.player.id) && r.p >= 0.15);
  }

  pct(value: number): string {
    return `${Math.round(value * 100)}%`;
  }

  num(value: number): string {
    return value.toLocaleString('it-IT', { maximumFractionDigits: 1 });
  }

  longDate(iso: string): string {
    return iso ? LONG_DATE.format(new Date(`${iso}T12:00:00`)) : '';
  }

  showMore(): void {
    this.limit.update((n) => n + 40);
  }

  setParam(name: string, value: string | null): void {
    this.limit.set(40);
    void this.router.navigate([], {
      queryParams: { [name]: value || null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }
}

function round(value: number, digits: number): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}
