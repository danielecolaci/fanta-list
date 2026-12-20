import { ChangeDetectionStrategy, Component, computed, effect, inject, input } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { Router, RouterLink } from '@angular/router';
import { ROLE_BADGES } from '../../../players/components/player-presentation';
import { ExportMenu } from '../../../../shared/export-menu/export-menu';
import { TeamBadge } from '../../../../shared/team-badge/team-badge';
import { FormStrip } from '../../components/form-strip';
import { LeagueStatus } from '../../components/league-status';
import { OutcomePill } from '../../components/outcome-pill';
import { fixturesExport, rosterExport } from '../../models/league-export';
import { formatScore, RosterPlayer, ROSTER_ROLES, rosterTotals } from '../../models/league.model';
import { LeagueService } from '../../services/league.service';

export type TeamTab = 'rosa' | 'calendario';
export type RosterSort = 'listino' | 'costo' | 'fvm' | 'nome';

const SORTERS: Record<RosterSort, ((a: RosterPlayer, b: RosterPlayer) => number) | null> = {
  listino: null,
  costo: (a, b) => b.cost - a.cost || a.name.localeCompare(b.name, 'it'),
  fvm: (a, b) => b.fvm - a.fvm || a.name.localeCompare(b.name, 'it'),
  nome: (a, b) => a.name.localeCompare(b.name, 'it'),
};

@Component({
  selector: 'app-team-page',
  imports: [RouterLink, TeamBadge, FormStrip, LeagueStatus, OutcomePill, ExportMenu],
  templateUrl: './team-page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TeamPage {
  /** Route parameter. */
  readonly id = input.required<string>();
  /** Query parameters. */
  readonly tab = input<string>();
  readonly ordine = input<string>();

  readonly league = inject(LeagueService);
  private readonly router = inject(Router);
  readonly fmt = formatScore;
  readonly roles = ROSTER_ROLES;
  readonly roleBadges = ROLE_BADGES;
  readonly tabs: ReadonlyArray<{ value: TeamTab; label: string }> = [
    { value: 'rosa', label: 'Rosa' },
    { value: 'calendario', label: 'Calendario e risultati' },
  ];
  readonly sorts: ReadonlyArray<{ value: RosterSort; label: string }> = [
    { value: 'listino', label: 'Listino' },
    { value: 'costo', label: 'Costo' },
    { value: 'fvm', label: 'FVMp' },
    { value: 'nome', label: 'Nome' },
  ];

  readonly team = computed(() => this.league.team(this.id()));
  readonly activeTab = computed<TeamTab>(() =>
    this.tab() === 'calendario' ? 'calendario' : 'rosa',
  );
  readonly sort = computed<RosterSort>(() => {
    const value = this.ordine();
    return value && value in SORTERS ? (value as RosterSort) : 'listino';
  });
  readonly standing = computed(() => this.league.standingOf(this.id()));
  readonly mine = computed(() => this.league.isMine(this.id()));
  readonly totals = computed(() => rosterTotals(this.team()?.roster ?? []));

  readonly groups = computed(() => {
    const roster = this.team()?.roster ?? [];
    const sorter = SORTERS[this.sort()];
    return ROSTER_ROLES.map((role) => {
      const players = roster.filter((player) => player.role === role.value);
      return {
        role,
        players: sorter ? [...players].sort(sorter) : players,
        totals: rosterTotals(players),
      };
    }).filter((group) => group.players.length > 0);
  });

  readonly topBuys = computed(() =>
    [...(this.team()?.roster ?? [])].sort((a, b) => b.cost - a.cost).slice(0, 3),
  );

  readonly fixtures = computed(() => this.league.fixturesOf(this.id()));
  readonly played = computed(() => this.fixtures().filter((fixture) => fixture.outcome !== null));
  readonly toPlay = computed(() => this.fixtures().filter((fixture) => fixture.outcome === null));

  /** Previous and next team in the standings, for quick browsing. */
  readonly neighbours = computed(() => {
    const teams = this.league.standings().map((row) => row.team);
    const index = teams.findIndex((team) => team.id === this.id());
    if (index < 0 || teams.length < 2) return null;
    return {
      previous: teams[(index - 1 + teams.length) % teams.length],
      next: teams[(index + 1) % teams.length],
    };
  });

  readonly rosterPayload = computed(() => {
    const team = this.team();
    const info = this.league.info();
    return team && info ? rosterExport(team, info) : null;
  });

  readonly fixturesPayload = computed(() => {
    const team = this.team();
    const info = this.league.info();
    return team && info ? fixturesExport(team, this.fixtures(), info) : null;
  });

  constructor() {
    const title = inject(Title);
    effect(() => {
      const team = this.team();
      if (team)
        title.setTitle(
          `${team.name} · ${this.activeTab() === 'rosa' ? 'Rosa' : 'Calendario'} · FantaList`,
        );
    });
  }

  selectTab(tab: TeamTab): void {
    void this.router.navigate([], {
      queryParams: { tab: tab === 'rosa' ? null : tab },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  onTabKeydown(event: KeyboardEvent): void {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const index = this.tabs.findIndex((tab) => tab.value === this.activeTab());
    const next =
      this.tabs[
        (index + (event.key === 'ArrowRight' ? 1 : -1) + this.tabs.length) % this.tabs.length
      ];
    this.selectTab(next.value);
    queueMicrotask(() => document.getElementById(`tab-${next.value}`)?.focus());
  }

  setSort(value: string): void {
    void this.router.navigate([], {
      queryParams: { ordine: value === 'listino' ? null : value },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  switchTeam(id: string): void {
    void this.router.navigate(['/squadre', id], { queryParamsHandling: 'preserve' });
  }
}
