import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api, describe } from '../../core/api';
import { Auth } from '../../core/auth';
import { date, humanise } from '../../core/format';
import type { AiSettings, CheckIn, Dashboard, Insight } from '../../core/models';
import { Toasts } from '../../core/toast';
import { Button } from '../../ui/button';
import { Icon } from '../../ui/icon';
import { ChartPoint, LineChart } from '../../ui/line-chart';
import { Reveal } from '../../ui/motion';
import { Card, CardHead, Empty, Skeleton } from '../../ui/surfaces';

type Metric = 'mood' | 'anxiety' | 'sleepHours' | 'energy';

const METRICS: { key: Metric; label: string; unit: string; max: number; better: 'up' | 'down' }[] = [
  { key: 'mood', label: 'Humeur', unit: '/10', max: 10, better: 'up' },
  { key: 'anxiety', label: 'Anxiété', unit: '/10', max: 10, better: 'down' },
  { key: 'sleepHours', label: 'Sommeil', unit: ' h', max: 12, better: 'up' },
  { key: 'energy', label: 'Énergie', unit: '/10', max: 10, better: 'up' },
];

const EMOTION_COLOR: Record<string, string> = {
  WORRY: '#f08aa6', FATIGUE: '#b9a6e8', HOPE: '#6fcf9f', SADNESS: '#8aa4e8', NOSTALGIA: '#e8b86f', GRATITUDE: '#5ec2c9',
  PRIDE: '#f5b84a', JOY: '#ffc95a', CALM: '#7fd0b0', FEAR: '#e8857a', LONELINESS: '#9a9ac9', RELIEF: '#9fd67f',
};

/**
 * Tendances : ce qui revient dans les bilans et dans le journal.
 *
 * <p>Les chiffres sont des comptes, calculés en SQL sur des étiquettes d'un vocabulaire fermé — pas
 * un modèle qui résume la vie de quelqu'un. La page le dit, et définit « récurrent » exactement
 * comme le backend : vu au moins deux semaines différentes. Présenter un compte comme une
 * révélation, c'est ainsi qu'un outil de réflexion commence à ressembler à un diagnostic.
 */
@Component({
  selector: 'app-insights',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, Button, Icon, LineChart, Reveal, Card, CardHead, Empty, Skeleton],
  template: `
    <div class="page">
      <header class="page-head" appReveal>
        <div>
          <span class="eyebrow-row">Réfléchir</span>
          <h1>Tendances</h1>
          <p>Ce qui revient dans vos bilans et vos écrits — compté, jamais interprété.</p>
        </div>
      </header>

      <!-- ============================================================ check-in curve -->
      <app-card [raised]="true" appReveal="1" data-note="insights.curve">
        <div class="curve-head">
          <div>
            <h2>{{ metric().label }} sur 30 jours</h2>
            <p class="small muted">{{ summary() }}</p>
          </div>
          <div class="seg" role="radiogroup" aria-label="Mesure">
            @for (m of metrics; track m.key) {
              <button type="button" role="radio" [attr.aria-checked]="metric().key === m.key" [class.on]="metric().key === m.key" (click)="metricKey.set(m.key)">{{ m.label }}</button>
            }
          </div>
        </div>
        @if (points().length) {
          @for (k of [metricKey()]; track k) {
            <app-line-chart [points]="points()" [label]="metric().label + ' sur 30 jours'" [min]="0" [max]="metric().max" [unit]="metric().unit" emptyWord="Pas de bilan" />
          }
        } @else {
          <app-empty icon="Activity" title="Pas encore de bilan" hint="Après quelques jours de bilans, votre courbe apparaît ici." />
        }
      </app-card>

      @if (settings() && !settings()!.smartJournal) {
        <section class="off hero" appReveal="2">
          <div class="grow stack">
            <h2>Le journal intelligent est désactivé.</h2>
            <p class="muted">Activé, il étiquette chaque entrée avec des émotions et des thèmes tirés d’une liste fixe. Ce sont ces étiquettes que cette page compte — pour vous seul·e.</p>
            <div class="row"><app-button variant="primary" icon="Sparkles" [busy]="saving()" (click)="enable()">Activer</app-button></div>
          </div>
        </section>
      } @else if (loading()) {
        <app-skeleton [height]="280" />
      } @else {
        <div class="cols">
          <!-- ============================================================ emotion river -->
          <app-card appReveal="2" data-note="insights.river">
            <app-card-head title="Le fil des émotions" icon="Waves" subtitle="Nombre de fois où chaque émotion apparaît dans vos entrées, semaine par semaine." />
            <div class="river">
              <svg viewBox="0 0 800 240" preserveAspectRatio="none" role="img" [attr.aria-label]="riverLabel()">
                <defs>
                  <clipPath id="sweep"><rect class="sweep" x="0" y="0" width="800" height="240" /></clipPath>
                  @for (l of layers(); track l.emotion) {
                    <linearGradient [attr.id]="'g-' + l.emotion" x1="0" x2="0" y1="0" y2="1"><stop offset="0" [attr.stop-color]="l.color" stop-opacity=".95" /><stop offset="1" [attr.stop-color]="l.color" stop-opacity=".6" /></linearGradient>
                  }
                </defs>
                <g clip-path="url(#sweep)">
                  @for (l of layers(); track l.emotion) {
                    <path [attr.d]="l.d" [attr.fill]="'url(#g-' + l.emotion + ')'" class="layer" [class.dim]="focus() && focus() !== l.emotion" (mouseenter)="focus.set(l.emotion)" (mouseleave)="focus.set(null)" />
                  }
                </g>
              </svg>
              <div class="weeks">@for (w of weekLabels(); track w) { <span>{{ w }}</span> }</div>
            </div>
            <div class="legend">
              @for (l of layers(); track l.emotion) {
                <button type="button" [class.on]="focus() === l.emotion" (mouseenter)="focus.set(l.emotion)" (mouseleave)="focus.set(null)" (focus)="focus.set(l.emotion)" (blur)="focus.set(null)">
                  <i [style.background]="l.color"></i>{{ humanise(l.emotion) }} <span class="caption">{{ l.trend }}</span>
                </button>
              }
            </div>
          </app-card>

          <!-- ============================================================ recurring themes -->
          <app-card appReveal="3" data-note="insights.themes">
            <app-card-head title="Thèmes récurrents" icon="Repeat" subtitle="Vus au moins deux semaines différentes." />
            <div class="bubbles">
              @for (t of bubbles(); track t.theme; let i = $index) {
                <div class="bubble" [style.--s.px]="t.size" [style.--i]="i" [style.left.%]="t.x" [style.top.%]="t.y" [title]="t.occurrences + ' fois, sur ' + t.weeks + ' semaines'">
                  <b>{{ t.theme }}</b><span>{{ t.occurrences }}×</span>
                </div>
              } @empty {
                <app-empty icon="Repeat" title="Rien de récurrent pour l’instant" />
              }
            </div>
          </app-card>
        </div>

        <!-- ============================================================ per entry -->
        @if (insights().length) {
          <h2 class="sec" appReveal>Entrée par entrée</h2>
          <div class="entries">
            @for (i of insights().slice(0, 6); track i.entryId; let n = $index) {
              <article class="ins" [appReveal]="n">
                <p class="caption">{{ date(i.createdAt) }}</p>
                <div class="emos">
                  @for (e of i.emotions; track e.emotion) {
                    <span class="emo" [style.--c]="color(e.emotion)"><i [style.width.%]="e.intensity * 100"></i>{{ humanise(e.emotion) }}</span>
                  }
                </div>
                @for (p of i.reflectionPrompts.slice(0, 1); track p) {
                  <p class="prompt"><app-icon name="MessageCircleQuestion" [size]="15" /> {{ p }}</p>
                }
              </article>
            }
          </div>
        }

        <p class="disclaimer" appReveal><app-icon name="Info" [size]="14" /> {{ disclaimer() }} <a routerLink="/app/assistant">Poser une question à l’assistant</a></p>
      }
    </div>
  `,
  styles: `
    .curve-head { display: flex; justify-content: space-between; align-items: flex-start; gap: var(--s-4); flex-wrap: wrap; margin-bottom: var(--s-5); }
    .curve-head h2 { font-size: 20px; }
    .seg { display: inline-flex; gap: 4px; padding: 4px; border-radius: 14px; background: var(--surface-sunken); }
    .seg button { border: 0; background: none; padding: 8px 14px; border-radius: 10px; font-size: 13.5px; font-weight: 600; color: var(--ink-secondary); cursor: pointer; transition: all .25s var(--ease); }
    .seg button.on { background: var(--surface); color: var(--accent-ink); box-shadow: var(--shadow-sm); }
    .off { margin-top: var(--s-6); padding: var(--s-8); }
    .cols { display: grid; grid-template-columns: minmax(0, 1.6fr) minmax(0, 1fr); gap: var(--s-6); margin-top: var(--s-6); }
    .river svg { display: block; width: 100%; height: 240px; }
    .sweep { transform-origin: left; animation: sweep 1.6s var(--ease-out) both; }
    @keyframes sweep { from { transform: scaleX(0); } }
    .layer { transition: opacity .3s var(--ease); cursor: pointer; }
    .layer.dim { opacity: .18; }
    .weeks { display: flex; justify-content: space-between; margin-top: 6px; font-size: 11px; color: var(--ink-tertiary); }
    .legend { display: flex; flex-wrap: wrap; gap: 6px; margin-top: var(--s-4); }
    .legend button { display: inline-flex; align-items: center; gap: 6px; padding: 6px 12px; border-radius: 999px; border: 1px solid var(--line); background: var(--surface); cursor: pointer; font-size: 13px; font-weight: 600; color: var(--ink); transition: all var(--fast); }
    .legend button.on { border-color: var(--ink-tertiary); box-shadow: var(--shadow-sm); }
    .legend i { width: 10px; height: 10px; border-radius: 50%; }
    .bubbles { position: relative; height: 320px; }
    .bubble { position: absolute; width: var(--s); height: var(--s); margin: calc(var(--s) / -2) 0 0 calc(var(--s) / -2); border-radius: 50%; display: grid; place-content: center; text-align: center; padding: 8px;
      background: radial-gradient(circle at 30% 30%, #fff, var(--accent-tint) 60%, var(--accent-line)); border: 1px solid var(--accent-line); box-shadow: var(--shadow-md);
      animation: bub-in .8s var(--ease-spring) calc(var(--i) * 140ms) both, bob 5s ease-in-out calc(var(--i) * -1.3s) infinite; }
    :host-context([data-theme='dark']) .bubble { background: radial-gradient(circle at 30% 30%, #3a3160, var(--accent-tint) 60%, var(--accent-line)); }
    .bubble b { font-size: 14px; line-height: 1.2; color: var(--accent-ink); }
    .bubble span { font-size: 12px; color: var(--ink-tertiary); font-weight: 650; }
    @keyframes bub-in { from { transform: scale(0); opacity: 0; } }
    @keyframes bob { 50% { translate: 0 -8px; } }
    .sec { font-size: 20px; margin: var(--s-8) 0 var(--s-4); }
    .entries { display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: var(--s-4); }
    .ins { display: grid; gap: 10px; padding: var(--s-5); border-radius: 20px; background: var(--surface); border: 1px solid var(--line); box-shadow: var(--shadow-sm); }
    .emos { display: grid; gap: 6px; }
    .emo { position: relative; overflow: hidden; display: block; padding: 6px 12px; border-radius: 10px; font-size: 13px; font-weight: 650; background: var(--bg-sunken); isolation: isolate; }
    .emo i { position: absolute; inset: 0 auto 0 0; background: var(--c); opacity: .35; z-index: -1; border-radius: 10px; transform-origin: left; animation: fill 1s var(--ease-out) both; }
    @keyframes fill { from { transform: scaleX(0); } }
    .prompt { display: flex; gap: 8px; align-items: flex-start; font-size: 13.5px; color: var(--ink-secondary); font-style: italic; }
    .disclaimer { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; margin-top: var(--s-8); font-size: 12.5px; color: var(--ink-tertiary); }
    @media (max-width: 1000px) { .cols { grid-template-columns: 1fr; } }
  `,
})
export class Insights {
  private readonly api = inject(Api);
  private readonly auth = inject(Auth);
  private readonly toasts = inject(Toasts);

  protected readonly date = date;
  protected readonly humanise = humanise;
  protected readonly metrics = METRICS;

  protected readonly loading = signal(true);
  protected readonly saving = signal(false);
  protected readonly dashboard = signal<Dashboard | null>(null);
  protected readonly insights = signal<Insight[]>([]);
  protected readonly settings = signal<AiSettings | null>(null);
  protected readonly checkIns = signal<CheckIn[]>([]);
  protected readonly metricKey = signal<Metric>('mood');
  protected readonly focus = signal<string | null>(null);

  protected readonly metric = computed(() => METRICS.find((m) => m.key === this.metricKey())!);

  /**
   * The check-ins of the last 30 days, in order. Days without a check-in are left out rather than
   * drawn as zero: the line joins the measurements that exist, and each point names its day.
   */
  protected readonly points = computed<ChartPoint[]>(() => {
    const key = this.metricKey();
    const since = Date.now() - 30 * 86_400_000;
    return [...this.checkIns()]
      .filter((c) => typeof c[key] === 'number' && new Date(c.occurredAt).getTime() > since)
      .sort((a, b) => a.occurredAt.localeCompare(b.occurredAt))
      .map((c) => ({ label: new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' }).format(new Date(c.occurredAt)), value: c[key] as number }));
  });

  protected readonly summary = computed(() => {
    const vals = this.points().map((p) => p.value).filter((v): v is number => v !== null);
    if (vals.length < 4) return 'Encore quelques bilans pour voir une tendance.';
    const half = Math.floor(vals.length / 2);
    const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
    const delta = avg(vals.slice(half)) - avg(vals.slice(0, half));
    const m = this.metric();
    const f = (n: number) => Math.abs(n).toLocaleString('fr-FR', { maximumFractionDigits: 1 });
    if (Math.abs(delta) < 0.4) return `Plutôt stable sur le mois (${vals.length} bilans).`;
    const better = (delta > 0) === (m.better === 'up');
    return `${delta > 0 ? 'En hausse' : 'En baisse'} de ${f(delta)}${m.unit === ' h' ? ' h' : ' point'} entre la première et la seconde quinzaine — ${better ? 'dans le bon sens' : 'à garder en tête pour la séance'}.`;
  });

  protected readonly weeks = computed(() => this.dashboard()?.weeks ?? []);
  protected readonly weekLabels = computed(() => this.weeks().map((w) => new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' }).format(new Date(w.weekStart))));

  /** Stacked, smoothed layers: a streamgraph of how often each feeling appears, week by week. */
  protected readonly layers = computed(() => {
    const weeks = this.weeks();
    if (!weeks.length) return [];
    const names = [...new Set(weeks.flatMap((w) => w.emotions.map((e) => e.emotion)))];
    const values = names.map((n) => weeks.map((w) => w.emotions.find((e) => e.emotion === n)?.occurrences ?? 0));
    const totals = weeks.map((_, i) => values.reduce((s, v) => s + v[i], 0));
    const peak = Math.max(...totals, 1);
    const W = 800, H = 240, pad = 14;
    const x = (i: number) => (weeks.length === 1 ? W / 2 : (i / (weeks.length - 1)) * W);
    const scale = (H - pad * 2) / peak;
    const base = weeks.map((_, i) => H / 2 - (totals[i] * scale) / 2);
    const out: { emotion: string; color: string; d: string; trend: string }[] = [];
    const running = [...base];
    names.forEach((name, li) => {
      const top = running.map((y) => y);
      const bottom = running.map((y, i) => y + values[li][i] * scale);
      const topPts = top.map((y, i) => ({ x: x(i), y }));
      const bottomPts = bottom.map((y, i) => ({ x: x(i), y })).reverse();
      const d = `${curve(topPts)}L${curve(bottomPts).slice(1)}Z`;
      const first = values[li][0], last = values[li][weeks.length - 1];
      out.push({ emotion: name, color: EMOTION_COLOR[name] ?? '#BBA5E6', d, trend: last > first ? '↗' : last < first ? '↘' : '→' });
      for (let i = 0; i < running.length; i++) running[i] = bottom[i];
    });
    return out;
  });

  protected readonly riverLabel = computed(() => 'Émotions par semaine : ' + this.layers().map((l) => `${humanise(l.emotion)} ${l.trend === '↗' ? 'en hausse' : l.trend === '↘' ? 'en baisse' : 'stable'}`).join(', '));

  protected readonly bubbles = computed(() => {
    const list = this.dashboard()?.recurringThemes ?? [];
    const max = Math.max(...list.map((t) => t.occurrences), 1);
    const spots = [{ x: 30, y: 30 }, { x: 72, y: 26 }, { x: 52, y: 70 }, { x: 18, y: 76 }, { x: 86, y: 74 }];
    return list.slice(0, 5).map((t, i) => ({ ...t, size: 74 + (t.occurrences / max) * 52, ...spots[i] }));
  });

  protected readonly disclaimer = computed(() => this.dashboard()?.disclaimer || 'Pour réfléchir à vos propres écrits. Ce n’est pas un diagnostic.');

  constructor() {
    this.api.get<AiSettings>('/ai/settings').subscribe({ next: (s) => this.settings.set(s), error: () => {} });
    this.api.get<Dashboard>('/ai/journal/dashboard', { weeks: 8 }).subscribe({
      next: (d) => {
        this.dashboard.set(d);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
    this.api.get<Insight[]>('/ai/journal/insights').subscribe({ next: (l) => this.insights.set(l), error: () => {} });
    const me = this.auth.me()?.id;
    if (me) this.api.get<CheckIn[]>(`/patients/${me}/checkins`).subscribe({ next: (l) => this.checkIns.set(l), error: () => {} });
  }

  protected color(emotion: string): string {
    return EMOTION_COLOR[emotion] ?? '#BBA5E6';
  }

  protected enable(): void {
    this.saving.set(true);
    this.api.put<AiSettings>('/ai/settings', { ...this.settings(), smartJournal: true }).subscribe({
      next: (s) => {
        this.settings.set(s);
        this.saving.set(false);
        this.toasts.success('Journal intelligent activé.');
      },
      error: (e) => {
        this.saving.set(false);
        this.toasts.error(describe(e));
      },
    });
  }
}

/** A smooth path through points (Catmull-Rom to Bézier). */
function curve(pts: { x: number; y: number }[]): string {
  if (!pts.length) return '';
  let d = `M${pts[0].x.toFixed(1)},${pts[0].y.toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] ?? p2;
    d += `C${(p1.x + (p2.x - p0.x) / 6).toFixed(1)},${(p1.y + (p2.y - p0.y) / 6).toFixed(1)} ${(p2.x - (p3.x - p1.x) / 6).toFixed(1)},${(p2.y - (p3.y - p1.y) / 6).toFixed(1)} ${p2.x.toFixed(1)},${p2.y.toFixed(1)}`;
  }
  return d;
}
