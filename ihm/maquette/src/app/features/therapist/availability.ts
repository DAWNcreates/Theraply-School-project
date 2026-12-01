import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, describe } from '../../core/api';
import { Auth } from '../../core/auth';
import { dateTime, fromLocalInput } from '../../core/format';
import { Toasts } from '../../core/toast';
import { Button } from '../../ui/button';
import { Field, Toggle } from '../../ui/field';
import { Icon } from '../../ui/icon';
import { CountUp, Reveal } from '../../ui/motion';
import { Card, CardHead, Skeleton } from '../../ui/surfaces';

type Day = 'MONDAY' | 'TUESDAY' | 'WEDNESDAY' | 'THURSDAY' | 'FRIDAY' | 'SATURDAY' | 'SUNDAY';

interface Rule {
  dayOfWeek: Day;
  startLocalTime: string;
  endLocalTime: string;
  slotMinutes: number;
  bufferMinutes: number;
  formats: string[];
  validFrom?: string | null;
  validTo?: string | null;
}

interface Exception {
  id: string;
  startsAt: string;
  endsAt: string;
  kind: 'BLOCK' | 'EXTRA';
  note?: string;
}

interface Policy {
  autoConfirm: boolean;
  minNoticeMinutes?: number | null;
  cancellationWindowMinutes?: number | null;
  maxReschedules?: number | null;
}

const DAYS: Day[] = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'];
const DAY_FR: Record<Day, string> = { MONDAY: 'Lundi', TUESDAY: 'Mardi', WEDNESDAY: 'Mercredi', THURSDAY: 'Jeudi', FRIDAY: 'Vendredi', SATURDAY: 'Samedi', SUNDAY: 'Dimanche' };
const H0 = 7, H1 = 21, PX = 34;
const FORMATS = [
  { value: 'VIDEO', label: 'Vidéo', icon: 'Video' },
  { value: 'AUDIO', label: 'Audio', icon: 'Phone' },
  { value: 'TEXT', label: 'Écrit', icon: 'MessageSquareText' },
];

/**
 * Quand les patients peuvent réserver.
 *
 * <p>Le modèle hebdomadaire est écrit dans l'heure locale du thérapeute et résolu, date par date,
 * dans son fuseau : « mardi 9 h–12 h » reste 9 h–12 h au passage à l'heure d'été. Il est enregistré
 * d'un bloc — l'API remplace le modèle entier — donc la page édite un brouillon et signale les
 * modifications non enregistrées. Maquette : on dessine une plage directement sur la semaine (cliquer
 * et glisser), on la règle à droite, et le nombre de créneaux ouverts se recalcule en direct.
 */
@Component({
  selector: 'app-availability',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, Button, Field, Toggle, Icon, CountUp, Reveal, Card, CardHead, Skeleton],
  template: `
    <div class="page wide">
      <header class="page-head" appReveal>
        <div>
          <span class="eyebrow-row">Cabinet</span>
          <h1>Disponibilités</h1>
          <p>Dessinez vos plages sur la semaine : cliquez et faites glisser. Heure de {{ zone() || 'votre fuseau' }}.</p>
        </div>
        <div class="capacity" data-note="availability.capacity">
          <b [appCountUp]="capacity()"></b>
          <span>créneaux ouverts<br />par semaine</span>
        </div>
      </header>

      @if (loading()) {
        <app-skeleton [height]="520" />
      } @else {
        <div class="layout">
          <section class="week" appReveal="1" data-note="availability.draw">
            <div class="w-head"><span></span>@for (d of days; track d) { <span>{{ dayFr[d].slice(0, 3) }}</span> }</div>
            <div class="w-body" [style.height.px]="(H1 - H0) * PX">
              <div class="hours">@for (h of hours; track h) { <span [style.top.px]="(h - H0) * PX">{{ h }} h</span> }</div>
              @for (d of days; track d) {
                <div class="col" (pointerdown)="startDraw($event, d)" (pointermove)="moveDraw($event)" (pointerup)="endDraw()" (pointercancel)="draft.set(null)">
                  @for (h of hours; track h) { <i class="line" [style.top.px]="(h - H0) * PX"></i> }
                  @for (r of rulesFor(d); track $index) {
                    <button type="button" class="rule" [class.sel]="selected() === r" [style.top.px]="top(r.startLocalTime)" [style.height.px]="len(r)" (pointerdown)="$event.stopPropagation()" (click)="selected.set(r)"
                      [attr.aria-label]="dayFr[d] + ' de ' + hhmm(r.startLocalTime) + ' à ' + hhmm(r.endLocalTime)">
                      <span class="rt">{{ hhmm(r.startLocalTime) }}–{{ hhmm(r.endLocalTime) }}</span>
                      <span class="rf">@for (f of r.formats; track f) { <app-icon [name]="formatIcon(f)" [size]="11" /> }</span>
                      <span class="rn">{{ slotsOf(r) }} créneau{{ slotsOf(r) > 1 ? 'x' : '' }}</span>
                    </button>
                  }
                  @if (draft(); as dr) {
                    @if (dr.day === d) { <span class="ghost" [style.top.px]="(Math.min(dr.a, dr.b) - H0) * PX" [style.height.px]="Math.abs(dr.b - dr.a) * PX"><b>{{ fmt(Math.min(dr.a, dr.b)) }}–{{ fmt(Math.max(dr.a, dr.b)) }}</b></span> }
                  }
                </div>
              }
            </div>
            <p class="caption tip"><app-icon name="MousePointerClick" [size]="14" /> Cliquez-glissez dans une colonne pour créer une plage ; cliquez une plage pour la régler. Au clavier : choisissez un jour à droite puis « Ajouter une plage ».</p>
          </section>

          <aside class="side">
            @if (selected(); as r) {
              <app-card [raised]="true" class="editor" data-note="availability.editor">
                <app-card-head [title]="dayFr[r.dayOfWeek]" icon="SlidersHorizontal" subtitle="Réglages de cette plage">
                  <button type="button" class="x" (click)="selected.set(null)" aria-label="Fermer"><app-icon name="X" [size]="16" /></button>
                </app-card-head>
                <div class="times">
                  <app-field label="Début"><input type="time" step="1800" [ngModel]="hhmm(r.startLocalTime)" (ngModelChange)="patch(r, { startLocalTime: $event })" /></app-field>
                  <app-field label="Fin"><input type="time" step="1800" [ngModel]="hhmm(r.endLocalTime)" (ngModelChange)="patch(r, { endLocalTime: $event })" /></app-field>
                </div>
                <p class="strong small">Durée d’une séance</p>
                <div class="pills">@for (m of [30, 45, 50, 60]; track m) { <button type="button" [class.on]="r.slotMinutes === m" (click)="patch(r, { slotMinutes: m })">{{ m }} min</button> }</div>
                <p class="strong small">Pause entre deux séances</p>
                <div class="pills">@for (m of [0, 10, 15]; track m) { <button type="button" [class.on]="r.bufferMinutes === m" (click)="patch(r, { bufferMinutes: m })">{{ m }} min</button> }</div>
                <p class="strong small">Formats proposés</p>
                <div class="pills">@for (f of formats; track f.value) { <button type="button" [class.on]="r.formats.includes(f.value)" (click)="toggleFormat(r, f.value)"><app-icon [name]="f.icon" [size]="14" /> {{ f.label }}</button> }</div>
                <p class="caption">{{ slotsOf(r) }} créneau{{ slotsOf(r) > 1 ? 'x' : '' }} dans cette plage.</p>
                <app-button variant="danger-quiet" icon="Trash2" (click)="removeRule(r)">Supprimer la plage</app-button>
              </app-card>
            } @else {
              <app-card appReveal="2">
                <app-card-head title="Ajouter au clavier" icon="Keyboard" />
                <div class="pills">@for (d of days; track d) { <button type="button" (click)="addRule(d)">+ {{ dayFr[d].slice(0, 3) }}</button> }</div>
              </app-card>
            }

            <app-card appReveal="3">
              <app-card-head title="Absences et ajouts" icon="CalendarX" subtitle="Une exception l’emporte sur la semaine type." />
              <ul class="exc">
                @for (e of exceptions(); track e.id) {
                  <li [attr.data-kind]="e.kind"><app-icon [name]="e.kind === 'BLOCK' ? 'Ban' : 'Plus'" [size]="15" /><span class="grow small"><b>{{ e.note || (e.kind === 'BLOCK' ? 'Indisponible' : 'Plage en plus') }}</b><span class="caption block">{{ dateTime(e.startsAt) }} → {{ dateTime(e.endsAt) }}</span></span><button type="button" class="x" (click)="removeException(e)" aria-label="Supprimer"><app-icon name="X" [size]="14" /></button></li>
                } @empty { <li class="caption">Aucune exception.</li> }
              </ul>
              <div class="ex-form">
                <div class="seg"><button type="button" [class.on]="exKind === 'BLOCK'" (click)="exKind = 'BLOCK'">Bloquer</button><button type="button" [class.on]="exKind === 'EXTRA'" (click)="exKind = 'EXTRA'">Ajouter</button></div>
                <app-field label="Du"><input type="datetime-local" [(ngModel)]="exStart" /></app-field>
                <app-field label="Au"><input type="datetime-local" [(ngModel)]="exEnd" /></app-field>
                <app-field label="Motif" [optional]="true"><input [(ngModel)]="exNote" placeholder="Congés, colloque…" /></app-field>
                <app-button size="sm" variant="secondary" icon="Plus" [busy]="saving() === 'exception'" [disabled]="!exStart || !exEnd" (click)="addException()">Enregistrer l’exception</app-button>
              </div>
            </app-card>

            <app-card appReveal="4" data-note="availability.policy">
              <app-card-head title="Règles de réservation" icon="Settings2" />
              <label class="policy"><span class="grow"><b>Confirmation automatique</b><span class="caption block">{{ policy().autoConfirm ? 'Une réservation est confirmée aussitôt.' : 'Chaque demande attend votre accord.' }}</span></span><app-toggle [checked]="policy().autoConfirm" label="Confirmation automatique" [changed]="setAutoConfirm" /></label>
              <div class="steppers">
                <div><span class="caption">Délai minimum</span><div class="stepper"><button type="button" (click)="noticeHours = step(noticeHours, -6)">−</button><b>{{ noticeHours ?? 0 }} h</b><button type="button" (click)="noticeHours = step(noticeHours, 6)">+</button></div></div>
                <div><span class="caption">Annulation gratuite</span><div class="stepper"><button type="button" (click)="cancelHours = step(cancelHours, -12)">−</button><b>{{ cancelHours ?? 0 }} h</b><button type="button" (click)="cancelHours = step(cancelHours, 12)">+</button></div></div>
                <div><span class="caption">Déplacements max.</span><div class="stepper"><button type="button" (click)="maxMoves = step(maxMoves, -1)">−</button><b>{{ maxMoves ?? 0 }}</b><button type="button" (click)="maxMoves = step(maxMoves, 1)">+</button></div></div>
              </div>
              <app-button size="sm" variant="secondary" icon="Check" [busy]="saving() === 'policy'" (click)="savePolicy()">Enregistrer les règles</app-button>
            </app-card>
          </aside>
        </div>
      }
    </div>

    @if (dirty()) {
      <div class="savebar" role="status" data-note="availability.savebar">
        <app-icon name="CircleDot" [size]="16" class="pulse" />
        <span class="grow">@if (problem()) { <b class="bad">{{ problem() }}</b> } @else { Modifications non enregistrées — la semaine type sera remplacée en entier. }</span>
        <app-button variant="quiet" (click)="reset()">Annuler</app-button>
        <app-button variant="primary" icon="Check" [busy]="saving() === 'rules'" [disabled]="!!problem()" (click)="saveRules()">Enregistrer la semaine</app-button>
      </div>
    }
  `,
  styles: `
    .wide { max-width: 1320px; padding-bottom: 120px; }
    .capacity { display: flex; align-items: center; gap: 12px; padding: 12px 18px; border-radius: 20px; background: var(--grad-soft); border: 1px solid var(--accent-line); }
    .capacity b { font-size: 40px; letter-spacing: -0.04em; line-height: 1; font-family: var(--font-display); }
    .capacity span { font-size: 12.5px; color: var(--ink-secondary); font-weight: 600; line-height: 1.3; }
    .layout { display: grid; grid-template-columns: minmax(0, 1fr) 360px; gap: var(--s-6); align-items: start; }
    .week { padding: var(--s-4); border-radius: 24px; background: var(--surface); border: 1px solid var(--line); box-shadow: var(--shadow-md); overflow-x: auto; }
    .w-head, .w-body { display: grid; grid-template-columns: 44px repeat(7, minmax(84px, 1fr)); min-width: 660px; }
    .w-head span { text-align: center; font-weight: 700; font-size: 13px; color: var(--ink-secondary); padding-bottom: 8px; }
    .w-body { position: relative; user-select: none; }
    .hours { position: relative; }
    .hours span { position: absolute; right: 6px; transform: translateY(-50%); font-size: 10.5px; color: var(--ink-tertiary); }
    .col { position: relative; border-left: 1px solid var(--line); cursor: crosshair; touch-action: none; }
    .col:hover { background: color-mix(in srgb, var(--accent) 3%, transparent); }
    .line { position: absolute; left: 0; right: 0; height: 1px; background: var(--line); opacity: .6; pointer-events: none; }
    .rule { position: absolute; left: 4px; right: 4px; display: grid; align-content: start; gap: 2px; padding: 6px 8px; border-radius: 10px; border: 0; cursor: pointer; text-align: left; color: #fff; background: linear-gradient(160deg, #6fcf9f, #3fbf8a); box-shadow: 0 6px 14px rgba(63, 191, 138, .3); overflow: hidden; transition: transform .25s var(--ease-spring), box-shadow var(--base); animation: grow-y .45s var(--ease-spring) both; transform-origin: top; }
    .rule:hover { transform: scale(1.03); }
    .rule.sel { box-shadow: 0 0 0 3px var(--surface), 0 0 0 6px var(--accent); }
    @keyframes grow-y { from { transform: scaleY(0); opacity: 0; } }
    .rt { font-size: 12px; font-weight: 700; }
    .rf { display: flex; gap: 3px; opacity: .9; }
    .rn { font-size: 11px; opacity: .85; }
    .ghost { position: absolute; left: 4px; right: 4px; border-radius: 10px; border: 2px dashed var(--accent); background: color-mix(in srgb, var(--accent) 14%, transparent); display: grid; place-items: center; pointer-events: none; }
    .ghost b { font-size: 12px; color: var(--accent-ink); background: var(--surface); padding: 2px 6px; border-radius: 6px; }
    .tip { display: flex; gap: 6px; align-items: center; margin-top: 10px; }
    .side { display: grid; gap: var(--s-5); }
    :host ::ng-deep .editor { animation: rise .35s var(--ease-out); }
    .times { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 10px; }
    .pills { display: flex; flex-wrap: wrap; gap: 6px; margin: 6px 0 12px; }
    .pills button { display: inline-flex; align-items: center; gap: 5px; height: 34px; padding: 0 12px; border-radius: 999px; border: 1.5px solid var(--line-strong); background: var(--surface); font-size: 13px; font-weight: 600; cursor: pointer; transition: all .2s var(--ease-spring); }
    .pills button.on { background: var(--accent); border-color: var(--accent); color: #fff; }
    .x { width: 30px; height: 30px; border-radius: 50%; border: 0; background: var(--surface-sunken); cursor: pointer; display: grid; place-items: center; color: var(--ink-secondary); flex: none; }
    .exc { display: grid; gap: 6px; margin-bottom: 12px; }
    .exc li { display: flex; gap: 10px; align-items: center; padding: 8px 10px; border-radius: 12px; background: var(--bg-sunken); }
    .exc li[data-kind='BLOCK'] app-icon:first-child { color: var(--critical-ink); }
    .exc li[data-kind='EXTRA'] app-icon:first-child { color: var(--positive); }
    .block { display: block; }
    .ex-form { display: grid; gap: 10px; }
    .seg { display: inline-flex; gap: 4px; padding: 4px; border-radius: 12px; background: var(--surface-sunken); justify-self: start; }
    .seg button { border: 0; background: none; padding: 6px 14px; border-radius: 9px; font-weight: 600; cursor: pointer; color: var(--ink-secondary); }
    .seg button.on { background: var(--surface); color: var(--accent-ink); box-shadow: var(--shadow-sm); }
    .policy { display: flex; gap: 12px; align-items: center; padding: 12px; border-radius: 14px; background: var(--bg-sunken); margin-bottom: 12px; cursor: pointer; }
    .steppers { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-bottom: 12px; }
    .steppers > div { display: grid; gap: 4px; }
    .stepper { display: flex; align-items: center; justify-content: space-between; padding: 3px; border-radius: 12px; border: 1px solid var(--line); background: var(--surface); }
    .stepper button { width: 28px; height: 28px; border-radius: 8px; border: 0; background: var(--accent-tint); color: var(--accent-ink); font-weight: 700; cursor: pointer; }
    .stepper b { font-size: 13px; }
    .savebar { position: fixed; left: 50%; bottom: 22px; transform: translateX(-50%); z-index: 50; width: min(820px, calc(100vw - 32px)); display: flex; align-items: center; gap: 12px; padding: 12px 14px 12px 20px; border-radius: 20px; background: rgba(30, 22, 64, .92); color: #fff; backdrop-filter: blur(14px); box-shadow: var(--shadow-lg); animation: up .5s var(--ease-spring) both; }
    @keyframes up { from { transform: translate(-50%, 120%); } }
    .pulse { color: #ffd27a; animation: breathe 1.6s infinite; }
    .bad { color: #ffb3c1; }
    @media (max-width: 1150px) { .layout { grid-template-columns: 1fr; } }
  `,
})
export class Availability {
  private readonly api = inject(Api);
  private readonly toasts = inject(Toasts);
  private readonly auth = inject(Auth);

  protected readonly dateTime = dateTime;
  protected readonly days = DAYS;
  protected readonly dayFr = DAY_FR;
  protected readonly formats = FORMATS;
  protected readonly H0 = H0;
  protected readonly H1 = H1;
  protected readonly PX = PX;
  protected readonly Math = Math;
  protected readonly hours = Array.from({ length: H1 - H0 + 1 }, (_, i) => H0 + i);
  protected readonly zone = computed(() => (this.auth.me()?.timeZone ?? '').split('/').pop()?.replace('_', ' ') ?? '');

  protected readonly rules = signal<Rule[]>([]);
  private saved: Rule[] = [];
  protected readonly exceptions = signal<Exception[]>([]);
  protected readonly policy = signal<Policy>({ autoConfirm: true });
  protected readonly loading = signal(true);
  protected readonly dirty = signal(false);
  protected readonly saving = signal<'rules' | 'exception' | 'policy' | null>(null);
  protected readonly selected = signal<Rule | null>(null);
  protected readonly draft = signal<{ day: Day; a: number; b: number; el: HTMLElement } | null>(null);

  protected exStart = '';
  protected exEnd = '';
  protected exKind: 'BLOCK' | 'EXTRA' = 'BLOCK';
  protected exNote = '';
  protected noticeHours: number | null = null;
  protected cancelHours: number | null = null;
  protected maxMoves: number | null = null;

  /** Obvious mistakes, caught before the round trip. */
  protected readonly problem = computed(() => {
    for (const r of this.rules()) {
      if (this.hhmm(r.endLocalTime) <= this.hhmm(r.startLocalTime)) return `Une plage du ${DAY_FR[r.dayOfWeek].toLowerCase()} se termine avant de commencer.`;
      if (!r.formats.length) return `Une plage du ${DAY_FR[r.dayOfWeek].toLowerCase()} ne propose aucun format.`;
    }
    for (const d of DAYS) {
      const list = this.rulesFor(d);
      for (let i = 1; i < list.length; i++) if (this.hhmm(list[i].startLocalTime) < this.hhmm(list[i - 1].endLocalTime)) return `Deux plages du ${DAY_FR[d].toLowerCase()} se chevauchent.`;
    }
    return '';
  });

  protected readonly capacity = computed(() => this.rules().reduce((n, r) => n + this.slotsOf(r), 0));

  constructor() {
    let pending = 3;
    const done = () => {
      if (--pending === 0) this.loading.set(false);
    };
    this.api.get<Rule[]>('/therapists/me/availability').subscribe({
      next: (list) => {
        this.rules.set(list);
        this.saved = list;
        done();
      },
      error: done,
    });
    this.api.get<Exception[]>('/therapists/me/availability/exceptions').subscribe({
      next: (list) => {
        this.exceptions.set(sortExceptions(list));
        done();
      },
      error: done,
    });
    this.api.get<Policy>('/therapists/me/booking-policy').subscribe({
      next: (p) => {
        this.policy.set(p);
        this.noticeHours = toHours(p.minNoticeMinutes);
        this.cancelHours = toHours(p.cancellationWindowMinutes);
        this.maxMoves = p.maxReschedules ?? null;
        done();
      },
      error: done,
    });
  }

  protected rulesFor(day: Day): Rule[] {
    return this.rules().filter((r) => r.dayOfWeek === day).sort((a, b) => this.hhmm(a.startLocalTime).localeCompare(this.hhmm(b.startLocalTime)));
  }

  protected hhmm(value: string): string {
    return (value ?? '').slice(0, 5);
  }

  protected formatIcon(f: string): string {
    return FORMATS.find((x) => x.value === f)?.icon ?? 'Video';
  }

  protected top(t: string): number {
    return (toH(t) - H0) * PX;
  }

  protected len(r: Rule): number {
    return Math.max(18, (toH(r.endLocalTime) - toH(r.startLocalTime)) * PX - 2);
  }

  protected fmt(h: number): string {
    return `${String(Math.floor(h)).padStart(2, '0')}:${h % 1 ? '30' : '00'}`;
  }

  protected slotsOf(r: Rule): number {
    const minutes = (toH(r.endLocalTime) - toH(r.startLocalTime)) * 60;
    return minutes > 0 ? Math.floor((minutes + r.bufferMinutes) / (r.slotMinutes + r.bufferMinutes)) : 0;
  }

  protected step(v: number | null, by: number): number {
    return Math.max(0, (v ?? 0) + by);
  }

  // ---- direct manipulation: press, drag, release
  private hourAt(event: PointerEvent, el: HTMLElement): number {
    const y = event.clientY - el.getBoundingClientRect().top;
    return Math.min(H1, Math.max(H0, Math.round((H0 + y / PX) * 2) / 2));
  }

  protected startDraw(event: PointerEvent, day: Day): void {
    const el = event.currentTarget as HTMLElement;
    el.setPointerCapture(event.pointerId);
    const h = this.hourAt(event, el);
    this.selected.set(null);
    this.draft.set({ day, a: h, b: h + 0.5, el });
  }

  protected moveDraw(event: PointerEvent): void {
    const d = this.draft();
    if (!d) return;
    const h = this.hourAt(event, d.el);
    this.draft.set({ ...d, b: h === d.a ? d.a + 0.5 : h });
  }

  protected endDraw(): void {
    const d = this.draft();
    this.draft.set(null);
    if (!d) return;
    const start = Math.min(d.a, d.b), end = Math.max(d.a, d.b);
    if (end - start < 0.5) return;
    const rule: Rule = { dayOfWeek: d.day, startLocalTime: this.fmt(start), endLocalTime: this.fmt(end), slotMinutes: 50, bufferMinutes: 10, formats: ['VIDEO', 'AUDIO'] };
    this.rules.update((list) => [...list, rule]);
    this.selected.set(rule);
    this.dirty.set(true);
  }

  protected addRule(day: Day): void {
    const existing = this.rulesFor(day);
    const start = existing.length ? this.hhmm(existing[existing.length - 1].endLocalTime) : '09:00';
    const h = Math.min(toH(start) + 3, 21);
    const rule: Rule = { dayOfWeek: day, startLocalTime: start, endLocalTime: this.fmt(h), slotMinutes: 50, bufferMinutes: 10, formats: ['VIDEO'] };
    this.rules.update((list) => [...list, rule]);
    this.selected.set(rule);
    this.dirty.set(true);
  }

  protected patch(rule: Rule, change: Partial<Rule>): void {
    const next = { ...rule, ...change };
    this.rules.update((list) => list.map((r) => (r === rule ? next : r)));
    this.selected.set(next);
    this.dirty.set(true);
  }

  protected toggleFormat(rule: Rule, format: string): void {
    this.patch(rule, { formats: rule.formats.includes(format) ? rule.formats.filter((f) => f !== format) : [...rule.formats, format] });
  }

  protected removeRule(rule: Rule): void {
    this.rules.update((list) => list.filter((r) => r !== rule));
    this.selected.set(null);
    this.dirty.set(true);
  }

  protected reset(): void {
    this.rules.set(this.saved);
    this.selected.set(null);
    this.dirty.set(false);
  }

  protected saveRules(): void {
    if (this.problem()) return;
    this.saving.set('rules');
    const rules = this.rules().map((r) => ({ ...r, startLocalTime: this.hhmm(r.startLocalTime), endLocalTime: this.hhmm(r.endLocalTime) }));
    this.api.put<Rule[]>('/therapists/me/availability', { rules }).subscribe({
      next: (saved) => {
        this.saving.set(null);
        this.rules.set(saved);
        this.saved = saved;
        this.selected.set(null);
        this.dirty.set(false);
        this.toasts.success(`Semaine enregistrée : ${this.capacity()} créneaux ouverts.`);
      },
      error: (e) => {
        this.saving.set(null);
        this.toasts.error(describe(e));
      },
    });
  }

  protected addException(): void {
    this.saving.set('exception');
    this.api.post<Exception>('/therapists/me/availability/exceptions', { startsAt: fromLocalInput(this.exStart), endsAt: fromLocalInput(this.exEnd), kind: this.exKind, note: this.exNote.trim() || null }).subscribe({
      next: (e) => {
        this.saving.set(null);
        this.exceptions.update((list) => sortExceptions([...list, e]));
        this.exStart = this.exEnd = this.exNote = '';
        this.toasts.success(e.kind === 'BLOCK' ? 'Créneaux bloqués.' : 'Plage ajoutée.');
      },
      error: (err) => {
        this.saving.set(null);
        this.toasts.error(describe(err));
      },
    });
  }

  protected removeException(e: Exception): void {
    this.api.delete(`/therapists/me/availability/exceptions/${e.id}`).subscribe({
      next: () => this.exceptions.update((list) => list.filter((x) => x.id !== e.id)),
      error: (err) => this.toasts.error(describe(err)),
    });
  }

  protected readonly setAutoConfirm = (value: boolean) => this.policy.update((p) => ({ ...p, autoConfirm: value }));

  protected savePolicy(): void {
    this.saving.set('policy');
    this.api.put<Policy>('/therapists/me/booking-policy', { autoConfirm: this.policy().autoConfirm, minNoticeMinutes: toMinutes(this.noticeHours), cancellationWindowMinutes: toMinutes(this.cancelHours), maxReschedules: this.maxMoves }).subscribe({
      next: (p) => {
        this.saving.set(null);
        this.policy.set(p);
        this.toasts.success('Règles de réservation enregistrées.');
      },
      error: (e) => {
        this.saving.set(null);
        this.toasts.error(describe(e));
      },
    });
  }
}

function toH(t: string): number {
  const [h, m] = (t ?? '0:0').slice(0, 5).split(':').map(Number);
  return h + (m || 0) / 60;
}

function toHours(minutes: number | null | undefined): number | null {
  return minutes === null || minutes === undefined ? null : Math.round((minutes / 60) * 10) / 10;
}

function toMinutes(hours: number | null): number | null {
  return hours === null ? null : Math.round(Number(hours) * 60);
}

function sortExceptions(list: Exception[]): Exception[] {
  return [...list].sort((a, b) => a.startsAt.localeCompare(b.startsAt));
}

