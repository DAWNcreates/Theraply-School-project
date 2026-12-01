import { ChangeDetectionStrategy, Component, ElementRef, afterNextRender, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Api, describe } from '../../core/api';
import { Auth } from '../../core/auth';
import { friendlyDay, time } from '../../core/format';
import type { CheckIn } from '../../core/models';
import { Toasts } from '../../core/toast';
import { Button } from '../../ui/button';
import { Icon } from '../../ui/icon';
import { Reveal } from '../../ui/motion';
import { Card, CardHead, Empty } from '../../ui/surfaces';
import { Breathing, MoodFace } from '../../ui/visuals';

interface Scale {
  key: 'mood' | 'anxiety' | 'stress' | 'energy' | 'socialActivity';
  label: string;
  question: string;
  low: string;
  high: string;
  /** True when a high number is a good thing: it decides the colour of the track. */
  higherIsBetter: boolean;
  words: string[];
}

const SCALES: Scale[] = [
  { key: 'mood', label: 'Humeur', question: 'Globalement, comment vous sentez-vous ?', low: 'Très bas', high: 'Très bien', higherIsBetter: true, words: ['Au plus bas', 'Difficile', 'Moyen', 'Plutôt bien', 'Très bien'] },
  { key: 'anxiety', label: 'Anxiété', question: 'À quel point êtes-vous inquiet·e ?', low: 'Serein·e', high: 'Très anxieux·se', higherIsBetter: false, words: ['Serein·e', 'Un peu tendu·e', 'Inquiet·e', 'Très inquiet·e', 'Submergé·e'] },
  { key: 'stress', label: 'Stress', question: 'Et la pression du moment ?', low: 'Détendu·e', high: 'Sous pression', higherIsBetter: false, words: ['Détendu·e', 'Ça va', 'Chargé', 'Lourd', 'Débordé·e'] },
  { key: 'energy', label: 'Énergie', question: 'Combien d’énergie avez-vous ?', low: 'Épuisé·e', high: 'Plein d’énergie', higherIsBetter: true, words: ['Épuisé·e', 'Fatigué·e', 'Correct', 'En forme', 'Plein d’énergie'] },
  { key: 'socialActivity', label: 'Lien social', question: 'Avez-vous été en contact avec d’autres ?', low: 'Isolé·e', high: 'Très entouré·e', higherIsBetter: true, words: ['Isolé·e', 'Peu', 'Un peu', 'Bien entouré·e', 'Très entouré·e'] },
];

/**
 * « Comment je vais » : le bilan du jour, et un exercice de respiration.
 *
 * <p>L'original présentait cinq curseurs gris identiques. La maquette les rend lisibles d'un coup
 * d'œil : chaque curseur a sa couleur (le vert est toujours « mieux », que le chiffre monte ou
 * descende), un mot qui traduit la valeur, et le visage dessiné réagit à l'humeur en direct.
 * Enregistrer donne un retour immédiat, avec une phrase qui situe le bilan par rapport à la
 * semaine — l'utilisateur voit à quoi sert ce qu'il vient de saisir.
 */
@Component({
  selector: 'app-check-in',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, Button, Icon, Reveal, Card, CardHead, Empty, Breathing, MoodFace],
  template: `
    <div class="page">
      <header class="page-head" appReveal>
        <div>
          <span class="eyebrow-row">Bien-être</span>
          <h1>Comment allez-vous, aujourd’hui ?</h1>
          <p>Trente secondes, cinq curseurs. Il n’y a pas de bonne réponse — seulement la vôtre.</p>
        </div>
      </header>

      <div class="cols">
        <app-card [raised]="true" class="form-card" appReveal="1">
          @if (!saved()) {
            <div class="face-row" data-note="checkin.face">
              <app-mood-face [value]="values().mood" [size]="150" />
              <div class="readout">
                <span class="big">{{ values().mood }}<small>/10</small></span>
                <span class="word" [style.color]="tone(scales[0], values().mood)">{{ word(scales[0], values().mood) }}</span>
              </div>
            </div>

            <div class="scales" data-note="checkin.sliders">
              @for (s of scales; track s.key; let i = $index) {
                <div class="scale" [appReveal]="i + 2">
                  <div class="row-between">
                    <label class="strong" [attr.for]="'s-' + s.key">{{ s.label }} <span class="q">{{ s.question }}</span></label>
                    <span class="pill" [style.background]="tone(s, values()[s.key], .14)" [style.color]="tone(s, values()[s.key])">{{ values()[s.key] }} · {{ word(s, values()[s.key]) }}</span>
                  </div>
                  <input type="range" min="0" max="10" step="1" [id]="'s-' + s.key" [ngModel]="values()[s.key]" (ngModelChange)="set(s.key, $event)"
                    [style.--p.%]="values()[s.key] * 10" [class.inverse]="!s.higherIsBetter" [attr.aria-valuetext]="values()[s.key] + ' sur 10, ' + word(s, values()[s.key])" />
                  <div class="ends caption"><span>{{ s.low }}</span><span>{{ s.high }}</span></div>
                </div>
              }
            </div>

            <div class="extras">
              <div class="extra">
                <span class="strong">Sommeil cette nuit</span>
                <div class="stepper" role="group" aria-label="Heures de sommeil">
                  <button type="button" (click)="sleep(-0.5)" aria-label="Moins"><app-icon name="Minus" [size]="16" /></button>
                  <output><b>{{ sleepLabel() }}</b></output>
                  <button type="button" (click)="sleep(0.5)" aria-label="Plus"><app-icon name="Plus" [size]="16" /></button>
                </div>
              </div>
              <div class="extra">
                <span class="strong">Activité physique</span>
                <div class="mins" role="radiogroup" aria-label="Minutes d’activité">
                  @for (m of minutes; track m) {
                    <button type="button" role="radio" [attr.aria-checked]="exercise() === m" [class.on]="exercise() === m" (click)="exercise.set(exercise() === m ? null : m)">{{ m === 0 ? 'Aucune' : m + (m === 60 ? '+ min' : ' min') }}</button>
                  }
                </div>
              </div>
            </div>

            <label class="note">
              <span class="strong">Un mot sur la journée <span class="caption">— facultatif, visible par vous seul·e</span></span>
              <textarea rows="2" [(ngModel)]="note" placeholder="Ce qui a pesé, ce qui a aidé…"></textarea>
            </label>

            <div class="row-between foot">
              <span class="caption"><app-icon name="Lock" [size]="13" /> Chiffré. Votre thérapeute ne voit les bilans que si vous l’avez autorisé.</span>
              <app-button variant="primary" size="lg" icon="Check" [busy]="saving()" (click)="save()">Enregistrer mon bilan</app-button>
            </div>
          } @else {
            <div class="thanks" aria-live="polite" data-note="checkin.feedback">
              <div class="check"><svg viewBox="0 0 52 52"><circle cx="26" cy="26" r="24" /><path d="M15 27 l8 8 l15 -17" /></svg></div>
              <h2>Merci, c’est noté.</h2>
              <p class="lead muted">{{ reflection() }}</p>
              <div class="row wrap center-row">
                <app-button variant="secondary" icon="RotateCcw" (click)="saved.set(false)">Refaire un bilan</app-button>
                <app-button variant="tinted" icon="Wind" (click)="scrollToBreath()">Respirer une minute</app-button>
                <app-button variant="quiet" icon="LineChart" routerLink="/app/insights">Voir mes tendances</app-button>
              </div>
            </div>
          }
        </app-card>

        <div class="stack-lg">
          <app-card appReveal="2" class="breath" [class.called]="breatheNow()" data-note="checkin.breathing">
            <app-card-head title="Respirer" icon="Wind" subtitle="Le cercle grandit : inspirez. Il se pose : retenez. Il rétrécit : soufflez." />
            <app-breathing [autostart]="breatheNow()" />
          </app-card>

          <app-card appReveal="3">
            <app-card-head title="Vos derniers bilans" icon="History" />
            @if (history().length) {
              <ul class="hist">
                @for (c of history(); track c.checkInId; let i = $index) {
                  <li [appReveal]="i">
                    <app-mood-face [value]="c.mood ?? 5" [size]="38" />
                    <div class="grow">
                      <p class="strong small">{{ friendlyDay(c.occurredAt) }} <span class="caption">· {{ time(c.occurredAt) }}</span></p>
                      <div class="mini">
                        @for (s of scales; track s.key) {
                          <span class="m" [title]="s.label + ' : ' + (c[s.key] ?? '—')"><i [style.height.%]="(c[s.key] ?? 0) * 10" [style.background]="tone(s, c[s.key] ?? 0)"></i></span>
                        }
                      </div>
                    </div>
                    <span class="score">{{ c.mood ?? '—' }}</span>
                  </li>
                }
              </ul>
            } @else {
              <app-empty icon="History" title="Aucun bilan pour l’instant" hint="Le premier apparaîtra ici dès que vous l’aurez enregistré." />
            }
          </app-card>
        </div>
      </div>
    </div>
  `,
  styles: `
    .cols { display: grid; grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr); gap: var(--s-6); align-items: start; }
    .face-row { display: flex; align-items: center; justify-content: center; gap: var(--s-6); padding: var(--s-2) 0 var(--s-6); }
    .readout { display: grid; }
    .big { font-size: 64px; font-weight: 700; letter-spacing: -0.05em; line-height: 1; font-family: var(--font-display); font-variant-numeric: tabular-nums; }
    .big small { font-size: 22px; color: var(--ink-tertiary); font-weight: 600; }
    .word { font-weight: 700; font-size: var(--t-lead); transition: color .4s; }
    .scales { display: grid; gap: var(--s-5); }
    .q { font-weight: 400; color: var(--ink-tertiary); font-size: var(--t-small); margin-left: 6px; }
    .pill { font-size: 12.5px; font-weight: 700; padding: 3px 10px; border-radius: 999px; white-space: nowrap; transition: background .3s, color .3s; }
    input[type='range'] { -webkit-appearance: none; appearance: none; width: 100%; height: 12px; border-radius: 999px; margin: 10px 0 4px; cursor: pointer;
      background: linear-gradient(90deg, #ffb3c1, #ffd59a 45%, #8fe0b8) 0 0 / 100% 100%; position: relative; }
    input[type='range'].inverse { background: linear-gradient(90deg, #8fe0b8, #ffd59a 55%, #ffb3c1); }
    input[type='range']::-webkit-slider-thumb { -webkit-appearance: none; width: 28px; height: 28px; border-radius: 50%; background: #fff; border: 3px solid var(--accent); box-shadow: 0 4px 12px rgba(59, 42, 107, .3); transition: transform .25s var(--ease-spring); }
    input[type='range']:active::-webkit-slider-thumb { transform: scale(1.2); }
    input[type='range']::-moz-range-thumb { width: 24px; height: 24px; border-radius: 50%; background: #fff; border: 3px solid var(--accent); box-shadow: 0 4px 12px rgba(59, 42, 107, .3); }
    input[type='range']:focus-visible { outline: 3px solid var(--accent); outline-offset: 4px; }
    .ends { display: flex; justify-content: space-between; }
    .extras { display: grid; grid-template-columns: auto 1fr; gap: var(--s-6); margin-top: var(--s-6); padding: var(--s-4); border-radius: 18px; background: var(--bg-sunken); }
    .extra { display: grid; gap: var(--s-2); align-content: start; }
    .stepper { display: inline-flex; align-items: center; gap: 4px; padding: 4px; border-radius: 14px; background: var(--surface); border: 1px solid var(--line); }
    .stepper button { width: 36px; height: 36px; border-radius: 10px; border: 0; background: var(--accent-tint); color: var(--accent-ink); cursor: pointer; display: grid; place-items: center; transition: transform .2s var(--ease-spring); }
    .stepper button:active { transform: scale(.9); }
    .stepper output { min-width: 78px; text-align: center; font-variant-numeric: tabular-nums; }
    .mins { display: flex; flex-wrap: wrap; gap: 6px; }
    .mins button { height: 36px; padding: 0 12px; border-radius: 999px; border: 1.5px solid var(--line-strong); background: var(--surface); cursor: pointer; font-size: 13px; font-weight: 600; color: var(--ink-secondary); transition: all .25s var(--ease-spring); }
    .mins button.on { background: var(--grad); border-color: transparent; color: #fff; transform: scale(1.05); }
    .note { display: grid; gap: var(--s-2); margin-top: var(--s-5); }
    .note textarea { width: 100%; border: 1.5px solid var(--line-strong); border-radius: 14px; padding: var(--s-3) var(--s-4); background: var(--surface); resize: vertical; }
    .note textarea:focus { outline: none; border-color: var(--accent); box-shadow: 0 0 0 5px color-mix(in srgb, var(--accent) 16%, transparent); }
    .foot { margin-top: var(--s-5); flex-wrap: wrap; }
    .foot .caption { display: inline-flex; align-items: center; gap: 4px; max-width: 320px; }

    .thanks { display: grid; justify-items: center; text-align: center; gap: var(--s-3); padding: var(--s-10) var(--s-4); }
    .thanks p { max-width: 460px; }
    .center-row { justify-content: center; margin-top: var(--s-3); }
    .check svg { width: 86px; height: 86px; }
    .check circle { fill: none; stroke: var(--positive); stroke-width: 3; stroke-dasharray: 160; stroke-dashoffset: 160; animation: stroke .7s var(--ease-out) forwards; }
    .check path { fill: none; stroke: var(--positive); stroke-width: 4; stroke-linecap: round; stroke-linejoin: round; stroke-dasharray: 40; stroke-dashoffset: 40; animation: stroke .45s var(--ease-out) .55s forwards; }
    @keyframes stroke { to { stroke-dashoffset: 0; } }

    :host ::ng-deep .breath { transition: box-shadow .6s var(--ease), border-color .6s; }
    :host ::ng-deep .breath.called { border-color: var(--accent); box-shadow: 0 0 0 6px color-mix(in srgb, var(--accent) 14%, transparent), var(--shadow-md); }
    .hist { display: grid; gap: 4px; }
    .hist li { display: flex; align-items: center; gap: var(--s-3); padding: 8px; border-radius: 14px; transition: background var(--fast); }
    .hist li:hover { background: var(--surface-hover); }
    .mini { display: flex; gap: 3px; height: 18px; align-items: flex-end; margin-top: 3px; }
    .m { width: 8px; height: 100%; border-radius: 3px; background: var(--surface-sunken); display: flex; align-items: flex-end; overflow: hidden; }
    .m i { width: 100%; border-radius: 3px; }
    .score { font-weight: 700; font-size: 18px; color: var(--accent-ink); font-variant-numeric: tabular-nums; }
    @media (max-width: 1060px) { .cols { grid-template-columns: 1fr; } }
    @media (max-width: 600px) { .extras { grid-template-columns: 1fr; } .face-row { flex-direction: column; gap: var(--s-2); } }
  `,
})
export class CheckInPage {
  private readonly api = inject(Api);
  private readonly auth = inject(Auth);
  private readonly toasts = inject(Toasts);
  private readonly host = inject(ElementRef).nativeElement as HTMLElement;
  private readonly route = inject(ActivatedRoute);

  protected readonly scales = SCALES;
  protected readonly friendlyDay = friendlyDay;
  protected readonly time = time;
  protected readonly minutes = [0, 10, 20, 30, 45, 60];

  protected readonly values = signal<Record<Scale['key'], number>>({ mood: 6, anxiety: 4, stress: 4, energy: 5, socialActivity: 5 });
  protected readonly sleepHours = signal<number | null>(null);
  protected readonly exercise = signal<number | null>(null);
  protected note = '';

  protected readonly saving = signal(false);
  protected readonly saved = signal(false);
  protected readonly checkIns = signal<CheckIn[]>([]);
  protected readonly breatheNow = signal(false);

  protected readonly history = computed(() => this.checkIns().slice(0, 7));
  protected readonly sleepLabel = computed(() => {
    const h = this.sleepHours();
    return h === null ? '—' : `${Math.floor(h)} h${h % 1 ? ' 30' : ''}`;
  });

  protected readonly reflection = computed(() => {
    const list = this.checkIns();
    const latest = list[0]?.mood;
    const week = list.slice(1, 8).map((c) => c.mood).filter((m): m is number => m != null);
    if (latest == null || week.length < 3) return 'Encore quelques bilans et une tendance apparaîtra dans « Tendances ».';
    const avg = week.reduce((a, b) => a + b, 0) / week.length;
    const f = (n: number) => n.toLocaleString('fr-FR', { maximumFractionDigits: 1 });
    if (latest > avg + 0.5) return `Humeur à ${latest}/10, au-dessus de votre moyenne de la semaine (${f(avg)}). Qu’est-ce qui a aidé aujourd’hui ? Cela vaut la peine de le noter.`;
    if (latest < avg - 0.5) return `Humeur à ${latest}/10, en dessous de votre moyenne (${f(avg)}). C’est une information utile, pas un échec. L’exercice de respiration est juste à côté.`;
    return `Humeur à ${latest}/10, proche de votre moyenne de la semaine (${f(avg)}). La régularité compte plus que les chiffres.`;
  });

  constructor() {
    const q = this.route.snapshot.queryParamMap;
    const preset = Number(q.get('humeur'));
    if (preset >= 0 && preset <= 10 && q.has('humeur')) this.set('mood', preset);
    if (q.has('respirer')) {
      this.breatheNow.set(true);
      afterNextRender(() => setTimeout(() => this.scrollToBreath(), 350));
    }
    this.load();
  }

  protected set(key: Scale['key'], value: number | string): void {
    this.values.update((v) => ({ ...v, [key]: Number(value) }));
  }

  protected sleep(delta: number): void {
    this.sleepHours.update((h) => Math.min(14, Math.max(0, (h ?? 7) + (h === null ? 0 : delta))));
  }

  protected word(s: Scale, v: number): string {
    return s.words[Math.min(4, Math.floor(v / 2.2))];
  }

  /** Green always means "better", whichever way the number runs. */
  protected tone(s: Scale, v: number, alpha = 1): string {
    const good = s.higherIsBetter ? v / 10 : 1 - v / 10;
    const hue = 350 + good * 140;
    return `hsl(${hue % 360} ${alpha < 1 ? 80 : 55}% ${alpha < 1 ? 60 : 38}% / ${alpha})`;
  }

  protected scrollToBreath(): void {
    this.breatheNow.set(true);
    this.host.querySelector('app-breathing')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  private load(): void {
    const patientId = this.auth.me()?.id;
    if (!patientId) return;
    this.api.get<CheckIn[]>(`/patients/${patientId}/checkins`).subscribe({
      next: (list) => this.checkIns.set([...list].sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))),
      error: () => {},
    });
  }

  protected save(): void {
    this.saving.set(true);
    const v = this.values();
    this.api
      .post<CheckIn>('/checkins', { ...v, sleepHours: this.sleepHours() ?? undefined, exerciseMinutes: this.exercise() ?? undefined, note: this.note.trim() || undefined })
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.saved.set(true);
          this.note = '';
          this.toasts.success('Bilan enregistré.');
          this.load();
        },
        error: (e) => {
          this.saving.set(false);
          this.toasts.error(describe(e));
        },
      });
  }
}
