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
  projectAll,
} from '../../models/expected-points';
import { AuctionDataService } from '../../services/auction-data.service';

type OwnerFilter = 'tutti' | 'liberi' | 'noi' | 'altri';
type SortKey = 'valore' | 'punti' | 'fv' | 'voto';

const OWNER_FILTERS: readonly { value: OwnerFilter; label: string }[] = [
  { value: 'tutti', label: 'Tutti' },
  { value: 'liberi', label: 'Liberi' },
  { value: 'noi', label: 'Nostri' },
  { value: 'altri', label: 'Altre squadre' },
];

const SORTS: readonly { value: SortKey; label: string }[] = [
  { value: 'valore', label: 'Valore sopra rimpiazzo' },
  { value: 'punti', label: 'Punti attesi' },
  { value: 'fv', label: 'Fantavoto atteso' },
  { value: 'voto', label: 'Probabilità di voto' },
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
  imports: [RouterLink, PageHeader, ExportMenu, TeamBadge],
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

  readonly auction = inject(AuctionDataService);
  readonly league = inject(LeagueService);
  private readonly router = inject(Router);

  readonly roles = FIELD_ROLES;
  readonly roleLabels = ROLE_LABELS;
  readonly roleBadges = ROLE_BADGES;
  readonly ownerFilters = OWNER_FILTERS;
  readonly sorts = SORTS;
  readonly model = MODEL;
  readonly replacement = DEFAULT_OPTIONS.replacement;

  readonly expanded = signal<string | null>(null);

  readonly role = computed<FieldRole | null>(() => {
    const value = this.ruolo()?.toUpperCase();
    return FIELD_ROLES.includes(value as FieldRole) ? (value as FieldRole) : null;
  });
  readonly owner = computed<OwnerFilter>(() => {
    const value = this.chi();
    return OWNER_FILTERS.some((f) => f.value === value) ? (value as OwnerFilter) : 'tutti';
  });
  readonly sort = computed<SortKey>(() => {
    const value = this.ordine();
    return SORTS.some((s) => s.value === value) ? (value as SortKey) : 'valore';
  });
  readonly cupsOn = computed(() => this.coppe() !== '0');
  readonly auctionDate = computed(() => {
    const config = this.auction.config();
    const value = this.data();
    if (value && config?.auctionDateOptions.includes(value)) return value;
    return config?.auctionDate ?? '';
  });
  readonly dateOptions = computed(() => this.auction.config()?.auctionDateOptions ?? []);

  readonly teamNames = computed(
    () =>
      new Map(
        (this.auction.context()?.input.serieA.teams ?? []).map((team) => [team.code, team.name]),
      ),
  );

  readonly projections = computed(() => {
    const context = this.auction.context();
    if (!context || !this.auctionDate()) return [];
    return projectAll(context, {
      ...DEFAULT_OPTIONS,
      auctionDate: this.auctionDate(),
      rounds: this.auction.rounds(),
      cups: this.cupsOn(),
    });
  });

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
    const sort = this.sort();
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
    const key: Record<SortKey, (p: PlayerProjection) => number> = {
      valore: (p) => p.value,
      punti: (p) => p.points,
      fv: (p) => p.xfv,
      voto: (p) => p.pAvg,
    };
    return [...rows].sort((a, b) => key[sort](b) - key[sort](a));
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

  toggle(id: string): void {
    this.expanded.update((current) => (current === id ? null : id));
  }

  showMore(): void {
    this.limit.update((n) => n + 80);
  }

  setParam(name: string, value: string | null): void {
    this.limit.set(80);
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
