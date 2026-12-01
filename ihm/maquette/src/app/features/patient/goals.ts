import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, describe } from '../../core/api';
import { Auth } from '../../core/auth';
import { date, isoDayOffset, todayIso } from '../../core/format';
import { NAMES } from '../../core/mock/data';
import type { Goal } from '../../core/models';
import { Toasts } from '../../core/toast';
import { Avatar } from '../../ui/avatar';
import { Button } from '../../ui/button';
import { Dialog } from '../../ui/dialog';
import { Field } from '../../ui/field';
import { Icon } from '../../ui/icon';
import { CountUp, Reveal, Tilt } from '../../ui/motion';
import { Empty, Skeleton } from '../../ui/surfaces';
import { Celebrate, Ring } from '../../ui/visuals';

interface Activity {
  activityId: string;
  title: string;
  kind: 'HABIT' | 'TASK';
  recurrence?: 'DAILY' | 'WEEKLY' | 'MONTHLY';
  targetCount?: number;
  done?: number;
}

interface GoalReview {
  reviewId?: string;
  therapistId?: string;
  comment: string;
  createdAt: string;
}

const CATEGORIES = ['Sommeil', 'Anxiété', 'Énergie', 'Relations', 'Études', 'Deuil', 'Confiance'];
const RECURRENCE: Record<string, string> = { DAILY: 'chaque jour', WEEKLY: 'chaque semaine', MONTHLY: 'chaque mois' };

/**
 * Les objectifs, et les petits pas qui les composent.
 *
 * <p>Un objectif, c'est une phrase et quelques activités que l'on coche. Cocher est l'essentiel :
 * un progrès que l'on voit vaut mieux qu'un progrès dont il faut se souvenir, et il donne au patient
 * et au thérapeute quelque chose de concret à se dire. Maquette : chaque objectif a son anneau de
 * progression, chaque coche s'anime, et un objectif atteint est célébré — c'est la seule
 * célébration de l'application, elle est réservée aux vraies victoires.
 */
@Component({
  selector: 'app-goals',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, Avatar, Button, Dialog, Field, Icon, CountUp, Reveal, Tilt, Empty, Skeleton, Ring],
  template: `
    <div class="page">
      <header class="page-head" appReveal>
        <div>
          <span class="eyebrow-row">Bien-être</span>
          <h1>Objectifs</h1>
          <p>Une intention, puis des petits pas que l’on coche. Votre thérapeute les voit et peut les commenter.</p>
        </div>
        <app-button variant="primary" icon="Plus" (click)="compose()">Nouvel objectif</app-button>
      </header>

      @if (loading()) {
        <div class="grid grid-2"><app-skeleton [height]="260" /><app-skeleton [height]="260" /></div>
      } @else {
        <section class="summary hero" appReveal="1" data-note="goals.summary">
          <app-ring [value]="overall()" [max]="100" [size]="112" [stroke]="11" label="Progression globale" />
          <div class="grow">
            <p class="big"><span [appCountUp]="overall()"></span>&nbsp;%</p>
            <p class="muted">des petits pas prévus cette période sont faits.</p>
          </div>
          <div class="kpis">
            <div><b [appCountUp]="active().length"></b><span>en cours</span></div>
            @if (achieved().length) {
              <div><b [appCountUp]="achieved().length"></b><span>atteint{{ achieved().length > 1 ? 's' : '' }}</span></div>
            } @else {
              <div class="none"><b><app-icon name="Sprout" [size]="20" /></b><span>premier objectif atteint bientôt</span></div>
            }
            @if (doneToday()) {
              <div><b [appCountUp]="doneToday()"></b><span>coché{{ doneToday() > 1 ? 's' : '' }} aujourd’hui</span></div>
            } @else {
              <div class="none"><b><app-icon name="Sun" [size]="20" /></b><span>rien coché encore aujourd’hui</span></div>
            }
          </div>
        </section>

        @if (!active().length) {
          <app-empty icon="Target" title="Aucun objectif en cours" hint="Commencez petit : « dormir avant minuit trois soirs par semaine » vaut mieux que « mieux dormir ».">
            <app-button variant="primary" icon="Plus" (click)="compose()">Créer un objectif</app-button>
          </app-empty>
        }

        <div class="goals">
          @for (g of active(); track g.goalId; let i = $index) {
            <article class="goal" [appReveal]="i + 2" [attr.data-note]="i === 0 ? 'goals.card' : null">
              <header class="g-head">
                <app-ring [value]="progressOf(g.goalId)" [max]="100" [size]="72" [stroke]="8" [label]="'Progression : ' + progressOf(g.goalId) + ' %'" />
                <div class="grow">
                  <div class="row wrap tags">
                    @if (g.category) { <span class="chip-soft">{{ g.category }}</span> }
                    @if (g.targetDate) { <span class="due" [class.near]="daysLeft(g) <= 7"><app-icon name="Flag" [size]="12" /> {{ dueLabel(g) }}</span> }
                  </div>
                  <h2>{{ g.title }}</h2>
                </div>
              </header>

              <ul class="acts">
                @for (a of activitiesFor(g.goalId); track a.activityId) {
                  <li class="act" [class.ticked]="ticked().has(a.activityId)">
                    <button type="button" class="tick" (click)="logActivity(a, $event)" [disabled]="ticked().has(a.activityId)" [attr.aria-label]="'Noter « ' + a.title + ' » comme fait aujourd’hui'">
                      <svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
                    </button>
                    <div class="grow">
                      <p class="strong small">{{ a.title }}</p>
                      <p class="caption">{{ a.kind === 'TASK' ? 'Une fois' : RECURRENCE[a.recurrence ?? 'WEEKLY'] }}</p>
                    </div>
                    <div class="dots" [attr.aria-label]="(a.done ?? 0) + ' sur ' + (a.targetCount ?? 1)">
                      @for (d of range(a.targetCount ?? 1); track d) { <i [class.on]="d < (a.done ?? 0)" [style.--d]="d"></i> }
                    </div>
                  </li>
                } @empty {
                  <li class="caption pad">Pas encore de petit pas. Ajoutez-en un : c’est lui qui fera avancer l’objectif.</li>
                }
              </ul>

              @for (r of reviewsFor(g.goalId).slice(-1); track r.createdAt) {
                <figure class="review" data-note="goals.review">
                  <app-avatar [who]="r.therapistId" [size]="34" />
                  <blockquote><p>{{ r.comment }}</p><figcaption class="caption">{{ nameOf(r.therapistId) }} · {{ date(r.createdAt) }}</figcaption></blockquote>
                </figure>
              }

              <footer class="g-foot">
                <app-button size="sm" variant="quiet" icon="Plus" (click)="openActivities(g)">Un petit pas</app-button>
                <span class="grow"></span>
                <app-button size="sm" variant="quiet" icon="Pause" (click)="setStatus(g, 'PAUSED')">Mettre en pause</app-button>
                <app-button size="sm" variant="tinted" icon="Trophy" (click)="setStatus(g, 'ACHIEVED', $event)">Objectif atteint</app-button>
              </footer>
            </article>
          }
        </div>

        @if (achieved().length) {
          <section class="shelf" appReveal>
            <h2 class="sec">Réussites</h2>
            <div class="trophies">
              @for (g of achieved(); track g.goalId; let i = $index) {
                <div class="trophy" appTilt="10" [appReveal]="i">
                  <span class="medal"><app-icon name="Trophy" [size]="22" /></span>
                  <p class="strong">{{ g.title }}</p>
                  @if (g.category) { <span class="caption">{{ g.category }}</span> }
                </div>
              }
            </div>
          </section>
        }

        @if (paused().length) {
          <section class="shelf" appReveal>
            <h2 class="sec">En pause</h2>
            <ul class="paused">
              @for (g of paused(); track g.goalId) {
                <li><app-icon name="CirclePause" [size]="18" /><span class="grow">{{ g.title }}</span><app-button size="sm" variant="quiet" icon="Play" (click)="setStatus(g, 'ACTIVE')">Reprendre</app-button></li>
              }
            </ul>
          </section>
        }
      }
    </div>

    @if (editing()) {
      <app-dialog title="Un nouvel objectif" subtitle="Une phrase concrète, que vous pourrez reconnaître le jour où elle sera vraie." (dismissed)="editing.set(false)">
        <div class="stack" data-note="goals.create">
          <app-field label="Votre objectif" [error]="titleError()">
            <input name="title" [(ngModel)]="draftTitle" (input)="titleError.set('')" placeholder="Par exemple : me coucher avant minuit trois soirs par semaine" />
          </app-field>
          <div class="tip"><app-icon name="Lightbulb" [size]="16" /><span>Un bon objectif se constate : « parler en classe une fois cette semaine » plutôt que « être moins timide ».</span></div>
          <div class="stack-sm">
            <span class="strong small">Thème</span>
            <div class="cats">
              @for (c of categories; track c) { <button type="button" [class.on]="draftCategory === c" (click)="draftCategory = draftCategory === c ? '' : c">{{ c }}</button> }
            </div>
          </div>
          <div class="stack-sm">
            <span class="strong small">Échéance <span class="caption">— facultatif</span></span>
            <div class="cats">
              @for (q of quickDates; track q.days) { <button type="button" [class.on]="draftDate === offset(q.days)" (click)="draftDate = offset(q.days)">{{ q.label }}</button> }
              <input type="date" class="date" [(ngModel)]="draftDate" [min]="today" aria-label="Date précise" />
            </div>
          </div>
        </div>
        <div footer>
          <app-button variant="quiet" (click)="editing.set(false)">Annuler</app-button>
          <app-button variant="primary" icon="Check" [busy]="saving()" (click)="save()">Créer l’objectif</app-button>
        </div>
      </app-dialog>
    }

    @if (activityFor(); as g) {
      <app-dialog title="Un petit pas" [subtitle]="'Pour « ' + g.title + ' »'" (dismissed)="activityFor.set(null)">
        <div class="stack">
          <app-field label="Ce que vous ferez">
            <input name="act" [(ngModel)]="activityTitle" placeholder="Par exemple : couper l’écran à 23 h" />
          </app-field>
          <div class="seg" role="radiogroup" aria-label="Type">
            <button type="button" role="radio" [attr.aria-checked]="activityKind === 'HABIT'" [class.on]="activityKind === 'HABIT'" (click)="activityKind = 'HABIT'"><app-icon name="Repeat" [size]="15" /> Une habitude</button>
            <button type="button" role="radio" [attr.aria-checked]="activityKind === 'TASK'" [class.on]="activityKind === 'TASK'" (click)="activityKind = 'TASK'"><app-icon name="CircleCheck" [size]="15" /> Une seule fois</button>
          </div>
          @if (activityKind === 'HABIT') {
            <div class="cats">
              @for (r of recurrences; track r.key) { <button type="button" [class.on]="activityRecurrence === r.key" (click)="activityRecurrence = r.key">{{ r.label }}</button> }
            </div>
          }
        </div>
        <div footer>
          <app-button variant="quiet" (click)="activityFor.set(null)">Annuler</app-button>
          <app-button variant="primary" icon="Plus" [busy]="saving()" [disabled]="!activityTitle.trim()" (click)="addActivity()">Ajouter</app-button>
        </div>
      </app-dialog>
    }
  `,
  styles: `
    .summary { display: flex; align-items: center; gap: var(--s-6); padding: var(--s-6) var(--s-8); margin-bottom: var(--s-6); }
    .big { font-size: 44px; font-weight: 700; letter-spacing: -0.04em; line-height: 1; font-family: var(--font-display); }
    .kpis { display: flex; gap: var(--s-3); }
    .kpis div { display: grid; justify-items: center; min-width: 92px; padding: 12px; border-radius: 18px; background: var(--glass); border: 1px solid var(--accent-line); backdrop-filter: blur(8px); }
    .kpis b { font-size: 24px; line-height: 1.1; }
    .kpis span { font-size: 11.5px; color: var(--ink-tertiary); font-weight: 600; text-align: center; }
    .kpis .none { max-width: 124px; }
    .kpis .none b { display: grid; place-items: center; height: 26px; color: var(--accent); }
    .kpis .none span { line-height: 1.3; }

    .goals { display: grid; grid-template-columns: repeat(auto-fill, minmax(420px, 1fr)); gap: var(--s-5); }
    .goal { display: flex; flex-direction: column; gap: var(--s-4); padding: var(--s-6); border-radius: 24px; background: var(--surface); border: 1px solid var(--line); box-shadow: var(--shadow-sm); transition: box-shadow var(--base), border-color var(--base); }
    .goal:hover { box-shadow: var(--shadow-md); border-color: var(--accent-line); }
    .g-head { display: flex; gap: var(--s-4); align-items: center; }
    .g-head h2 { font-size: 19px; margin-top: 4px; }
    .tags { gap: 6px; }
    .due { display: inline-flex; align-items: center; gap: 4px; font-size: 12px; font-weight: 650; color: var(--ink-tertiary); }
    .due.near { color: var(--caution); }
    .acts { display: grid; gap: 6px; }
    .act { display: flex; align-items: center; gap: var(--s-3); padding: 10px 12px; border-radius: 16px; background: var(--bg-sunken); transition: background .4s var(--ease); }
    .act.ticked { background: var(--positive-tint); }
    .pad { padding: 8px 4px; }
    .tick { width: 34px; height: 34px; border-radius: 11px; border: 2px solid var(--line-strong); background: var(--surface); cursor: pointer; display: grid; place-items: center; flex: none; transition: border-color .2s, background .3s, transform .35s var(--ease-spring); }
    .tick:hover:not(:disabled) { border-color: var(--positive); transform: scale(1.08); }
    .tick svg { width: 20px; height: 20px; fill: none; stroke: #fff; stroke-width: 3; stroke-linecap: round; stroke-linejoin: round; stroke-dasharray: 24; stroke-dashoffset: 24; }
    .ticked .tick { background: var(--positive); border-color: var(--positive); animation: boing .5s var(--ease-spring); cursor: default; }
    .ticked .tick svg { animation: draw-tick .35s var(--ease-out) .1s forwards; }
    @keyframes draw-tick { to { stroke-dashoffset: 0; } }
    @keyframes boing { 40% { transform: scale(1.25); } }
    .dots { display: flex; gap: 4px; }
    .dots i { width: 9px; height: 9px; border-radius: 50%; background: var(--line); transition: background .3s; }
    .dots i.on { background: var(--grad); animation: dot-in .4s var(--ease-spring) calc(var(--d) * 50ms) both; }
    @keyframes dot-in { from { transform: scale(0); } }
    .review { display: flex; gap: var(--s-3); align-items: flex-start; margin: 0; }
    .review blockquote { margin: 0; padding: 10px 14px; border-radius: 4px 16px 16px 16px; background: var(--accent-wash); border: 1px solid var(--accent-line); flex: 1; }
    .review p { font-size: var(--t-small); font-style: italic; }
    .g-foot { display: flex; align-items: center; gap: var(--s-2); margin-top: auto; padding-top: var(--s-2); border-top: 1px solid var(--line); flex-wrap: wrap; }

    .shelf { margin-top: var(--s-10); }
    .sec { font-size: 20px; margin-bottom: var(--s-4); }
    .trophies { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: var(--s-4); }
    .trophy { display: grid; justify-items: center; text-align: center; gap: 6px; padding: var(--s-6) var(--s-4); border-radius: 22px; background: linear-gradient(160deg, #fff8e6, #f6f1fd); border: 1px solid #ffe0a8; }
    :host-context([data-theme='dark']) .trophy { background: linear-gradient(160deg, #2e2716, #2e1d25); border-color: #4d3c1c; }
    .medal { width: 52px; height: 52px; border-radius: 50%; display: grid; place-items: center; color: #fff; background: linear-gradient(135deg, #ffcf5a, #ff9a5a); box-shadow: 0 8px 20px rgba(255, 160, 60, .35); animation: float-y 3.2s ease-in-out infinite; }
    .paused { display: grid; gap: 6px; }
    .paused li { display: flex; align-items: center; gap: var(--s-3); padding: 10px 14px; border-radius: 14px; background: var(--surface); border: 1px solid var(--line); color: var(--ink-secondary); }

    .tip { display: flex; gap: 10px; align-items: flex-start; padding: 12px 14px; border-radius: 14px; background: #fff9e8; color: #7a5310; font-size: var(--t-small); }
    :host-context([data-theme='dark']) .tip { background: var(--caution-tint); color: #f3c77c; }
    .cats { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
    .cats button { height: 36px; padding: 0 14px; border-radius: 999px; border: 1.5px solid var(--line-strong); background: var(--surface); color: var(--ink-secondary); font-size: 13px; font-weight: 600; cursor: pointer; transition: all .25s var(--ease-spring); }
    .cats button.on { background: var(--grad); color: #fff; border-color: transparent; transform: scale(1.04); }
    .date { height: 36px; border: 1.5px solid var(--line-strong); border-radius: 999px; padding: 0 12px; background: var(--surface); }
    .seg { display: inline-flex; gap: 4px; padding: 4px; border-radius: 14px; background: var(--surface-sunken); align-self: flex-start; }
    .seg button { display: inline-flex; align-items: center; gap: 6px; border: 0; background: none; padding: 8px 14px; border-radius: 10px; font-size: 13.5px; font-weight: 600; color: var(--ink-secondary); cursor: pointer; }
    .seg button.on { background: var(--surface); color: var(--accent-ink); box-shadow: var(--shadow-sm); }
    @media (max-width: 900px) { .goals { grid-template-columns: 1fr; } .summary { flex-wrap: wrap; } }
  `,
})
export class Goals {
  private readonly api = inject(Api);
  private readonly auth = inject(Auth);
  private readonly toasts = inject(Toasts);
  private readonly celebrate = inject(Celebrate);

  protected readonly date = date;
  protected readonly today = todayIso();
  protected readonly RECURRENCE = RECURRENCE;
  protected readonly categories = CATEGORIES;
  protected readonly quickDates = [
    { days: 14, label: 'Dans 2 semaines' },
    { days: 30, label: 'Dans 1 mois' },
    { days: 90, label: 'Dans 3 mois' },
  ];
  protected readonly recurrences = [
    { key: 'DAILY' as const, label: 'Chaque jour' },
    { key: 'WEEKLY' as const, label: 'Chaque semaine' },
    { key: 'MONTHLY' as const, label: 'Chaque mois' },
  ];

  protected readonly goals = signal<Goal[]>([]);
  protected readonly activities = signal<Record<string, Activity[]>>({});
  protected readonly reviews = signal<Record<string, GoalReview[]>>({});
  protected readonly ticked = signal<Set<string>>(new Set());
  protected readonly loading = signal(true);
  protected readonly saving = signal(false);
  protected readonly editing = signal(false);
  protected readonly activityFor = signal<Goal | null>(null);
  protected readonly titleError = signal('');

  protected draftTitle = '';
  protected draftCategory = '';
  protected draftDate = '';
  protected activityTitle = '';
  protected activityKind: 'HABIT' | 'TASK' = 'HABIT';
  protected activityRecurrence: 'DAILY' | 'WEEKLY' | 'MONTHLY' = 'WEEKLY';

  protected readonly active = computed(() => this.goals().filter((g) => g.status === 'ACTIVE'));
  protected readonly achieved = computed(() => this.goals().filter((g) => g.status === 'ACHIEVED'));
  protected readonly paused = computed(() => this.goals().filter((g) => g.status === 'PAUSED'));
  protected readonly doneToday = computed(() => this.ticked().size);
  protected readonly overall = computed(() => {
    const acts = this.active().flatMap((g) => this.activitiesFor(g.goalId));
    const target = acts.reduce((s, a) => s + (a.targetCount ?? 1), 0);
    const done = acts.reduce((s, a) => s + Math.min(a.done ?? 0, a.targetCount ?? 1), 0);
    return target ? Math.round((done / target) * 100) : 0;
  });

  constructor() {
    this.load();
  }

  protected range(n: number): number[] {
    return Array.from({ length: Math.min(n, 10) }, (_, i) => i);
  }

  protected offset(days: number): string {
    return isoDayOffset(days);
  }

  protected nameOf(idv?: string): string {
    return NAMES[idv ?? ''] ?? 'Votre thérapeute';
  }

  protected progressOf(goalId: string): number {
    const acts = this.activitiesFor(goalId);
    const target = acts.reduce((s, a) => s + (a.targetCount ?? 1), 0);
    const done = acts.reduce((s, a) => s + Math.min(a.done ?? 0, a.targetCount ?? 1), 0);
    return target ? Math.round((done / target) * 100) : 0;
  }

  protected daysLeft(g: Goal): number {
    return g.targetDate ? Math.ceil((new Date(g.targetDate).getTime() - Date.now()) / 86_400_000) : 999;
  }

  protected dueLabel(g: Goal): string {
    const d = this.daysLeft(g);
    return d < 0 ? 'Échéance passée' : d === 0 ? 'Aujourd’hui' : d === 1 ? 'Demain' : `Dans ${d} jours`;
  }

  private load(): void {
    const patientId = this.auth.me()?.id;
    if (!patientId) {
      this.loading.set(false);
      return;
    }
    this.api.get<Goal[]>(`/patients/${patientId}/goals`).subscribe({
      next: (list) => {
        this.goals.set(list);
        this.loading.set(false);
        for (const goal of list) this.loadDetail(goal.goalId);
      },
      error: () => this.loading.set(false),
    });
  }

  private loadDetail(goalId: string): void {
    this.api.get<Activity[]>(`/goals/${goalId}/activities`).subscribe({ next: (list) => this.activities.update((map) => ({ ...map, [goalId]: list })), error: () => {} });
    this.api.get<GoalReview[]>(`/goals/${goalId}/reviews`).subscribe({ next: (list) => this.reviews.update((map) => ({ ...map, [goalId]: list })), error: () => {} });
  }

  protected activitiesFor(goalId: string): Activity[] {
    return this.activities()[goalId] ?? [];
  }

  protected reviewsFor(goalId: string): GoalReview[] {
    return this.reviews()[goalId] ?? [];
  }

  protected compose(): void {
    this.draftTitle = '';
    this.draftCategory = '';
    this.draftDate = '';
    this.titleError.set('');
    this.editing.set(true);
  }

  protected save(): void {
    if (this.draftTitle.trim().length < 4) {
      this.titleError.set('Écrivez votre objectif en une phrase, même courte.');
      return;
    }
    this.saving.set(true);
    this.api.post<Goal>('/goals', { title: this.draftTitle.trim(), category: this.draftCategory || undefined, targetDate: this.draftDate || undefined }).subscribe({
      next: (goal) => {
        this.saving.set(false);
        this.editing.set(false);
        this.goals.update((list) => [goal, ...list.filter((g) => g.goalId !== goal.goalId)]);
        this.toasts.success('Objectif créé. Ajoutez-lui un premier petit pas.');
        this.openActivities(goal);
      },
      error: (e) => {
        this.saving.set(false);
        this.toasts.error(describe(e));
      },
    });
  }

  protected setStatus(goal: Goal, status: Goal['status'], event?: MouseEvent): void {
    this.api.post<Goal>(`/goals/${goal.goalId}/status`, { status }).subscribe({
      next: (updated) => {
        this.goals.update((list) => list.map((g) => (g.goalId === updated.goalId ? { ...updated } : g)));
        if (status === 'ACHIEVED') {
          this.celebrate.burst(event?.clientX, event?.clientY);
          this.toasts.success('Bravo ! Cet objectif rejoint vos réussites.');
        } else {
          this.toasts.success(status === 'PAUSED' ? 'Objectif mis en pause. Il vous attend.' : 'Objectif repris.');
        }
      },
      error: (e) => this.toasts.error(describe(e)),
    });
  }

  protected openActivities(goal: Goal): void {
    this.activityTitle = '';
    this.activityFor.set(goal);
  }

  protected addActivity(): void {
    const goal = this.activityFor();
    if (!goal || !this.activityTitle.trim()) return;
    this.saving.set(true);
    this.api
      .post<Activity>(`/goals/${goal.goalId}/activities`, {
        title: this.activityTitle.trim(),
        kind: this.activityKind,
        recurrence: this.activityKind === 'HABIT' ? this.activityRecurrence : undefined,
        targetCount: this.activityKind === 'TASK' ? 1 : this.activityRecurrence === 'DAILY' ? 7 : 4,
      })
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.activityFor.set(null);
          this.loadDetail(goal.goalId);
        },
        error: (e) => {
          this.saving.set(false);
          this.toasts.error(describe(e));
        },
      });
  }

  protected logActivity(activity: Activity, event: MouseEvent): void {
    this.ticked.update((set) => new Set(set).add(activity.activityId));
    this.api.post(`/activities/${activity.activityId}/logs`, { occurredOn: todayIso(), completed: true }).subscribe({
      next: () => {
        this.activities.update((map) => {
          const next: Record<string, Activity[]> = {};
          for (const [k, list] of Object.entries(map)) next[k] = list.map((a) => (a.activityId === activity.activityId ? { ...a, done: (a.done ?? 0) + 1 } : a));
          return next;
        });
        const goalId = Object.entries(this.activities()).find(([, list]) => list.some((a) => a.activityId === activity.activityId))?.[0];
        if (goalId && this.progressOf(goalId) === 100) {
          this.celebrate.burst(event.clientX, event.clientY);
          this.toasts.success('Tous les petits pas sont faits. Et si cet objectif était atteint ?');
        } else {
          this.toasts.success('Noté pour aujourd’hui.');
        }
      },
      error: (e) => {
        this.ticked.update((set) => {
          const next = new Set(set);
          next.delete(activity.activityId);
          return next;
        });
        this.toasts.error(describe(e));
      },
    });
  }
}
