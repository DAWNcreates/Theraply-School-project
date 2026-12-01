import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Api } from '../../core/api';
import { date, humanise, patientLabel } from '../../core/format';
import type { CheckIn } from '../../core/models';
import { SCOPES, SCOPE_FOR_THERAPIST } from '../../core/vocab';
import { Avatar } from '../../ui/avatar';
import { Icon } from '../../ui/icon';
import { Reveal, Tilt } from '../../ui/motion';
import { Empty, Skeleton } from '../../ui/surfaces';
import { ATTENTION_WORDS, PatientSummary } from './workspace';

const SCOPE_ICON: Record<string, string> = { INTAKE: 'ClipboardList', MOOD: 'HeartPulse', GOALS: 'Target', WORKSHEETS: 'FileText', SESSION_SUMMARIES: 'ScrollText' };

/**
 * La patientèle.
 *
 * <p>Une carte par patient en suivi actif. Ce que la carte montre est exactement ce que le patient a
 * choisi de partager : les cinq accès sont affichés, allumés ou éteints, pour qu'on comprenne d'un
 * coup d'œil pourquoi une partie du dossier est absente. Maquette : le patient est nommé, sa
 * tendance d'humeur tient en une mini-courbe (seulement si le bilan est partagé), et les signaux
 * d'attention remontent en tête.
 */
@Component({
  selector: 'app-therapist-patients',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, Avatar, Icon, Reveal, Tilt, Empty, Skeleton],
  template: `
    <div class="page">
      <header class="page-head" appReveal>
        <div>
          <span class="eyebrow-row">Suivi</span>
          <h1>Patients</h1>
          <p>Les personnes que vous suivez, et ce que chacune choisit de partager avec vous.</p>
        </div>
      </header>

      <div class="toolbar" appReveal="1">
        <label class="search"><app-icon name="Search" [size]="17" /><input type="search" [ngModel]="query()" (ngModelChange)="query.set($event)" placeholder="Chercher un patient" aria-label="Chercher un patient" /></label>
        <div class="seg" role="tablist">
          <button type="button" role="tab" [attr.aria-selected]="filter() === 'all'" [class.on]="filter() === 'all'" (click)="filter.set('all')">Tous <span>{{ patients().length }}</span></button>
          <button type="button" role="tab" [attr.aria-selected]="filter() === 'attention'" [class.on]="filter() === 'attention'" (click)="filter.set('attention')">À surveiller <span class="warn">{{ flagged() }}</span></button>
        </div>
      </div>

      @if (loading()) {
        <div class="cards"><app-skeleton [height]="230" /><app-skeleton [height]="230" /><app-skeleton [height]="230" /></div>
      } @else if (!visible().length) {
        <app-empty icon="Users" title="Aucun patient ne correspond" hint="Essayez un autre prénom, ou affichez tous les patients." />
      } @else {
        <div class="cards" data-note="patients.cards">
          @for (p of visible(); track p.patientId; let i = $index) {
            <a class="card" [routerLink]="['/therapist/patients', p.patientId]" appTilt="5" [appReveal]="i" [class.flagged]="(p.attention ?? []).length > 0">
              <div class="c-head">
                <app-avatar [who]="p.patientId" [size]="56" />
                <div class="grow">
                  <p class="strong lead">{{ label(p.patientId) }}</p>
                  <p class="caption">Suivi depuis le {{ date(p.relationshipStartedAt) }}</p>
                </div>
                <app-icon name="ChevronRight" [size]="18" class="chev" />
              </div>

              <div class="spark" [attr.aria-label]="sparkLabel(p)">
                @if (has(p, 'MOOD')) {
                  @if (spark(p.patientId); as sp) {
                    <svg viewBox="0 0 200 48" preserveAspectRatio="none"><path [attr.d]="sp.area" class="area" [attr.data-trend]="sp.trend" /><path [attr.d]="sp.line" class="line" [attr.data-trend]="sp.trend" /></svg>
                    <span class="trend" [attr.data-trend]="sp.trend"><app-icon [name]="sp.trend === 'down' ? 'TrendingDown' : sp.trend === 'up' ? 'TrendingUp' : 'MoveRight'" [size]="14" /> {{ sp.last }}/10</span>
                  } @else {
                    <span class="caption none">Aucun bilan pour l’instant</span>
                  }
                } @else {
                  <span class="caption none"><app-icon name="EyeOff" [size]="13" /> Bilans non partagés</span>
                }
              </div>

              @if ((p.attention ?? []).length) {
                <div class="flags">
                  @for (f of p.attention ?? []; track f.reason) { <span class="flag" [attr.data-tone]="words(f.reason).tone"><app-icon [name]="words(f.reason).icon" [size]="12" /> {{ words(f.reason).label }}</span> }
                </div>
              }

              <div class="scopes" data-note="patients.scopes">
                @for (s of scopes; track s.value) {
                  <span class="sc" [class.on]="has(p, s.value)" [title]="scopeName[s.value] + (has(p, s.value) ? ' — partagé' : ' — non partagé')"><app-icon [name]="scopeIcon(s.value)" [size]="14" /></span>
                }
                <span class="caption">{{ (p.grantedScopes ?? []).length }}/5 accès</span>
              </div>
            </a>
          }
        </div>
      }
    </div>
  `,
  styles: `
    .toolbar { display: flex; gap: var(--s-3); flex-wrap: wrap; align-items: center; margin-bottom: var(--s-5); }
    .search { flex: 1; min-width: 240px; display: flex; align-items: center; gap: 10px; padding: 0 16px; height: 46px; border-radius: 14px; background: var(--surface); border: 1.5px solid var(--line); color: var(--ink-tertiary); }
    .search:focus-within { border-color: var(--accent); box-shadow: 0 0 0 5px color-mix(in srgb, var(--accent) 14%, transparent); }
    .search input { flex: 1; border: 0; background: none; height: 100%; color: var(--ink); }
    .search input:focus { outline: none; }
    .seg { display: inline-flex; gap: 4px; padding: 4px; border-radius: 14px; background: var(--surface-sunken); }
    .seg button { display: inline-flex; gap: 8px; align-items: center; border: 0; background: none; padding: 8px 14px; border-radius: 10px; font-weight: 600; color: var(--ink-secondary); cursor: pointer; }
    .seg button span { font-size: 12px; padding: 1px 7px; border-radius: 999px; background: var(--line); }
    .seg button span.warn { background: var(--caution-tint); color: var(--caution); }
    .seg button.on { background: var(--surface); color: var(--accent-ink); box-shadow: var(--shadow-sm); }
    .cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(320px, 1fr)); gap: var(--s-5); }
    .card { display: grid; gap: var(--s-4); padding: var(--s-5); border-radius: 24px; background: var(--surface); border: 1px solid var(--line); box-shadow: var(--shadow-sm); color: var(--ink); text-decoration: none !important; transition: box-shadow var(--base), border-color var(--base); }
    .card:hover { box-shadow: var(--shadow-lg); border-color: var(--accent-line); }
    .card.flagged { border-color: #ffd9a8; }
    .c-head { display: flex; gap: var(--s-3); align-items: center; }
    .chev { color: var(--ink-tertiary); transition: transform .3s var(--ease-spring); }
    .card:hover .chev { transform: translateX(4px); color: var(--accent); }
    .spark { position: relative; height: 56px; border-radius: 14px; background: var(--bg-sunken); display: grid; place-items: center; overflow: hidden; }
    .spark svg { position: absolute; inset: 4px 0 0; width: 100%; height: calc(100% - 4px); }
    .line { fill: none; stroke: var(--accent); stroke-width: 2.5; vector-effect: non-scaling-stroke; stroke-dasharray: 600; stroke-dashoffset: 600; animation: draw 1.4s var(--ease-out) .2s forwards; }
    .area { fill: color-mix(in srgb, var(--accent) 14%, transparent); }
    .line[data-trend='down'] { stroke: #e0942a; }
    .area[data-trend='down'] { fill: rgba(224, 148, 42, .14); }
    .line[data-trend='up'] { stroke: var(--positive); }
    .area[data-trend='up'] { fill: color-mix(in srgb, var(--positive) 14%, transparent); }
    @keyframes draw { to { stroke-dashoffset: 0; } }
    .trend { position: absolute; right: 8px; top: 6px; display: inline-flex; align-items: center; gap: 4px; font-size: 12px; font-weight: 700; padding: 2px 8px; border-radius: 999px; background: var(--surface); }
    .trend[data-trend='down'] { color: var(--caution); }
    .trend[data-trend='up'] { color: var(--positive); }
    .none { display: inline-flex; align-items: center; gap: 4px; }
    .flags { display: flex; flex-wrap: wrap; gap: 6px; }
    .flag { display: inline-flex; align-items: center; gap: 4px; font-size: 12px; font-weight: 700; padding: 3px 9px; border-radius: 999px; }
    .flag[data-tone='critical'] { background: var(--critical-tint); color: var(--critical-ink); }
    .flag[data-tone='caution'] { background: var(--caution-tint); color: var(--caution); }
    .flag[data-tone='neutral'] { background: var(--surface-sunken); color: var(--ink-secondary); }
    .scopes { display: flex; align-items: center; gap: 6px; padding-top: var(--s-3); border-top: 1px solid var(--line); }
    .sc { width: 28px; height: 28px; border-radius: 9px; display: grid; place-items: center; background: var(--surface-sunken); color: var(--line-strong); }
    .sc.on { background: var(--accent-tint); color: var(--accent-ink); }
    .scopes .caption { margin-left: auto; }
  `,
})
export class TherapistPatients {
  private readonly api = inject(Api);

  protected readonly date = date;
  protected readonly label = patientLabel;
  protected readonly scopes = SCOPES;
  protected readonly scopeName = SCOPE_FOR_THERAPIST;

  protected readonly patients = signal<PatientSummary[]>([]);
  protected readonly moods = signal<Record<string, number[]>>({});
  protected readonly loading = signal(true);
  protected readonly filter = signal<'all' | 'attention'>('all');
  protected readonly query = signal('');

  protected readonly flagged = computed(() => this.patients().filter((p) => (p.attention ?? []).length > 0).length);

  protected readonly visible = computed(() => {
    const q = fold(this.query());
    return this.patients()
      .filter((p) => this.filter() === 'all' || (p.attention ?? []).length > 0)
      .filter((p) => !q || fold(patientLabel(p.patientId)).includes(q))
      .sort((a, b) => (b.attention?.length ?? 0) - (a.attention?.length ?? 0));
  });

  constructor() {
    this.api.get<PatientSummary[]>('/workspace/patients').subscribe({
      next: (list) => {
        this.patients.set(list);
        this.loading.set(false);
        // Mood is read only where the patient shares it — the scope decides, not the screen.
        for (const p of list.filter((x) => this.has(x, 'MOOD'))) {
          this.api.get<CheckIn[]>(`/patients/${p.patientId}/checkins`).subscribe({
            next: (c) => this.moods.update((m) => ({ ...m, [p.patientId]: [...c].sort((a, b) => a.occurredAt.localeCompare(b.occurredAt)).slice(-14).map((x) => x.mood ?? 5) })),
            error: () => {},
          });
        }
      },
      error: () => this.loading.set(false),
    });
  }

  protected has(p: PatientSummary, scope: string): boolean {
    return (p.grantedScopes ?? []).includes(scope);
  }

  protected scopeIcon(scope: string): string {
    return SCOPE_ICON[scope] ?? 'Eye';
  }

  protected words(reason: string) {
    return ATTENTION_WORDS[reason] ?? { label: humanise(reason), icon: 'Flag', tone: 'neutral' as const };
  }

  protected spark(patientId: string): { line: string; area: string; trend: 'up' | 'down' | 'flat'; last: number } | null {
    const v = this.moods()[patientId];
    if (!v || v.length < 2) return null;
    const x = (i: number) => (i / (v.length - 1)) * 200, y = (m: number) => 44 - (m / 10) * 40;
    const line = v.map((m, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(m).toFixed(1)}`).join('');
    const half = Math.floor(v.length / 2), avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
    const d = avg(v.slice(half)) - avg(v.slice(0, half));
    return { line, area: `${line}L200,48L0,48Z`, trend: d > 0.5 ? 'up' : d < -0.5 ? 'down' : 'flat', last: v[v.length - 1] };
  }

  protected sparkLabel(p: PatientSummary): string {
    const sp = this.spark(p.patientId);
    if (!this.has(p, 'MOOD')) return 'Bilans non partagés';
    return sp ? `Humeur sur les derniers bilans : ${sp.trend === 'down' ? 'en baisse' : sp.trend === 'up' ? 'en hausse' : 'stable'}, dernier ${sp.last} sur 10` : 'Aucun bilan';
  }
}

function fold(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}
