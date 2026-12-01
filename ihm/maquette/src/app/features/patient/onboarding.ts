import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { Api, describe } from '../../core/api';
import { humanise } from '../../core/format';
import type { PatientProfile } from '../../core/models';
import { Toasts } from '../../core/toast';
import { AGE_RANGES, APPROACHES, COMMUNICATION_STYLES, CONCERNS, FORMATS, FORMAT_HINTS, GENDERS, LANGUAGES, THERAPY_GOALS } from '../../core/vocab';
import { Avatar } from '../../ui/avatar';
import { Button } from '../../ui/button';
import { Chips, Field, Toggle } from '../../ui/field';
import { Icon } from '../../ui/icon';
import { Celebrate } from '../../ui/visuals';

type Step = 'ABOUT_YOU' | 'CONCERNS' | 'GOALS' | 'THERAPIST_PREFERENCES' | 'SESSION_PREFERENCES' | 'CULTURAL_CONTEXT';

const STEPS: { key: Step; title: string; blurb: string; icon: string }[] = [
  { key: 'ABOUT_YOU', title: 'Vous', blurb: 'Juste ce qu’il faut pour vous orienter avec justesse.', icon: 'UserRound' },
  { key: 'CONCERNS', title: 'Ce qui vous amène', blurb: 'Choisissez ce qui vous ressemble. Vous pouvez rester bref ou préciser.', icon: 'CloudRain' },
  { key: 'GOALS', title: 'Ce que vous espérez', blurb: 'Qu’est-ce qui ferait que cela en vaille la peine ?', icon: 'Sunrise' },
  { key: 'THERAPIST_PREFERENCES', title: 'Votre thérapeute', blurb: 'Dites ce qui compte, et à quel point.', icon: 'HeartHandshake' },
  { key: 'SESSION_PREFERENCES', title: 'Les séances', blurb: 'Vous pourrez changer pour chaque séance.', icon: 'Video' },
  { key: 'CULTURAL_CONTEXT', title: 'Autre chose ?', blurb: 'Entièrement facultatif, chiffré et stocké à part.', icon: 'Globe' },
];

const APPROACH_HINT: Record<string, string> = {
  CBT: 'Repérer et assouplir les pensées qui entretiennent le mal-être.',
  DBT: 'Réguler les émotions intenses, pas à pas.',
  ACT: 'Agir selon ses valeurs, même avec des pensées difficiles.',
  MINDFULNESS: 'Revenir au présent, sans jugement.',
  PSYCHODYNAMIC: 'Comprendre ce qui se rejoue, à partir de son histoire.',
  SOLUTION_FOCUSED: 'Partir de ce qui marche déjà, vers des objectifs concrets.',
};

const STRENGTHS = [
  { value: 'NONE', label: 'Peu importe' },
  { value: 'PREFER', label: 'De préférence' },
  { value: 'MUST', label: 'Indispensable' },
];

/**
 * L'accueil du patient, en six courtes étapes.
 *
 * <p>Chaque étape est enregistrée dès qu'on passe à la suivante : fermer l'onglet ne fait rien
 * perdre, et l'on reprend là où l'on s'était arrêté. La dernière étape est réellement facultative —
 * elle porte sur le contexte culturel et religieux, une donnée sensible stockée à part et chiffrée.
 * Maquette : à droite, un « profil qui se dessine » reflète chaque réponse au moment où on la donne
 * — l'utilisateur voit ce que la mise en relation va utiliser, et rien d'autre.
 */
@Component({
  selector: 'app-onboarding',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, Avatar, Button, Chips, Field, Toggle, Icon],
  template: `
    <div class="page wizard">
      <aside class="rail" data-note="onboarding.rail">
        <p class="eyebrow">Premiers pas</p>
        <ol>
          @for (s of steps; track s.key; let i = $index) {
            <li [class.done]="i < index()" [class.on]="i === index()">
              <button type="button" (click)="jump(i)" [disabled]="i > index()">
                <span class="dot">@if (i < index()) { <app-icon name="Check" [size]="14" /> } @else { <app-icon [name]="s.icon" [size]="15" /> }</span>
                <span>{{ s.title }}</span>
              </button>
            </li>
          }
        </ol>
        <p class="caption">Environ {{ minutesLeft() }} min restantes</p>
      </aside>

      <section class="stage">
        <div class="bar"><i [style.width.%]="((index() + 1) / steps.length) * 100"></i></div>
        @for (s of [current()]; track s.key) {
          <div class="pane" [class.back-dir]="direction() < 0">
            <span class="eyebrow-row">Étape {{ index() + 1 }} sur {{ steps.length }}</span>
            <h1>{{ s.title }}</h1>
            <p class="lead muted">{{ s.blurb }}</p>

            @switch (s.key) {
              @case ('ABOUT_YOU') {
                <div class="tiles">
                  @for (a of ageRanges; track a.value; let i = $index) {
                    <button type="button" class="tile" [class.on]="ageRange() === a.value" (click)="ageRange.set(a.value)" [style.--i]="i">{{ a.label }}</button>
                  }
                </div>
              }
              @case ('CONCERNS') {
                <app-chips [options]="concerns" [selected]="selectedConcerns()" [changed]="setConcerns" />
                <app-field label="Avec vos mots" hint="Facultatif. Seul·e votre thérapeute le lira, si vous l’autorisez." [optional]="true">
                  <textarea name="notes" rows="3" [(ngModel)]="goalNotes" placeholder="Par exemple : je n’arrive plus à dormir avant les examens."></textarea>
                </app-field>
              }
              @case ('GOALS') {
                <div class="goals">
                  @for (g of therapyGoals; track g.value; let i = $index) {
                    <button type="button" class="goal" [class.on]="selectedGoals().includes(g.value)" (click)="toggle(selectedGoals, g.value)" [style.--i]="i">
                      <span class="gi"><app-icon [name]="goalIcon(g.value)" [size]="20" /></span>{{ g.label }}
                      <span class="tick"><app-icon name="Check" [size]="13" /></span>
                    </button>
                  }
                </div>
              }
              @case ('THERAPIST_PREFERENCES') {
                <div class="prefs">
                  <div class="pref">
                    <p class="strong">Langue des séances</p>
                    <app-chips [options]="languages" [selected]="selectedLanguages()" [changed]="setLanguages" />
                    <div class="strength" role="radiogroup" aria-label="Importance de la langue">
                      @for (st of strengths; track st.value) { <button type="button" role="radio" [attr.aria-checked]="languageStrength() === st.value" [class.on]="languageStrength() === st.value" (click)="languageStrength.set(st.value)">{{ st.label }}</button> }
                      <i class="knob" [style.--pos]="strengthPos(languageStrength())"></i>
                    </div>
                  </div>
                  <div class="pref">
                    <p class="strong">Genre du thérapeute</p>
                    <app-chips [options]="genders" [selected]="selectedGender()" [single]="true" [changed]="setGender" />
                    @if (selectedGender().length) {
                      <div class="strength" role="radiogroup" aria-label="Importance du genre">
                        @for (st of strengths; track st.value) { <button type="button" role="radio" [attr.aria-checked]="genderStrength() === st.value" [class.on]="genderStrength() === st.value" (click)="genderStrength.set(st.value)">{{ st.label }}</button> }
                        <i class="knob" [style.--pos]="strengthPos(genderStrength())"></i>
                      </div>
                    }
                  </div>
                  <div class="pref">
                    <p class="strong">Approches qui vous parlent <span class="caption">— facultatif</span></p>
                    <div class="approaches">
                      @for (a of approaches; track a.value) {
                        <button type="button" class="appr" [class.on]="selectedApproaches().includes(a.value)" (click)="toggle(selectedApproaches, a.value)">
                          <span class="strong small">{{ a.label }}</span><span class="caption">{{ approachHint[a.value] }}</span>
                        </button>
                      }
                    </div>
                  </div>
                </div>
              }
              @case ('SESSION_PREFERENCES') {
                <div class="formats">
                  @for (f of formats; track f.value) {
                    <button type="button" class="fmt" [class.on]="selectedFormats().includes(f.value)" (click)="toggle(selectedFormats, f.value)">
                      <span class="fi"><app-icon [name]="f.value === 'VIDEO' ? 'Video' : f.value === 'AUDIO' ? 'Phone' : 'MessageSquareText'" [size]="22" /></span>
                      <span class="strong">{{ f.label }}</span><span class="caption">{{ formatHints[f.value] }}</span>
                    </button>
                  }
                </div>
                <p class="strong small">Le ton qui vous convient</p>
                <div class="styles">
                  @for (c of communicationStyles; track c.value) { <button type="button" [class.on]="communicationStyle() === c.value" (click)="communicationStyle.set(communicationStyle() === c.value ? '' : c.value)">{{ c.label }}</button> }
                </div>
              }
              @case ('CULTURAL_CONTEXT') {
                <label class="optin">
                  <app-toggle [checked]="specialCategoryOptIn()" label="Partager mon contexte culturel ou religieux" [changed]="setOptIn" />
                  <span><b>Je souhaite que mon contexte culturel ou religieux soit pris en compte.</b><br /><span class="small muted">Ces informations sont chiffrées, séparées du reste, et vous pouvez les effacer à tout moment.</span></span>
                </label>
                @if (specialCategoryOptIn()) {
                  <div class="stack rise">
                    <app-field label="Contexte culturel" [optional]="true"><textarea name="cult" rows="2" [(ngModel)]="culturalPreferences" placeholder="Par exemple : je préfère quelqu’un qui connaît la culture tunisienne."></textarea></app-field>
                    <app-field label="Considérations religieuses" [optional]="true"><textarea name="rel" rows="2" [(ngModel)]="religiousConsiderations"></textarea></app-field>
                  </div>
                }
              }
            }
          </div>
        }

        <footer class="nav">
          <app-button variant="quiet" icon="ArrowLeft" [disabled]="index() === 0" (click)="back()">Retour</app-button>
          <span class="grow"></span>
          @if (index() >= 3) { <button type="button" class="skip" (click)="finish(true)">Terminer plus tard</button> }
          <app-button variant="primary" size="lg" [iconTrailing]="last() ? 'Sparkles' : 'ArrowRight'" [busy]="busy()" (click)="next($event)">{{ last() ? 'Voir mes propositions' : 'Continuer' }}</app-button>
        </footer>
      </section>

      <aside class="portrait" data-note="onboarding.portrait" aria-live="polite">
        <div class="p-card">
          <app-avatar who="neutral" [size]="64" [expr]="filled() > 3 ? 'happy' : 'smile'" />
          <p class="strong">Votre profil se dessine</p>
          <div class="meter"><i [style.width.%]="filled() / 6 * 100"></i></div>
          <dl>
            <div [class.set]="!!ageRange()"><dt>Âge</dt><dd>{{ ageRange() ? humanise(ageRange()) : '—' }}</dd></div>
            <div [class.set]="selectedConcerns().length > 0"><dt>Motifs</dt><dd>{{ list(selectedConcerns()) }}</dd></div>
            <div [class.set]="selectedGoals().length > 0"><dt>Objectifs</dt><dd>{{ list(selectedGoals()) }}</dd></div>
            <div [class.set]="selectedLanguages().length > 0"><dt>Langue</dt><dd>{{ list(selectedLanguages()) }}</dd></div>
            <div [class.set]="selectedFormats().length > 0"><dt>Formats</dt><dd>{{ list(selectedFormats()) }}</dd></div>
            <div [class.set]="!!communicationStyle()"><dt>Ton</dt><dd>{{ communicationStyle() ? humanise(communicationStyle()) : '—' }}</dd></div>
          </dl>
          <p class="caption">C’est tout ce que la mise en relation utilise. Votre nom n’en fait pas partie.</p>
        </div>
      </aside>
    </div>
  `,
  styles: `
    .wizard { display: grid; grid-template-columns: 210px minmax(0, 1fr) 280px; gap: var(--s-8); align-items: start; }
    .rail { position: sticky; top: 96px; display: grid; gap: var(--s-4); }
    .rail ol { display: grid; gap: 4px; position: relative; }
    .rail button { width: 100%; display: flex; align-items: center; gap: 10px; padding: 8px 10px; border-radius: 12px; border: 0; background: none; text-align: left; font-weight: 600; color: var(--ink-tertiary); cursor: pointer; }
    .rail button:disabled { cursor: default; }
    .rail .on button { background: var(--surface); color: var(--ink); box-shadow: var(--shadow-sm); }
    .rail .done button { color: var(--ink-secondary); }
    .rail .dot { width: 30px; height: 30px; border-radius: 50%; display: grid; place-items: center; background: var(--surface-sunken); transition: all .4s var(--ease-spring); flex: none; }
    .rail .on .dot { background: var(--grad); color: #fff; transform: scale(1.1); box-shadow: var(--shadow-glow); }
    .rail .done .dot { background: var(--positive); color: #fff; }
    .stage { min-width: 0; padding: var(--s-8); border-radius: 30px; background: var(--surface); border: 1px solid var(--line); box-shadow: var(--shadow-lg); position: relative; overflow: hidden; }
    .bar { position: absolute; inset: 0 0 auto 0; height: 5px; background: var(--surface-sunken); }
    .bar i { display: block; height: 100%; background: var(--grad); transition: width .6s var(--ease-out); }
    .pane { display: grid; gap: var(--s-4); min-height: 420px; align-content: start; animation: in .5s var(--ease-out) both; }
    .pane.back-dir { animation-name: in-back; }
    @keyframes in { from { opacity: 0; transform: translateX(30px); } }
    @keyframes in-back { from { opacity: 0; transform: translateX(-30px); } }
    .pane h1 { font-size: 34px; }
    .tiles { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin-top: var(--s-2); }
    .tile { height: 72px; border-radius: 18px; border: 2px solid var(--line); background: var(--surface); font-size: 17px; font-weight: 650; cursor: pointer; transition: all .35s var(--ease-spring); animation: pop .5s var(--ease-spring) calc(var(--i) * 50ms) both; }
    .tile:hover { border-color: var(--accent-line); transform: translateY(-2px); }
    .tile.on { border-color: transparent; background: var(--grad); color: #fff; transform: scale(1.04); box-shadow: var(--shadow-glow); }
    @keyframes pop { from { opacity: 0; transform: scale(.85); } }
    .goals { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
    .goal { position: relative; display: flex; align-items: center; gap: 12px; padding: 14px 16px; border-radius: 18px; border: 2px solid var(--line); background: var(--surface); text-align: left; font-weight: 600; cursor: pointer; transition: all .3s var(--ease); animation: pop .5s var(--ease-spring) calc(var(--i) * 50ms) both; }
    .goal.on { border-color: var(--accent); background: var(--grad-soft); }
    .gi { width: 40px; height: 40px; border-radius: 13px; display: grid; place-items: center; background: var(--accent-tint); color: var(--accent-ink); flex: none; transition: all .3s; }
    .goal.on .gi { background: var(--grad); color: #fff; }
    .tick { position: absolute; top: 8px; right: 8px; width: 22px; height: 22px; border-radius: 50%; background: var(--accent); color: #fff; display: grid; place-items: center; transform: scale(0); transition: transform .35s var(--ease-spring); }
    .goal.on .tick { transform: scale(1); }
    .prefs { display: grid; gap: var(--s-6); }
    .pref { display: grid; gap: 10px; }
    .strength { position: relative; display: grid; grid-template-columns: repeat(3, 1fr); padding: 4px; border-radius: 14px; background: var(--surface-sunken); max-width: 420px; }
    .strength button { position: relative; z-index: 1; border: 0; background: none; padding: 9px 8px; font-weight: 650; font-size: 13px; color: var(--ink-secondary); cursor: pointer; transition: color .3s; }
    .strength button.on { color: var(--accent-ink); }
    .knob { position: absolute; top: 4px; bottom: 4px; left: 4px; width: calc((100% - 8px) / 3); border-radius: 10px; background: var(--surface); box-shadow: var(--shadow-sm); transform: translateX(calc(var(--pos) * 100%)); transition: transform .45s var(--ease-spring); }
    .approaches { display: grid; grid-template-columns: repeat(auto-fill, minmax(210px, 1fr)); gap: 8px; }
    .appr { display: grid; gap: 2px; text-align: left; padding: 12px 14px; border-radius: 14px; border: 1.5px solid var(--line); background: var(--surface); cursor: pointer; transition: all .25s; }
    .appr.on { border-color: var(--accent); background: var(--accent-wash); }
    .formats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; }
    .fmt { display: grid; gap: 4px; justify-items: start; text-align: left; padding: 16px; border-radius: 18px; border: 2px solid var(--line); background: var(--surface); cursor: pointer; transition: all .3s; }
    .fmt.on { border-color: var(--accent); background: var(--grad-soft); }
    .fi { width: 44px; height: 44px; border-radius: 14px; display: grid; place-items: center; background: var(--accent-tint); color: var(--accent-ink); margin-bottom: 4px; }
    .fmt.on .fi { background: var(--grad); color: #fff; }
    .styles { display: flex; flex-wrap: wrap; gap: 8px; }
    .styles button { height: 40px; padding: 0 16px; border-radius: 999px; border: 1.5px solid var(--line-strong); background: var(--surface); font-weight: 600; cursor: pointer; transition: all .25s var(--ease-spring); }
    .styles button.on { background: var(--grad); color: #fff; border-color: transparent; }
    .optin { display: flex; gap: 14px; align-items: flex-start; padding: 16px; border-radius: 18px; background: var(--bg-sunken); cursor: pointer; }
    .nav { display: flex; align-items: center; gap: 10px; margin-top: var(--s-6); padding-top: var(--s-5); border-top: 1px solid var(--line); }
    .skip { border: 0; background: none; color: var(--ink-tertiary); cursor: pointer; font-weight: 600; }
    .skip:hover { color: var(--ink); }
    .portrait { position: sticky; top: 96px; }
    .p-card { display: grid; justify-items: center; gap: 10px; padding: var(--s-6) var(--s-5); border-radius: 26px; background: var(--grad-soft); border: 1px solid var(--accent-line); text-align: center; }
    .meter { width: 100%; height: 8px; border-radius: 999px; background: var(--glass); overflow: hidden; }
    .meter i { display: block; height: 100%; background: var(--grad); transition: width .6s var(--ease-out); }
    dl { width: 100%; display: grid; gap: 6px; margin: 4px 0; text-align: left; }
    dl div { display: grid; grid-template-columns: 74px 1fr; gap: 8px; padding: 8px 10px; border-radius: 12px; background: var(--glass); opacity: .55; transition: opacity .5s, transform .5s var(--ease-spring); font-size: 13px; }
    dl div.set { opacity: 1; animation: settle .6s var(--ease-spring); }
    @keyframes settle { 40% { transform: scale(1.04); } }
    dt { color: var(--ink-tertiary); font-weight: 650; }
    dd { margin: 0; font-weight: 600; }
    @media (max-width: 1240px) { .wizard { grid-template-columns: 1fr 260px; } .rail { display: none; } }
    @media (max-width: 900px) { .wizard { grid-template-columns: 1fr; } .portrait { display: none; } .tiles, .formats, .goals { grid-template-columns: 1fr 1fr; } .stage { padding: var(--s-5); } }
  `,
})
export class Onboarding {
  private readonly api = inject(Api);
  private readonly router = inject(Router);
  private readonly toasts = inject(Toasts);
  private readonly celebrate = inject(Celebrate);

  protected readonly humanise = humanise;
  protected readonly steps = STEPS;
  protected readonly ageRanges = AGE_RANGES;
  protected readonly concerns = CONCERNS;
  protected readonly therapyGoals = THERAPY_GOALS;
  protected readonly approaches = APPROACHES;
  protected readonly formats = FORMATS;
  protected readonly genders = GENDERS;
  protected readonly languages = LANGUAGES;
  protected readonly communicationStyles = COMMUNICATION_STYLES;
  protected readonly formatHints = FORMAT_HINTS;
  protected readonly approachHint = APPROACH_HINT;
  protected readonly strengths = STRENGTHS;

  protected readonly index = signal(0);
  protected readonly direction = signal(1);
  protected readonly busy = signal(false);
  protected readonly current = computed(() => this.steps[this.index()]);
  protected readonly last = computed(() => this.index() === this.steps.length - 1);
  protected readonly minutesLeft = computed(() => Math.max(1, Math.round((this.steps.length - this.index()) * 0.7)));

  protected readonly ageRange = signal('');
  protected goalNotes = '';
  protected readonly languageStrength = signal('PREFER');
  protected readonly genderStrength = signal('PREFER');
  protected readonly communicationStyle = signal('');
  protected readonly specialCategoryOptIn = signal(false);
  protected culturalPreferences = '';
  protected religiousConsiderations = '';
  protected readonly selectedConcerns = signal<string[]>([]);
  protected readonly selectedGoals = signal<string[]>([]);
  protected readonly selectedApproaches = signal<string[]>([]);
  protected readonly selectedFormats = signal<string[]>(['VIDEO']);
  protected readonly selectedLanguages = signal<string[]>(['fr']);
  protected readonly selectedGender = signal<string[]>([]);

  protected readonly setConcerns = (v: string[]) => this.selectedConcerns.set(v);
  protected readonly setLanguages = (v: string[]) => this.selectedLanguages.set(v);
  protected readonly setGender = (v: string[]) => this.selectedGender.set(v);
  protected readonly setOptIn = (v: boolean) => this.specialCategoryOptIn.set(v);

  protected readonly filled = computed(
    () => [!!this.ageRange(), this.selectedConcerns().length > 0, this.selectedGoals().length > 0, this.selectedLanguages().length > 0, this.selectedFormats().length > 0, !!this.communicationStyle()].filter(Boolean).length,
  );

  constructor() {
    // Resume where they left off rather than starting again.
    this.api.get<PatientProfile>('/patients/me/profile').subscribe({
      next: (profile) => {
        this.hydrate(profile);
        const remaining = profile.remainingSteps ?? [];
        const first = this.steps.findIndex((s) => remaining.includes(s.key));
        this.index.set(first === -1 ? 0 : first);
      },
      error: () => {},
    });
  }

  private hydrate(p: PatientProfile): void {
    this.ageRange.set(p.ageRange ?? '');
    this.goalNotes = p.goalNotes ?? '';
    this.languageStrength.set(p.languageStrength ?? 'PREFER');
    this.genderStrength.set(p.genderStrength && p.genderStrength !== 'NONE' ? p.genderStrength : 'PREFER');
    this.communicationStyle.set(p.communicationStyle ?? '');
    this.specialCategoryOptIn.set(p.specialCategoryOptIn ?? false);
    this.culturalPreferences = p.culturalPreferences ?? '';
    this.religiousConsiderations = p.religiousConsiderations ?? '';
    this.selectedConcerns.set(p.concerns ?? []);
    this.selectedGoals.set(p.goals ?? []);
    this.selectedApproaches.set(p.preferredApproaches ?? []);
    this.selectedFormats.set(p.preferredFormats ?? ['VIDEO']);
    this.selectedLanguages.set(p.preferredLanguages ?? ['fr']);
    this.selectedGender.set(p.preferredTherapistGender ? [p.preferredTherapistGender] : []);
  }

  private readonly labels = new Map([...LANGUAGES, ...FORMATS, ...CONCERNS, ...THERAPY_GOALS].map((o) => [o.value, o.label]));

  protected list(values: string[]): string {
    return values.length ? values.map((v) => this.labels.get(v) ?? humanise(v)).join(', ') : '—';
  }

  protected strengthPos(value: string): number {
    return Math.max(0, STRENGTHS.findIndex((s) => s.value === value));
  }

  protected goalIcon(code: string): string {
    return ({ MANAGE_ANXIETY: 'Wind', IMPROVE_RELATIONSHIPS: 'Users', IMPROVE_SLEEP: 'Moon', DEVELOP_COPING_MECHANISMS: 'Shield', PROCESS_GRIEF: 'Feather', IMPROVE_CONFIDENCE: 'Sparkles' } as Record<string, string>)[code] ?? 'Target';
  }

  protected toggle(sig: { (): string[]; set(v: string[]): void }, value: string): void {
    const cur = sig();
    sig.set(cur.includes(value) ? cur.filter((v) => v !== value) : [...cur, value]);
  }

  protected jump(i: number): void {
    if (i <= this.index()) {
      this.direction.set(-1);
      this.index.set(i);
    }
  }

  protected back(): void {
    this.direction.set(-1);
    this.index.update((i) => Math.max(0, i - 1));
  }

  protected next(event: MouseEvent): void {
    this.busy.set(true);
    this.api.patch<PatientProfile>(`/patients/me/onboarding/${this.current().key}`, this.payload()).subscribe({
      next: () => {
        this.busy.set(false);
        if (this.last()) {
          this.celebrate.burst(event.clientX, event.clientY);
          this.finish(false);
        } else {
          this.direction.set(1);
          this.index.update((i) => i + 1);
        }
      },
      error: (e) => {
        this.busy.set(false);
        this.toasts.error(describe(e));
      },
    });
  }

  protected finish(skipped: boolean): void {
    this.busy.set(true);
    this.api.post<PatientProfile>('/patients/me/onboarding/complete').subscribe({
      next: () => {
        this.busy.set(false);
        this.toasts.success(skipped ? 'C’est noté. Vous pourrez compléter plus tard.' : 'Merci, c’est tout. Voici vos propositions.');
        void this.router.navigate(['/app/care']);
      },
      error: (e) => {
        this.busy.set(false);
        this.toasts.error(describe(e));
      },
    });
  }

  /** Only the fields belonging to the current step; the backend reads nothing else. */
  private payload(): Record<string, unknown> {
    switch (this.current().key) {
      case 'ABOUT_YOU':
        return { ageRange: this.ageRange() || undefined };
      case 'CONCERNS':
        return { concerns: this.selectedConcerns(), goalNotes: this.goalNotes.trim() || undefined };
      case 'GOALS':
        return { goals: this.selectedGoals() };
      case 'THERAPIST_PREFERENCES':
        return {
          languages: this.selectedLanguages(),
          languageStrength: this.languageStrength(),
          preferredGender: this.selectedGender()[0],
          genderStrength: this.selectedGender().length ? this.genderStrength() : 'NONE',
          approaches: this.selectedApproaches(),
        };
      case 'SESSION_PREFERENCES':
        return { formats: this.selectedFormats(), communicationStyle: this.communicationStyle() || undefined };
      case 'CULTURAL_CONTEXT':
        return {
          specialCategoryOptIn: this.specialCategoryOptIn(),
          culturalPreferences: this.specialCategoryOptIn() ? this.culturalPreferences.trim() || undefined : undefined,
          religiousConsiderations: this.specialCategoryOptIn() ? this.religiousConsiderations.trim() || undefined : undefined,
        };
    }
  }
}
