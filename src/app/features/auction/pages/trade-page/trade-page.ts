import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { Router } from '@angular/router';
import { ExportPayload } from '../../../../core/export.service';
import { ExportMenu } from '../../../../shared/export-menu/export-menu';
import { TeamBadge } from '../../../../shared/team-badge/team-badge';
import { PageHeader } from '../../../league/components/page-header';
import { LeagueService } from '../../../league/services/league.service';
import { AuctionTabs } from '../../components/auction-tabs';
import { FIELD_ROLES, FieldRole, PlayerProjection } from '../../models/expected-points';
import { replacementValues } from '../../models/market';
import {
  evaluateTrade,
  suggestTrades,
  TRADE,
  TradeSuggestion,
  TradeVerdict,
} from '../../models/trade';
import { AuctionDataService } from '../../services/auction-data.service';

const ROLE_LABELS: Record<FieldRole, string> = {
  D: 'Difensori',
  C: 'Centrocampisti',
  A: 'Attaccanti',
};

const ROLE_SINGULAR: Record<FieldRole, [string, string]> = {
  D: ['difensore', 'difensori'],
  C: ['centrocampista', 'centrocampisti'],
  A: ['attaccante', 'attaccanti'],
};

const ROLE_BADGES: Record<FieldRole, string> = {
  D: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300',
  C: 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300',
  A: 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300',
};

const VERDICTS: Record<TradeVerdict, { title: string; text: string; tone: string }> = {
  conviene: {
    title: 'Accetta: lo scambio ci conviene',
    text: 'Nel complesso la squadra migliora.',
    tone: 'border-emerald-300 bg-emerald-50 dark:border-emerald-800 dark:bg-emerald-950/40',
  },
  pari: {
    title: 'Più o meno pari',
    text: 'La squadra resta quasi uguale: accetta solo se ti serve per altri motivi (ruoli, crediti, gusto).',
    tone: 'border-amber-300 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/40',
  },
  'non-conviene': {
    title: 'Rifiuta: lo scambio non ci conviene',
    text: 'Nel complesso la squadra peggiora.',
    tone: 'border-rose-300 bg-rose-50 dark:border-rose-800 dark:bg-rose-950/40',
  },
};

/** Rows of the player comparison: label, value and format. */
const PLAYER_ROWS: readonly {
  label: string;
  get: (p: PlayerProjection) => number;
  format: 'pct' | 'num' | 'one' | 'int';
}[] = [
  { label: 'Valore', get: (p) => p.value, format: 'one' },
  { label: 'Punti attesi', get: (p) => p.points, format: 'one' },
  { label: 'Prob. di voto', get: (p) => p.pAvg, format: 'pct' },
  { label: 'FV atteso', get: (p) => p.xfv, format: 'num' },
  { label: 'FVM', get: (p) => p.player.fvm.value, format: 'int' },
];

const ITALIAN = new Intl.NumberFormat('it-IT', { maximumFractionDigits: 2 });
const DATE = new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'short' });

/** Today as YYYY-MM-DD in local time: a trade counts from the next round. */
function today(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

const idsOf = (value: string | undefined) =>
  new Set((value ?? '').split(',').filter((id) => id.length > 0));

@Component({
  selector: 'app-trade-page',
  imports: [PageHeader, ExportMenu, TeamBadge, AuctionTabs],
  templateUrl: './trade-page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TradePage {
  /** Query parameters. */
  readonly squadra = input<string>();
  readonly diamo = input<string>();
  readonly riceviamo = input<string>();
  /** Settings of the other auction pages, passed on by the tabs. */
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
  readonly verdicts = VERDICTS;
  readonly playerRows = PLAYER_ROWS;
  readonly threshold = TRADE.threshold;

  readonly cupsOn = computed(() => this.coppe() !== '0');
  readonly from = today();
  readonly projections = computed(() => this.auction.project(this.from, this.cupsOn()));
  readonly firstRound = computed(() => this.projections()[0]?.fixtures[0]?.fantaRound ?? null);
  readonly myId = computed(() => this.league.info()?.myTeamId ?? null);

  /** Field players of every fanta team, best first within each role. */
  readonly rosters = computed(() => {
    const byId = new Map(this.projections().map((p) => [p.player.id, p]));
    const rosters = new Map<string, PlayerProjection[]>();
    for (const [id, entry] of this.auction.rosterEntries()) {
      const projection = byId.get(id);
      if (!projection) continue;
      const list = rosters.get(entry.teamId) ?? [];
      list.push(projection);
      rosters.set(entry.teamId, list);
    }
    for (const list of rosters.values()) {
      list.sort(
        (a, b) => FIELD_ROLES.indexOf(a.role) - FIELD_ROLES.indexOf(b.role) || b.value - a.value,
      );
    }
    return rosters;
  });

  /** Value of the free player a team gets at the auction for a slot left empty. */
  readonly replacement = computed(() => {
    const owners = this.auction.owners();
    return replacementValues(this.projections().filter((p) => !owners.has(p.player.id)));
  });

  readonly ours = computed(() => {
    const id = this.myId();
    return id ? (this.rosters().get(id) ?? []) : [];
  });

  readonly opponents = computed(() => {
    const myId = this.myId();
    return this.league
      .standings()
      .map((row) => row.team)
      .filter((team) => team.id !== myId && this.rosters().has(team.id));
  });

  readonly team = computed(() => {
    const id = this.squadra();
    return this.opponents().find((team) => team.id === id) ?? null;
  });

  readonly theirs = computed(() => {
    const team = this.team();
    return team ? (this.rosters().get(team.id) ?? []) : [];
  });

  readonly giveIds = computed(() => idsOf(this.diamo()));
  readonly getIds = computed(() => idsOf(this.riceviamo()));
  readonly give = computed(() => this.ours().filter((p) => this.giveIds().has(p.player.id)));
  readonly get = computed(() => this.theirs().filter((p) => this.getIds().has(p.player.id)));

  readonly evaluation = computed(() => {
    const give = this.give();
    const get = this.get();
    if (!give.length || !get.length) return null;
    return evaluateTrade(this.ours(), this.theirs(), give, get, this.replacement());
  });

  /** What the trade leaves us to fix: a role with one player less to buy at the auction. */
  readonly notes = computed(() => {
    const evaluation = this.evaluation();
    if (!evaluation) return [];
    const notes: string[] = [];
    for (const role of FIELD_ROLES) {
      const n = evaluation.countDelta[role];
      if (n < 0) {
        const [one, many] = ROLE_SINGULAR[role];
        notes.push(
          `Restiamo con ${-n} ${-n === 1 ? one : many} in meno: ${-n === 1 ? 'va preso' : 'vanno presi'} all’asta (nel conto c’è uno svincolato qualsiasi).`,
        );
      } else if (n > 0) {
        const [one, many] = ROLE_SINGULAR[role];
        notes.push(
          `Abbiamo ${n} ${n === 1 ? one : many} in più: ${n === 1 ? 'il peggiore va svincolato' : 'i peggiori vanno svincolati'} (nel conto non pesa).`,
        );
      }
    }
    for (const p of this.get()) {
      if (p.injury) {
        notes.push(
          p.injury.until
            ? `${p.player.name} è infortunato fino al ${this.shortDate(p.injury.until)}: è già nel conto.`
            : `${p.player.name} è fuori per la stagione.`,
        );
      }
    }
    return notes;
  });

  readonly suggestions = computed<TradeSuggestion[]>(() => {
    const myId = this.myId();
    if (!myId || !this.ours().length) return [];
    const others = new Map(
      [...this.rosters()].filter(([teamId]) => teamId !== myId),
    ) as ReadonlyMap<string, readonly PlayerProjection[]>;
    return suggestTrades(this.ours(), others, this.replacement(), this.untouchable());
  });

  /** Players we never offer: the ones we decided to keep. */
  readonly untouchable = computed(() => new Set(this.auction.config()?.ourChoices.keep ?? []));

  readonly payload = computed<ExportPayload | null>(() => {
    const list = this.suggestions();
    const evaluation = this.evaluation();
    if (!list.length && !evaluation) return null;
    const lines: string[] = ['Confronto e scambi', ''];
    if (evaluation) {
      lines.push(
        `Scambio con ${this.team()?.name}: diamo ${this.names(this.give())}, riceviamo ${this.names(this.get())}`,
        `${VERDICTS[evaluation.verdict].title} (${this.signed(evaluation.ourDelta)} punti)`,
        '',
      );
    }
    lines.push('Scambi da proporre:');
    for (const s of list) {
      lines.push(
        `- ${this.teamName(s.teamId)}: diamo ${this.names(s.give)}, riceviamo ${this.names(s.get)} · noi ${this.signed(s.evaluation.ourDelta)}, loro ${this.signed(s.evaluation.theirDelta)}`,
      );
    }
    return {
      filename: 'scambi',
      title: 'Confronto e scambi',
      headers: [
        'Squadra',
        'Diamo',
        'Riceviamo',
        'Per noi',
        'Per loro (modello)',
        'FVM dato',
        'FVM ricevuto',
      ],
      rows: list.map((s) => [
        this.teamName(s.teamId),
        this.names(s.give),
        this.names(s.get),
        round(s.evaluation.ourDelta, 1),
        round(s.evaluation.theirDelta, 1),
        s.evaluation.fvmGive,
        s.evaluation.fvmGet,
      ]),
      text: lines.join('\n'),
    };
  });

  byRole(list: readonly PlayerProjection[], role: FieldRole): PlayerProjection[] {
    return list.filter((p) => p.role === role);
  }

  names(list: readonly PlayerProjection[]): string {
    return list.map((p) => p.player.name).join(' + ');
  }

  teamName(id: string): string {
    return this.league.team(id)?.name ?? id;
  }

  teamOf(id: string) {
    return this.league.team(id);
  }

  num(value: number, digits = 1): string {
    return ITALIAN.format(round(value, digits));
  }

  signed(value: number, digits = 1): string {
    const text = this.num(value, digits);
    return round(value, digits) > 0 ? `+${text}` : text;
  }

  pct(value: number): string {
    return `${Math.round(value * 100)}%`;
  }

  format(value: number, format: 'pct' | 'num' | 'one' | 'int'): string {
    if (format === 'pct') return this.pct(value);
    if (format === 'int') return this.num(value, 0);
    return this.num(value, format === 'one' ? 1 : 2);
  }

  total(list: readonly PlayerProjection[], get: (p: PlayerProjection) => number): number {
    return list.reduce((sum, p) => sum + get(p), 0);
  }

  shortDate(iso: string): string {
    return DATE.format(new Date(`${iso}T12:00:00`));
  }

  chooseTeam(id: string): void {
    this.setParams({ squadra: id || null, riceviamo: null });
  }

  toggle(side: 'diamo' | 'riceviamo', id: string, on: boolean): void {
    const ids = new Set(side === 'diamo' ? this.giveIds() : this.getIds());
    if (on) ids.add(id);
    else ids.delete(id);
    this.setParams({ [side]: [...ids].join(',') || null });
  }

  setCups(on: boolean): void {
    this.setParams({ coppe: on ? null : '0' });
  }

  clear(): void {
    this.setParams({ diamo: null, riceviamo: null });
  }

  load(s: TradeSuggestion): void {
    this.setParams({
      squadra: s.teamId,
      diamo: s.give.map((p) => p.player.id).join(','),
      riceviamo: s.get.map((p) => p.player.id).join(','),
    });
    globalThis.scrollTo?.({ top: 0, behavior: 'smooth' });
  }

  private setParams(params: Record<string, string | null>): void {
    void this.router.navigate([], {
      queryParams: params,
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }
}

function round(value: number, digits: number): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}
