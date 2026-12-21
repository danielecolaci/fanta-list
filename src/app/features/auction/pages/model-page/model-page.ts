import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { ExportPayload } from '../../../../core/export.service';
import { ExportMenu } from '../../../../shared/export-menu/export-menu';
import { TeamBadge } from '../../../../shared/team-badge/team-badge';
import { PageHeader } from '../../../league/components/page-header';
import { LeagueService } from '../../../league/services/league.service';
import { normalizeSearch } from '../../../players/models/player.model';
import {
  DEFAULT_OPTIONS,
  FIELD_ROLES,
  FieldRole,
  MODEL,
  PlayerProjection,
} from '../../models/expected-points';
import { AuctionDataService } from '../../services/auction-data.service';
import { AuctionTabs } from '../../components/auction-tabs';

type OwnerFilter = 'tutti' | 'liberi' | 'noi' | 'altri';
type SortKey =
  | 'valore'
  | 'punti'
  | 'fv'
  | 'voto'
  | 'nome'
  | 'pv'
  | 'fm'
  | 'mv'
  | 'mvAttesa'
  | 'gol'
  | 'assist'
  | 'rigori'
  | 'cartellini'
  | 'modificatore'
  | 'votiAttesi'
  | 'squalifiche';

const OWNER_FILTERS: readonly { value: OwnerFilter; label: string }[] = [
  { value: 'liberi', label: 'Liberi' },
  { value: 'tutti', label: 'Tutti' },
  { value: 'noi', label: 'Nostri' },
  { value: 'altri', label: 'Altre squadre' },
];

const SORTS: readonly { value: SortKey; label: string }[] = [
  { value: 'valore', label: 'Valore sopra rimpiazzo' },
  { value: 'punti', label: 'Punti attesi' },
  { value: 'fv', label: 'Fantavoto atteso' },
  { value: 'voto', label: 'Probabilità di voto' },
  { value: 'votiAttesi', label: 'Voti attesi' },
  { value: 'gol', label: 'Gol attesi (bonus a partita)' },
  { value: 'assist', label: 'Assist attesi (bonus a partita)' },
  { value: 'rigori', label: 'Rigori (bonus a partita)' },
  { value: 'mvAttesa', label: 'Voto atteso' },
  { value: 'modificatore', label: 'Modificatore difesa' },
  { value: 'cartellini', label: 'Cartellini (malus)' },
  { value: 'squalifiche', label: 'Squalifiche attese' },
  { value: 'pv', label: 'Partite a voto' },
  { value: 'fm', label: 'Fantamedia stagione' },
  { value: 'mv', label: 'Media voto stagione' },
  { value: 'nome', label: 'Nome' },
];

/** How each sort reads a player; names sort A→Z, everything else from the highest. */
const SORT_KEYS: Record<Exclude<SortKey, 'nome'>, (p: PlayerProjection) => number> = {
  valore: (p) => p.value,
  punti: (p) => p.points,
  fv: (p) => p.xfv,
  voto: (p) => p.pAvg,
  pv: (p) => p.stat?.pv ?? 0,
  fm: (p) => p.stat?.fm ?? 0,
  mv: (p) => p.stat?.mv ?? 0,
  mvAttesa: (p) => p.parts.vote,
  gol: (p) => p.parts.goals,
  assist: (p) => p.parts.assists,
  rigori: (p) => p.parts.penalties,
  cartellini: (p) => p.parts.cards,
  modificatore: (p) => p.parts.modifier,
  votiAttesi: (p) => p.expectedVotes,
  squalifiche: (p) => p.expectedBans,
};

/** Rows of the comparison: label, value and whether higher is better. */
const COMPARE_ROWS: readonly {
  label: string;
  get: (p: PlayerProjection) => number;
  format: 'pct' | 'num' | 'one';
  higher: boolean;
}[] = [
  { label: 'Probabilità di voto', get: (p) => p.pAvg, format: 'pct', higher: true },
  { label: 'Voti attesi', get: (p) => p.expectedVotes, format: 'one', higher: true },
  { label: 'Voto atteso', get: (p) => p.parts.vote, format: 'num', higher: true },
  { label: 'Gol (a partita)', get: (p) => p.parts.goals, format: 'num', higher: true },
  { label: 'Assist (a partita)', get: (p) => p.parts.assists, format: 'num', higher: true },
  { label: 'Rigori (a partita)', get: (p) => p.parts.penalties, format: 'num', higher: true },
  { label: 'Cartellini (a partita)', get: (p) => p.parts.cards, format: 'num', higher: true },
  { label: 'Modificatore', get: (p) => p.parts.modifier, format: 'num', higher: true },
  { label: 'Fantavoto atteso', get: (p) => p.xfv, format: 'num', higher: true },
  { label: 'Punti attesi', get: (p) => p.points, format: 'one', higher: true },
  { label: 'Valore', get: (p) => p.value, format: 'one', higher: true },
];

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

const ITALIAN = new Intl.NumberFormat('it-IT', { maximumFractionDigits: 2 });
const DATE = new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'short' });
const LONG_DATE = new Intl.DateTimeFormat('it-IT', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

@Component({
  selector: 'app-model-page',
  imports: [RouterLink, PageHeader, ExportMenu, TeamBadge, AuctionTabs],
  templateUrl: './model-page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ModelPage {
  /** Query parameters. */
  readonly ruolo = input<string>();
  readonly chi = input<string>();
  readonly q = input<string>();
  readonly data = input<string>();
  readonly coppe = input<string>();
  readonly ordine = input<string>();
  readonly verso = input<string>();
  /** Comparison: one of our players and any other. */
  readonly mio = input<string>();
  readonly vs = input<string>();
  /** Settings of the other auction pages, passed on by the tabs. */
  readonly rimborso = input<string>();
  readonly prudenza = input<string>();

  readonly auction = inject(AuctionDataService);
  readonly league = inject(LeagueService);
  private readonly router = inject(Router);

  readonly roles = FIELD_ROLES;
  readonly roleLabels = ROLE_LABELS;
  readonly roleBadges = ROLE_BADGES;
  readonly ownerFilters = OWNER_FILTERS;
  readonly sorts = SORTS;
  readonly compareRows = COMPARE_ROWS;
  readonly compareQuery = signal('');
  readonly model = MODEL;
  readonly replacement = DEFAULT_OPTIONS.replacement;

  readonly expanded = signal<string | null>(null);

  readonly role = computed<FieldRole | null>(() => {
    const value = this.ruolo()?.toUpperCase();
    return FIELD_ROLES.includes(value as FieldRole) ? (value as FieldRole) : null;
  });
  readonly owner = computed<OwnerFilter>(() => {
    const value = this.chi();
    return OWNER_FILTERS.some((f) => f.value === value) ? (value as OwnerFilter) : 'liberi';
  });
  readonly sort = computed<SortKey>(() => {
    const value = this.ordine();
    return SORTS.some((s) => s.value === value) ? (value as SortKey) : 'valore';
  });
  /** Names A→Z and numbers from the highest by default; the other way when asked. */
  readonly ascending = computed(() => (this.verso() === 'asc') !== (this.sort() === 'nome'));
  readonly cupsOn = computed(() => this.coppe() !== '0');
  readonly auctionDate = computed(() => this.auction.auctionDate(this.data()));
  readonly dateOptions = computed(() => this.auction.config()?.auctionDateOptions ?? []);

  readonly teamNames = computed(
    () =>
      new Map(
        (this.auction.context()?.input.serieA.teams ?? []).map((team) => [team.code, team.name]),
      ),
  );

  readonly projections = computed(() => this.auction.project(this.auctionDate(), this.cupsOn()));

  /** Rank by value within each role, over every player. */
  readonly roleRank = computed(() => {
    const ranks = new Map<string, number>();
    for (const role of FIELD_ROLES) {
      this.projections()
        .filter((p) => p.role === role)
        .forEach((p, index) => ranks.set(p.player.id, index + 1));
    }
    return ranks;
  });

  readonly remainingRounds = computed(() => this.projections()[0]?.fixtures.length ?? 0);
  readonly firstRound = computed(() => this.projections()[0]?.fixtures[0]?.fantaRound ?? null);

  readonly rows = computed(() => {
    const role = this.role();
    const owner = this.owner();
    const owners = this.auction.owners();
    const myId = this.league.info()?.myTeamId;
    const query = normalizeSearch(this.q() ?? '');
    const rows = this.projections().filter((p) => {
      if (role && p.role !== role) return false;
      const ownerId = owners.get(p.player.id);
      if (owner === 'liberi' && ownerId) return false;
      if (owner === 'noi' && ownerId !== myId) return false;
      if (owner === 'altri' && (!ownerId || ownerId === myId)) return false;
      if (query && !normalizeSearch(`${p.player.name} ${p.player.team}`).includes(query)) {
        return false;
      }
      return true;
    });
    const sort = this.sort();
    const ascending = this.ascending();
    const compare =
      sort === 'nome'
        ? (a: PlayerProjection, b: PlayerProjection) => a.player.name.localeCompare(b.player.name)
        : (a: PlayerProjection, b: PlayerProjection) => SORT_KEYS[sort](a) - SORT_KEYS[sort](b);
    return [...rows].sort((a, b) => (ascending ? compare(a, b) : compare(b, a)));
  });

  /** Our field players, by role and value. */
  readonly myPlayers = computed(() => {
    const myId = this.league.info()?.myTeamId;
    const owners = this.auction.owners();
    return this.projections()
      .filter((p) => owners.get(p.player.id) === myId)
      .sort(
        (a, b) => FIELD_ROLES.indexOf(a.role) - FIELD_ROLES.indexOf(b.role) || b.value - a.value,
      );
  });

  readonly other = computed(() => {
    const id = this.vs();
    return id ? (this.projections().find((p) => p.player.id === id) ?? null) : null;
  });

  /** Ours to compare: the one chosen, or our weakest in the other player's role. */
  readonly mine = computed(() => {
    const mine = this.myPlayers();
    const chosen = mine.find((p) => p.player.id === this.mio());
    if (chosen) return chosen;
    const role = this.other()?.role;
    const sameRole = mine.filter((p) => p.role === role && p.injury === null);
    return sameRole.at(-1) ?? mine.filter((p) => p.role === role).at(-1) ?? null;
  });

  readonly compareResults = computed(() => {
    const query = normalizeSearch(this.compareQuery());
    if (query.length < 2) return [];
    return this.projections()
      .filter((p) => normalizeSearch(`${p.player.name} ${p.player.team}`).includes(query))
      .slice(0, 8);
  });

  readonly verdict = computed(() => {
    const mine = this.mine();
    const other = this.other();
    if (!mine || !other || mine.player.id === other.player.id) return null;
    const diff = other.value - mine.value;
    const ownerId = this.auction.owners().get(other.player.id);
    const myId = this.league.info()?.myTeamId;
    return { diff, ours: ownerId === myId, ownerId };
  });

  readonly visibleRows = computed(() => this.rows().slice(0, this.limit()));
  readonly limit = signal(80);

  readonly payload = computed<ExportPayload | null>(() => {
    const rows = this.rows();
    if (!rows.length) return null;
    const owners = this.auction.owners();
    const title = `Modello punti attesi · asta del ${this.longDate(this.auctionDate())}`;
    return {
      filename: `modello-punti-attesi-${this.auctionDate()}`,
      title,
      headers: [
        'Ruolo',
        'Calciatore',
        'Squadra',
        'Proprietario',
        'Pv',
        'Partite squadra',
        'FM',
        'MV',
        'Prob. voto',
        'FV atteso',
        'Voto',
        'Gol',
        'Assist',
        'Rigori',
        'Cartellini',
        'Modificatore',
        'Voti attesi',
        'Squalifiche attese',
        'Punti attesi',
        'Valore',
        'Note',
      ],
      rows: rows.map((p) => [
        p.role,
        p.player.name,
        p.player.team,
        this.ownerName(owners.get(p.player.id)),
        p.stat?.pv ?? 0,
        p.teamGames,
        p.stat?.fm ?? null,
        p.stat?.mv ?? null,
        round(p.pAvg, 3),
        round(p.xfv, 2),
        round(p.parts.vote, 2),
        round(p.parts.goals, 2),
        round(p.parts.assists, 2),
        round(p.parts.penalties, 2),
        round(p.parts.cards, 2),
        round(p.parts.modifier, 2),
        round(p.expectedVotes, 1),
        round(p.expectedBans, 2),
        round(p.points, 1),
        round(p.value, 1),
        this.tags(p).join(', '),
      ]),
      text: [
        title,
        `${this.remainingRounds()} giornate dalla ${this.firstRound()}ª · coppe ${this.cupsOn() ? 'sì' : 'no'}`,
        '',
        ...rows
          .slice(0, 60)
          .map(
            (p, i) =>
              `${i + 1}. ${p.role} ${p.player.name} (${p.player.team}) · ${this.ownerName(owners.get(p.player.id))} · FV ${this.num(p.xfv)} · voto ${this.pct(p.pAvg)} · valore ${this.num(p.value, 1)}`,
          ),
      ].join('\n'),
    };
  });

  ownerName(id: string | undefined): string {
    if (!id) return 'Libero';
    return this.league.team(id)?.name ?? id;
  }

  ownerTeam(id: string) {
    const ownerId = this.auction.owners().get(id);
    return ownerId ? this.league.team(ownerId) : null;
  }

  tags(p: PlayerProjection): string[] {
    const tags: string[] = [];
    if (p.injury)
      tags.push(
        p.injury.until ? `Infortunato fino al ${this.shortDate(p.injury.until)}` : 'Fuori stagione',
      );
    if (p.penaltyRank !== null) tags.push(`Rigorista ${p.penaltyRank + 1}°`);
    if (p.setPieceRank !== null) tags.push(`Piazzati ${p.setPieceRank + 1}°`);
    const yellows = p.stat?.amm ?? 0;
    if (yellows % MODEL.yellowsPerBan === 4) tags.push('Diffidato');
    if (!p.stat) tags.push('Senza statistiche');
    else if (p.stat.pv < 5) tags.push('Poche presenze');
    return tags;
  }

  num(value: number, digits = 2): string {
    return ITALIAN.format(round(value, digits));
  }

  abs(value: number): number {
    return Math.abs(value);
  }

  pct(value: number): string {
    return `${Math.round(value * 100)}%`;
  }

  signed(value: number): string {
    const text = this.num(value);
    return value > 0.005 ? `+${text}` : text;
  }

  shortDate(iso: string): string {
    return DATE.format(new Date(`${iso}T12:00:00`));
  }

  longDate(iso: string): string {
    return iso ? LONG_DATE.format(new Date(`${iso}T12:00:00`)) : '';
  }

  /** Sorts by a column; the same column again flips the direction. */
  sortBy(key: SortKey): void {
    if (this.sort() === key) {
      this.setParams({ verso: this.verso() === 'asc' ? null : 'asc' });
    } else {
      this.setParams({ ordine: key === 'valore' ? null : key, verso: null });
    }
  }

  ariaSort(key: SortKey): 'ascending' | 'descending' | null {
    if (this.sort() !== key) return null;
    return this.ascending() ? 'ascending' : 'descending';
  }

  compareWith(id: string): void {
    this.compareQuery.set('');
    this.setParams({ vs: id });
    globalThis.scrollTo?.({ top: 0, behavior: 'smooth' });
  }

  closeCompare(): void {
    this.setParams({ vs: null, mio: null });
  }

  formatCompare(value: number, format: 'pct' | 'num' | 'one'): string {
    if (format === 'pct') return this.pct(value);
    return this.num(value, format === 'one' ? 1 : 2);
  }

  toggle(id: string): void {
    this.expanded.update((current) => (current === id ? null : id));
  }

  showMore(): void {
    this.limit.update((n) => n + 80);
  }

  setParam(name: string, value: string | null): void {
    this.setParams({ [name]: value });
  }

  setParams(params: Record<string, string | null>): void {
    this.limit.set(80);
    const queryParams = Object.fromEntries(
      Object.entries(params).map(([key, value]) => [key, value || null]),
    );
    void this.router.navigate([], {
      queryParams,
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }
}

function round(value: number, digits: number): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}
