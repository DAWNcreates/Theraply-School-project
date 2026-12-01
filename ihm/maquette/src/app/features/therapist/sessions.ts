import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Api, ApiError, describe } from '../../core/api';
import { Auth } from '../../core/auth';
import { capital, friendlyDay, humanise, patientLabel, time } from '../../core/format';
import type { TherapySession } from '../../core/models';
import { Toasts } from '../../core/toast';
import { Avatar } from '../../ui/avatar';
import { Button } from '../../ui/button';
import { Confirm } from '../../ui/dialog';
import { Icon } from '../../ui/icon';
import { Reveal } from '../../ui/motion';
import { Badge, Card, CardHead, Empty, Skeleton } from '../../ui/surfaces';
import { Ring } from '../../ui/visuals';
import { AssignWorksheet } from './worksheet-dialogs';

type Step = 'SUMMARY' | 'PRIVATE_NOTE' | 'GOALS' | 'WORKSHEET' | 'NEXT_APPOINTMENT';

interface WrapUp {
  sessionId: string;
  summaryWritten: boolean;
  privateNoteWritten: boolean;
  goalsReviewed: boolean;
  worksheetAssigned: boolean;
  nextAppointmentSet: boolean;
  remainingSteps: Step[];
  completedAt?: string;
}

interface Join {
  sessionId: string;
  status: string;
  mode: string;
  roomRef: string;
  token: string;
  expiresInSeconds: number;
}

const STEPS: { step: Step; label: string; hint: string; icon: string; done: (w: WrapUp) => boolean }[] = [
  { step: 'SUMMARY', label: 'Résumé pour le patient', hint: 'Ce que le patient lira de cette séance.', icon: 'Eye', done: (w) => w.summaryWritten },
  { step: 'PRIVATE_NOTE', label: 'Note privée', hint: 'Pour vous seul·e. Jamais montrée au patient.', icon: 'LockKeyhole', done: (w) => w.privateNoteWritten },
  { step: 'GOALS', label: 'Objectifs revus', hint: 'Un regard sur ses objectifs, un mot si utile.', icon: 'Target', done: (w) => w.goalsReviewed },
  { step: 'WORKSHEET', label: 'Fiche confiée', hint: 'Un exercice d’ici la prochaine fois.', icon: 'FileText', done: (w) => w.worksheetAssigned },
  { step: 'NEXT_APPOINTMENT', label: 'Prochaine séance prévue', hint: 'Le patient réserve ; vérifiez qu’elle est à l’agenda.', icon: 'CalendarCheck', done: (w) => w.nextAppointmentSet },
];

/** Sessions that are, or may soon be, live. */
const OPEN = new Set(['SCHEDULED', 'WAITING', 'IN_PROGRESS', 'LIVE']);

/**
 * Les séances : entrer dans la salle, la clore, puis faire le compte rendu.
 *
 * <p>La vidéo ne transite pas par Theraply — la salle appartient au fournisseur ; cet écran l'ouvre
 * et la referme. Le compte rendu est une liste de cinq gestes, et deux d'entre eux se ressemblent
 * dangereusement : le résumé que le patient lira, et la note privée qu'il ne lira jamais. La
 * maquette les distingue par tout ce qui est possible — couleur, icône, libellé, position.
 */
@Component({
  selector: 'app-sessions',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, Avatar, Button, Confirm, Icon, Reveal, Badge, Card, CardHead, Empty, Skeleton, Ring, AssignWorksheet],
  template: `
    <div class="page">
      @if (room(); as r) {
        <!-- ============================================================ room -->
        <section class="room" data-note="sessions.room">
          <div class="stage">
            <div class="remote">
              <div class="waves" [class.talking]="talking()"><i></i><i></i><i></i></div>
              <app-avatar [who]="r.session.patientId" [size]="180" [expr]="talking() ? 'happy' : 'calm'" />
              <span class="tag"><span class="live-dot"></span> {{ label(r.session.patientId) }}</span>
            </div>
            <div class="self"><app-avatar [who]="meId" [size]="72" /><span class="caption">Vous</span></div>
            <div class="hud">
              <span class="timer"><app-icon name="Circle" [size]="10" class="rec" /> {{ elapsed() }}</span>
              <span class="net" [attr.data-q]="quality() ?? 'GOOD'"><i></i><i></i><i></i></span>
            </div>
            <div class="controls">
              <button type="button" [class.off]="muted()" (click)="muted.set(!muted())" [attr.aria-label]="muted() ? 'Activer le micro' : 'Couper le micro'"><app-icon [name]="muted() ? 'MicOff' : 'Mic'" [size]="20" /></button>
              <button type="button" [class.off]="camOff()" (click)="camOff.set(!camOff())" [attr.aria-label]="camOff() ? 'Activer la caméra' : 'Couper la caméra'"><app-icon [name]="camOff() ? 'VideoOff' : 'Video'" [size]="20" /></button>
              <span class="sep"></span>
              @for (q of qualities; track q.value) { <button type="button" class="q" [class.on]="quality() === q.value" (click)="report(r.session, q.value)" [title]="'Qualité : ' + q.label">{{ q.label }}</button> }
              <span class="sep"></span>
              <button type="button" class="leave" (click)="leave(r.session)" aria-label="Quitter la salle"><app-icon name="LogOut" [size]="18" /></button>
              <button type="button" class="end" (click)="ending.set(r.session)"><app-icon name="PhoneOff" [size]="18" /> Terminer la séance</button>
            </div>
          </div>
          <aside class="pad">
            <p class="strong">Points à retenir</p>
            <p class="caption">Un brouillon pour vous ; il préremplit le résumé après la séance, que vous relirez avant de l’envoyer.</p>
            <textarea [(ngModel)]="draft" rows="10" placeholder="— Sommeil : mieux depuis la routine de 23 h&#10;— Oral blanc réussi&#10;— Prochaine étape : exposition progressive"></textarea>
            <p class="caption"><app-icon name="ShieldCheck" [size]="12" /> La vidéo ne passe pas par Theraply. Salle {{ r.join.roomRef }}.</p>
          </aside>
        </section>
      } @else if (wrapping(); as w) {
        <!-- ============================================================ wrap-up -->
        <section class="wrap" data-note="sessions.wrapup">
          <header class="w-head">
            <button type="button" class="back" (click)="closeWrapUp()"><app-icon name="ArrowLeft" [size]="15" /> Séances</button>
            <div class="row">
              <app-ring [value]="doneCount(w)" [max]="5" [size]="64" [stroke]="7" />
              <div><h1>Compte rendu</h1><p class="muted">{{ sessionLabel(w.sessionId) }} · {{ doneCount(w) }} sur 5</p></div>
            </div>
          </header>
          <div class="w-grid">
            <ol class="checklist">
              @for (s of steps; track s.step) {
                <li [class.done]="s.done(w)">
                  <span class="cb">@if (s.done(w)) { <app-icon name="Check" [size]="14" /> } @else { <app-icon [name]="s.icon" [size]="14" /> }</span>
                  <span class="grow"><span class="strong small block">{{ s.label }}</span><span class="caption">{{ s.hint }}</span></span>
                </li>
              }
            </ol>
            <div class="stack-lg">
              <article class="block visible" data-note="sessions.twoboxes">
                <header><span class="bi"><app-icon name="Eye" [size]="17" /></span><div><p class="strong">Résumé pour {{ first(sessionPatient(w.sessionId)) }}</p><p class="caption">{{ first(sessionPatient(w.sessionId)) }} le lira dans son espace.</p></div>@if (w.summaryWritten) { <app-badge tone="positive">Envoyé</app-badge> }</header>
                <textarea [(ngModel)]="summary" rows="5" placeholder="Ce que nous avons travaillé, ce qui a progressé, ce que vous proposez d’essayer d’ici la prochaine fois."></textarea>
                <div class="row end"><app-button size="sm" variant="primary" icon="Send" [busy]="saving() === 'summary'" [disabled]="!summary.trim()" (click)="saveSummary(w)">{{ w.summaryWritten ? 'Mettre à jour' : 'Envoyer le résumé' }}</app-button></div>
              </article>
              <article class="block private">
                <header><span class="bi"><app-icon name="LockKeyhole" [size]="17" /></span><div><p class="strong">Note privée</p><p class="caption">Pour vous seul·e. Jamais visible par le patient, jamais indexée, jamais exportée.</p></div>@if (w.privateNoteWritten) { <app-badge tone="neutral">Enregistrée</app-badge> }</header>
                <textarea [(ngModel)]="note" rows="5" placeholder="Hypothèses, observations cliniques, ce que vous voulez surveiller."></textarea>
                <div class="row end"><app-button size="sm" variant="secondary" icon="Lock" [busy]="saving() === 'note'" [disabled]="!note.trim()" (click)="saveNote(w)">Enregistrer la note privée</app-button></div>
              </article>
              <div class="quick">
                <button type="button" [class.done]="w.goalsReviewed" (click)="tick(w, 'GOALS')"><app-icon name="Target" [size]="18" /> {{ w.goalsReviewed ? 'Objectifs revus' : 'J’ai revu ses objectifs' }}</button>
                <button type="button" [class.done]="w.worksheetAssigned" (click)="assignFor.set(sessionPatient(w.sessionId))"><app-icon name="FileText" [size]="18" /> {{ w.worksheetAssigned ? 'Fiche confiée' : 'Confier une fiche' }}</button>
                <button type="button" [class.done]="w.nextAppointmentSet" (click)="tick(w, 'NEXT_APPOINTMENT')"><app-icon name="CalendarCheck" [size]="18" /> {{ w.nextAppointmentSet ? 'Prochaine séance prévue' : 'La prochaine séance est prévue' }}</button>
              </div>
              <div class="row end">
                <app-button variant="primary" size="lg" icon="CircleCheck" [busy]="saving() === 'finish'" (click)="finish(w)">{{ doneCount(w) === 5 ? 'Clore le compte rendu' : 'Clore quand même (' + doneCount(w) + '/5)' }}</app-button>
              </div>
            </div>
          </div>
        </section>
      } @else {
        <header class="page-head" appReveal>
          <div><span class="eyebrow-row">Suivi</span><h1>Séances</h1><p>La salle s’ouvre quinze minutes avant le début. Après la séance, un compte rendu en cinq gestes.</p></div>
        </header>

        @if (loading()) {
          <app-skeleton [height]="200" />
        } @else {
          @if (current().length) {
            <div class="now-list">
              @for (s of current(); track s.sessionId; let i = $index) {
                <article class="now" [class.ready]="joinable(s)" [appReveal]="i" [attr.data-note]="i === 0 ? 'sessions.next' : null">
                  <app-avatar [who]="s.patientId" [size]="72" [live]="joinable(s)" />
                  <div class="grow">
                    <p class="caption">{{ capital(friendlyDay(s.scheduledStart)) }} · {{ time(s.scheduledStart) }}–{{ time(s.scheduledEnd) }} · {{ humanise(s.mode) }}</p>
                    <h2>{{ label(s.patientId) }}</h2>
                    <p class="small muted">{{ untilLabel(s) }}</p>
                  </div>
                  <app-button variant="secondary" [routerLink]="['/therapist/patients', s.patientId]">Relire le dossier</app-button>
                  <app-button [variant]="joinable(s) ? 'primary' : 'secondary'" size="lg" icon="Video" [disabled]="!joinable(s)" [busy]="busyId() === s.sessionId" (click)="join(s)">{{ joinable(s) ? 'Ouvrir la salle' : 'Pas encore ouverte' }}</app-button>
                </article>
              }
            </div>
          }

          @if (outstanding().length) {
            <app-card [accent]="true" appReveal class="out">
              <app-card-head title="Comptes rendus à terminer" icon="ClipboardPen" />
              <ul class="outs">
                @for (w of outstanding(); track w.sessionId) {
                  <li><span class="grow small"><b>{{ sessionLabel(w.sessionId) }}</b></span><span class="mini-steps">@for (s of steps; track s.step) { <i [class.on]="s.done(w)"></i> }</span><app-button size="sm" variant="primary" (click)="openWrapUp(w.sessionId)">Reprendre</app-button></li>
                }
              </ul>
            </app-card>
          }

          <h2 class="sec" appReveal>Séances passées</h2>
          <div class="past">
            @for (s of earlier(); track s.sessionId; let i = $index) {
              <div class="p-row" [appReveal]="i % 8">
                <app-avatar [who]="s.patientId" [size]="34" />
                <span class="grow"><span class="strong small block">{{ label(s.patientId) }}</span><span class="caption">{{ capital(friendlyDay(s.scheduledStart)) }} · {{ humanise(s.mode) }}@if (s.durationSeconds) { · {{ minutes(s.durationSeconds) }} min }</span></span>
                @if (isOutstanding(s.sessionId)) { <app-badge tone="caution">Compte rendu à faire</app-badge> } @else { <app-badge tone="positive">Clos</app-badge> }
                <app-button size="sm" variant="quiet" (click)="openWrapUp(s.sessionId)">{{ isOutstanding(s.sessionId) ? 'Faire' : 'Voir' }}</app-button>
              </div>
            } @empty { <app-empty icon="Video" title="Pas encore de séance passée" /> }
          </div>
        }
      }
    </div>

    @if (ending(); as s) {
      <app-confirm title="Terminer la séance ?" [message]="'La salle se ferme pour vous et pour ' + first(s.patientId) + '.'" consequence="Le compte rendu s’ouvre ensuite, avec votre brouillon dans le résumé." confirmLabel="Terminer" [destructive]="false" [busy]="busyId() === s.sessionId" (confirmed)="end(s)" (cancelled)="ending.set(null)" />
    }
    @if (assignFor(); as p) {
      <app-assign-worksheet [patientId]="p" (dismissed)="assignFor.set(null)" (assigned)="onAssigned()" />
    }
  `,
  styles: `
    .now-list { display: grid; gap: var(--s-4); margin-bottom: var(--s-6); }
    .now { display: flex; align-items: center; gap: var(--s-5); padding: var(--s-6); border-radius: 26px; background: var(--surface); border: 1px solid var(--line); box-shadow: var(--shadow-md); flex-wrap: wrap; }
    .now.ready { border: 2px solid var(--accent); background: var(--grad-soft); box-shadow: 0 0 0 6px color-mix(in srgb, var(--accent) 10%, transparent), var(--shadow-lg); }
    .now h2 { font-size: 26px; }
    .out { display: block; margin-bottom: var(--s-6); }
    .outs { display: grid; gap: 8px; }
    .outs li { display: flex; align-items: center; gap: 12px; padding: 10px 12px; border-radius: 14px; background: var(--glass); }
    .mini-steps { display: flex; gap: 4px; }
    .mini-steps i { width: 18px; height: 6px; border-radius: 3px; background: var(--line-strong); }
    .mini-steps i.on { background: var(--grad); }
    .sec { font-size: 20px; margin: var(--s-6) 0 var(--s-4); }
    .past { display: grid; gap: 6px; }
    .p-row { display: flex; align-items: center; gap: 12px; padding: 10px 14px; border-radius: 16px; background: var(--surface); border: 1px solid var(--line); }
    .block { display: block; }

    .room { display: grid; grid-template-columns: minmax(0, 1fr) 300px; gap: var(--s-5); }
    .stage { position: relative; min-height: 560px; border-radius: 28px; overflow: hidden; background: radial-gradient(circle at 50% 40%, #3b2c74, #1b1536 70%); display: grid; place-items: center; box-shadow: var(--shadow-lg); }
    .remote { position: relative; display: grid; justify-items: center; gap: 16px; }
    .waves { position: absolute; top: 90px; left: 50%; width: 0; height: 0; }
    .waves i { position: absolute; left: -100px; top: -100px; width: 200px; height: 200px; border-radius: 50%; border: 2px solid rgba(200, 182, 255, .5); opacity: 0; }
    .waves.talking i { animation: wave 2.2s ease-out infinite; }
    .waves i:nth-child(2) { animation-delay: .7s !important; } .waves i:nth-child(3) { animation-delay: 1.4s !important; }
    @keyframes wave { from { transform: scale(.9); opacity: .8; } to { transform: scale(1.8); opacity: 0; } }
    .tag { display: inline-flex; align-items: center; gap: 8px; padding: 6px 14px; border-radius: 999px; background: rgba(255,255,255,.12); color: #fff; font-weight: 650; backdrop-filter: blur(8px); }
    .self { position: absolute; right: 18px; bottom: 96px; display: grid; justify-items: center; gap: 4px; padding: 10px; border-radius: 18px; background: rgba(255,255,255,.1); backdrop-filter: blur(10px); color: #fff; animation: float-y 6s ease-in-out infinite; }
    .self .caption { color: rgba(255,255,255,.7); }
    .hud { position: absolute; top: 16px; left: 18px; right: 18px; display: flex; justify-content: space-between; color: #fff; }
    .timer { display: inline-flex; align-items: center; gap: 8px; padding: 6px 12px; border-radius: 999px; background: rgba(0,0,0,.3); font-variant-numeric: tabular-nums; font-weight: 650; }
    .rec { color: #ff6b81; animation: breathe 1.6s infinite; }
    .net { display: inline-flex; align-items: flex-end; gap: 3px; padding: 8px 10px; border-radius: 10px; background: rgba(0,0,0,.3); }
    .net i { width: 4px; border-radius: 2px; background: #6fe0a8; }
    .net i:nth-child(1) { height: 6px; } .net i:nth-child(2) { height: 10px; } .net i:nth-child(3) { height: 14px; }
    .net[data-q='FAIR'] i:nth-child(3) { background: rgba(255,255,255,.25); } .net[data-q='FAIR'] i { background: #ffc35a; }
    .net[data-q='POOR'] i:nth-child(n+2) { background: rgba(255,255,255,.25); } .net[data-q='POOR'] i:first-child { background: #ff6b81; }
    .controls { position: absolute; bottom: 18px; left: 50%; transform: translateX(-50%); display: flex; align-items: center; gap: 8px; padding: 8px; border-radius: 22px; background: rgba(20, 14, 44, .7); backdrop-filter: blur(14px); }
    .controls button { height: 46px; min-width: 46px; border-radius: 15px; border: 0; background: rgba(255,255,255,.12); color: #fff; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; gap: 6px; padding: 0 12px; font-weight: 650; transition: background .2s, transform .2s var(--ease-spring); }
    .controls button:hover { background: rgba(255,255,255,.22); transform: translateY(-2px); }
    .controls button.off { background: #ff6b81; }
    .controls .q { font-size: 12px; min-width: 0; padding: 0 10px; }
    .controls .q.on { background: #fff; color: #2a1f5c; }
    .controls .end { background: #e5485d; white-space: nowrap; }
    .sep { width: 1px; height: 26px; background: rgba(255,255,255,.2); }
    .pad { display: grid; gap: 8px; align-content: start; padding: var(--s-5); border-radius: 24px; background: var(--surface); border: 1px solid var(--line); }
    .pad textarea { border: 1.5px solid var(--line-strong); border-radius: 14px; padding: 12px; resize: vertical; background: var(--bg-sunken); line-height: 1.6; }

    .wrap { display: grid; gap: var(--s-5); }
    .w-head { display: grid; gap: var(--s-3); }
    .w-head .row { gap: 16px; }
    .back { justify-self: start; display: inline-flex; gap: 6px; align-items: center; border: 0; background: none; color: var(--ink-secondary); font-weight: 600; cursor: pointer; }
    .w-grid { display: grid; grid-template-columns: 300px minmax(0, 1fr); gap: var(--s-6); align-items: start; }
    .checklist { position: sticky; top: 96px; display: grid; gap: 6px; padding: var(--s-4); border-radius: 22px; background: var(--surface); border: 1px solid var(--line); }
    .checklist li { display: flex; gap: 10px; align-items: flex-start; padding: 10px; border-radius: 14px; transition: background .4s; }
    .checklist li.done { background: var(--positive-tint); }
    .cb { width: 28px; height: 28px; border-radius: 9px; display: grid; place-items: center; background: var(--surface-sunken); color: var(--ink-tertiary); flex: none; transition: all .4s var(--ease-spring); }
    .done .cb { background: var(--positive); color: #fff; transform: rotate(-8deg); }
    article.block { padding: var(--s-5); border-radius: 22px; display: grid; gap: 12px; }
    article.block header { display: flex; gap: 12px; align-items: flex-start; }
    article.block header > div { flex: 1; }
    .bi { width: 40px; height: 40px; border-radius: 13px; display: grid; place-items: center; flex: none; }
    article.block textarea { width: 100%; border-radius: 14px; padding: 12px 14px; resize: vertical; line-height: 1.65; }
    .visible { background: var(--surface); border: 2px solid var(--accent-line); }
    .visible .bi { background: var(--grad); color: #fff; }
    .visible textarea { border: 1.5px solid var(--accent-line); background: var(--accent-wash); }
    .private { background: #221d33; color: #f1eefb; border: 2px solid #3a3256; }
    .private .caption { color: #b5aecb; }
    .private .bi { background: #3a3256; color: #ffd27a; }
    .private textarea { border: 1.5px solid #3a3256; background: #19152a; color: #f1eefb; }
    .private textarea::placeholder { color: #857e9e; }
    .end { justify-content: flex-end; }
    .quick { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; }
    .quick button { display: flex; align-items: center; gap: 8px; padding: 14px; border-radius: 16px; border: 1.5px dashed var(--line-strong); background: var(--surface); cursor: pointer; font-weight: 650; text-align: left; transition: all .3s var(--ease-spring); }
    .quick button:hover { border-color: var(--accent); }
    .quick button.done { border-style: solid; border-color: var(--positive); background: var(--positive-tint); color: var(--positive); }
    @media (max-width: 1100px) { .room, .w-grid { grid-template-columns: 1fr; } .checklist { position: static; } .quick { grid-template-columns: 1fr; } }
  `,
})
export class Sessions {
  private readonly api = inject(Api);
  private readonly toasts = inject(Toasts);
  protected readonly meId = inject(Auth).me()?.id ?? 'neutral';

  protected readonly time = time;
  protected readonly friendlyDay = friendlyDay;
  protected readonly capital = capital;
  protected readonly humanise = humanise;
  protected readonly label = patientLabel;
  protected readonly steps = STEPS;
  protected readonly qualities = [
    { value: 'GOOD', label: 'Bonne' },
    { value: 'FAIR', label: 'Moyenne' },
    { value: 'POOR', label: 'Mauvaise' },
  ];

  protected readonly sessions = signal<TherapySession[]>([]);
  protected readonly outstanding = signal<WrapUp[]>([]);
  protected readonly loading = signal(true);
  protected readonly busyId = signal<string | null>(null);
  protected readonly room = signal<{ session: TherapySession; join: Join } | null>(null);
  protected readonly quality = signal<string | null>(null);
  protected readonly muted = signal(false);
  protected readonly camOff = signal(false);
  protected readonly talking = signal(true);
  protected readonly ending = signal<TherapySession | null>(null);
  protected readonly wrapping = signal<WrapUp | null>(null);
  protected readonly saving = signal<'summary' | 'note' | 'finish' | null>(null);
  protected readonly assignFor = signal<string | null>(null);
  private readonly now = signal(Date.now());
  private joinedAt = 0;
  protected summary = '';
  protected note = '';
  protected draft = '';

  protected readonly current = computed(() =>
    this.sessions()
      .filter((s) => OPEN.has(s.status) && new Date(s.scheduledEnd).getTime() > this.now() - 3_600_000 && new Date(s.scheduledStart).getTime() - this.now() < 36 * 3_600_000)
      .sort((a, b) => a.scheduledStart.localeCompare(b.scheduledStart))
      .slice(0, 3),
  );

  protected readonly earlier = computed(() =>
    this.sessions()
      .filter((s) => s.status === 'ENDED')
      .sort((a, b) => b.scheduledStart.localeCompare(a.scheduledStart))
      .slice(0, 30),
  );

  protected readonly elapsed = computed(() => {
    const s = Math.max(0, Math.floor((this.now() - this.joinedAt) / 1000));
    return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  });

  constructor() {
    this.load();
    const timer = setInterval(() => {
      this.now.set(Date.now());
      if (this.room()) this.talking.set(Math.random() > 0.35);
    }, 1000);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }

  private load(): void {
    this.api.get<TherapySession[]>('/sessions').subscribe({
      next: (list) => {
        this.sessions.set(list);
        this.loading.set(false);
      },
      error: (e) => {
        this.loading.set(false);
        this.toasts.error(describe(e));
      },
    });
    this.api.get<WrapUp[]>('/sessions/wrap-ups/outstanding').subscribe({ next: (l) => this.outstanding.set(l), error: () => {} });
  }

  protected first(patientId: string): string {
    return patientLabel(patientId).split(' ')[0];
  }

  protected minutes(seconds: number): number {
    return Math.max(1, Math.round(seconds / 60));
  }

  /** The room opens 15 minutes before the start; the server has the final word. */
  protected joinable(s: TherapySession): boolean {
    return new Date(s.scheduledStart).getTime() - this.now() <= 15 * 60_000;
  }

  protected untilLabel(s: TherapySession): string {
    const ms = new Date(s.scheduledStart).getTime() - this.now();
    if (ms <= 0) return 'La séance a commencé.';
    const m = Math.round(ms / 60_000);
    if (m < 60) return `Commence dans ${m} min${m <= 15 ? ' — la salle est ouverte.' : '.'}`;
    const h = Math.round(m / 60);
    return `Commence dans ${h} h. La salle ouvrira quinze minutes avant.`;
  }

  protected sessionPatient(sessionId: string): string {
    return this.sessions().find((x) => x.sessionId === sessionId)?.patientId ?? '';
  }

  protected sessionLabel(sessionId: string): string {
    const s = this.sessions().find((x) => x.sessionId === sessionId);
    return s ? `${patientLabel(s.patientId)} · ${capital(friendlyDay(s.scheduledStart))} ${time(s.scheduledStart)}` : 'Séance';
  }

  protected isOutstanding(sessionId: string): boolean {
    return this.outstanding().some((w) => w.sessionId === sessionId);
  }

  protected doneCount(w: WrapUp): number {
    return STEPS.filter((s) => s.done(w)).length;
  }

  protected join(s: TherapySession): void {
    this.busyId.set(s.sessionId);
    this.api.post<Join>(`/sessions/${s.sessionId}/join`).subscribe({
      next: (join) => {
        this.busyId.set(null);
        this.quality.set(null);
        this.joinedAt = Date.now();
        this.room.set({ session: { ...s, status: join.status }, join });
        this.replace({ ...s, status: join.status });
      },
      error: (e) => {
        this.busyId.set(null);
        this.toasts.error(e instanceof ApiError && e.code === 'outside-join-window' ? 'La salle n’est pas encore ouverte : elle ouvre quinze minutes avant.' : describe(e));
      },
    });
  }

  protected report(s: TherapySession, quality: string): void {
    this.quality.set(quality);
    this.api.post(`/sessions/${s.sessionId}/quality`, { quality }).subscribe({ error: () => {} });
  }

  protected leave(s: TherapySession): void {
    this.room.set(null);
    this.toasts.info('Vous avez quitté la salle. Elle reste ouverte : vous pouvez y revenir.');
    void s;
  }

  protected end(s: TherapySession): void {
    this.busyId.set(s.sessionId);
    this.api.post<TherapySession>(`/sessions/${s.sessionId}/end`).subscribe({
      next: (updated) => {
        this.busyId.set(null);
        this.ending.set(null);
        this.room.set(null);
        this.replace({ ...updated, status: 'ENDED' });
        this.toasts.success('Séance terminée.');
        const draft = this.draft;
        this.openWrapUp(s.sessionId, draft);
        this.draft = '';
        this.api.get<WrapUp[]>('/sessions/wrap-ups/outstanding').subscribe({ next: (l) => this.outstanding.set(l), error: () => {} });
      },
      error: (e) => {
        this.busyId.set(null);
        this.toasts.error(describe(e));
      },
    });
  }

  protected openWrapUp(sessionId: string, draft = ''): void {
    this.summary = draft;
    this.note = '';
    this.api.get<WrapUp>(`/sessions/${sessionId}/wrap-up`).subscribe({ next: (w) => this.wrapping.set(w), error: (e) => this.toasts.error(describe(e)) });
    this.api.get<{ content: string }>(`/sessions/${sessionId}/summary`).subscribe({ next: (s) => s.content && (this.summary = s.content), error: () => {} });
    window.scrollTo({ top: 0 });
  }

  protected closeWrapUp(): void {
    this.wrapping.set(null);
  }

  protected tick(w: WrapUp, step: Step): void {
    this.api.post<WrapUp>(`/sessions/${w.sessionId}/wrap-up/steps`, { step }).subscribe({ next: (u) => this.updateWrapUp(u), error: (e) => this.toasts.error(describe(e)) });
  }

  protected onAssigned(): void {
    const w = this.wrapping();
    this.assignFor.set(null);
    if (w) this.tick(w, 'WORKSHEET');
  }

  protected saveSummary(w: WrapUp): void {
    this.saving.set('summary');
    this.api.put(`/sessions/${w.sessionId}/summary`, { content: this.summary.trim() }).subscribe({
      next: () => {
        this.saving.set(null);
        this.toasts.success('Résumé envoyé. Le patient peut le lire.');
        this.updateWrapUp({ ...w, summaryWritten: true, remainingSteps: w.remainingSteps.filter((s) => s !== 'SUMMARY') });
      },
      error: (e) => {
        this.saving.set(null);
        this.toasts.error(describe(e));
      },
    });
  }

  protected saveNote(w: WrapUp): void {
    const patientId = this.sessionPatient(w.sessionId);
    if (!patientId) return;
    this.saving.set('note');
    this.api.post(`/clinical/patients/${patientId}/notes`, { content: this.note.trim(), sessionId: w.sessionId }).subscribe({
      next: () => {
        this.saving.set(null);
        this.note = '';
        this.toasts.success('Note privée enregistrée.');
        this.updateWrapUp({ ...w, privateNoteWritten: true, remainingSteps: w.remainingSteps.filter((s) => s !== 'PRIVATE_NOTE') });
      },
      error: (e) => {
        this.saving.set(null);
        this.toasts.error(describe(e));
      },
    });
  }

  protected finish(w: WrapUp): void {
    this.saving.set('finish');
    this.api.post<WrapUp>(`/sessions/${w.sessionId}/wrap-up/finish`).subscribe({
      next: () => {
        this.saving.set(null);
        this.wrapping.set(null);
        this.outstanding.update((list) => list.filter((x) => x.sessionId !== w.sessionId));
        this.toasts.success('Compte rendu clos.');
      },
      error: (e) => {
        this.saving.set(null);
        this.toasts.error(describe(e));
      },
    });
  }

  private updateWrapUp(w: WrapUp): void {
    this.wrapping.set(w);
    this.outstanding.update((list) => list.map((x) => (x.sessionId === w.sessionId ? w : x)));
  }

  private replace(u: TherapySession): void {
    this.sessions.update((list) => list.map((s) => (s.sessionId === u.sessionId ? u : s)));
  }
}
