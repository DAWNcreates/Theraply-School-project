import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Api, describe } from '../../core/api';
import { Auth } from '../../core/auth';
import { capital, friendlyDay, humanise, isoDayOffset, patientLabel, time } from '../../core/format';
import type { Appointment, Slot } from '../../core/models';
import { Toasts } from '../../core/toast';
import { Avatar } from '../../ui/avatar';
import { Button } from '../../ui/button';
import { Dialog } from '../../ui/dialog';
import { Field } from '../../ui/field';
import { Icon } from '../../ui/icon';
import { Reveal } from '../../ui/motion';
import { Badge, Card, CardHead } from '../../ui/surfaces';

interface Rule {
  dayOfWeek: string;
  startLocalTime: string;
  endLocalTime: string;
}

interface Block {
  id: string;
  startsAt: string;
  endsAt: string;
  kind: 'BLOCK' | 'EXTRA';
  note?: string;
}

const LIVE = new Set(['REQUESTED', 'CONFIRMED']);
const H0 = 8, H1 = 20, ROW = 52;
const DAYS = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'];

/**
 * L'agenda.
 *
 * <p>Une semaine visible d'un coup : les heures ouvertes à la réservation sont teintées, les séances
 * posées dessus, les indisponibilités hachurées, et une ligne marque l'instant présent. Les demandes
 * à confirmer et les séances passées dont il faut indiquer l'issue sont listées à côté — ce sont les
 * deux choses qui attendent une décision. Maquette : remplace trois listes en anglais.
 */
@Component({
  selector: 'app-schedule',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, Avatar, Button, Dialog, Field, Icon, Reveal, Badge, Card, CardHead],
  template: `
    <div class="page wide">
      <header class="page-head" appReveal>
        <div>
          <span class="eyebrow-row">Suivi</span>
          <h1>Agenda</h1>
          <p>{{ weekLabel() }} · {{ weekCount() }} séance{{ weekCount() > 1 ? 's' : '' }} cette semaine.</p>
        </div>
        <div class="weeknav">
          <button type="button" (click)="shift(-1)" aria-label="Semaine précédente"><app-icon name="ChevronLeft" [size]="18" /></button>
          <button type="button" class="today" (click)="week.set(0)" [class.on]="week() === 0">Cette semaine</button>
          <button type="button" (click)="shift(1)" aria-label="Semaine suivante"><app-icon name="ChevronRight" [size]="18" /></button>
        </div>
      </header>

      <div class="layout">
        <section class="cal" appReveal="1" data-note="schedule.week">
          <div class="cal-head">
            <span></span>
            @for (d of days(); track d.iso) {
              <span class="dh" [class.today]="d.today"><b>{{ d.num }}</b> {{ d.name }}</span>
            }
          </div>
          <div class="cal-body" [style.height.px]="(H1 - H0) * ROW">
            <div class="hours">@for (h of hours; track h) { <span [style.top.px]="(h - H0) * ROW">{{ h }} h</span> }</div>
            @for (d of days(); track d.iso; let di = $index) {
              <div class="col" [class.today]="d.today">
                @for (h of hours; track h) { <i class="line" [style.top.px]="(h - H0) * ROW"></i> }
                @for (r of d.open; track $index) { <span class="open" [style.top.px]="r.top" [style.height.px]="r.height"></span> }
                @for (b of d.blocks; track b.id) { <span class="blocked" [style.top.px]="b.top" [style.height.px]="b.height" [title]="b.note ?? 'Indisponible'"><span>{{ b.note ?? 'Indisponible' }}</span></span> }
                @for (a of d.items; track a.appointmentId; let i = $index) {
                  <button type="button" class="appt" [attr.data-status]="a.status" [class.past]="isPast(a)" [style.top.px]="top(a.startsAt)" [style.height.px]="height(a)" [style.--i]="di * 2 + i" (click)="selected.set(a)">
                    <app-avatar [who]="a.patientId" [size]="22" />
                    <span class="who">{{ first(a.patientId) }}</span>
                    <span class="when">{{ time(a.startsAt) }} · {{ humanise(a.format) }}</span>
                  </button>
                }
                @if (d.today && nowTop() !== null) { <i class="now" [style.top.px]="nowTop()"><b></b></i> }
              </div>
            }
          </div>
          <div class="legend caption">
            <span><i class="lg open"></i> Ouvert à la réservation</span>
            <span><i class="lg conf"></i> Confirmée</span>
            <span><i class="lg req"></i> Demande à confirmer</span>
            <span><i class="lg blk"></i> Indisponible</span>
          </div>
        </section>

        <aside class="side">
          <app-card appReveal="2" data-note="schedule.requests">
            <app-card-head title="Demandes" icon="Inbox" [subtitle]="requests().length ? 'Une réponse rapide rassure.' : 'Aucune demande en attente.'" />
            <ul class="reqs">
              @for (a of requests(); track a.appointmentId) {
                <li class="req-item">
                  <div class="row"><app-avatar [who]="a.patientId" [size]="36" /><div class="grow"><p class="strong small">{{ label(a.patientId) }}</p><p class="caption">{{ capital(friendlyDay(a.startsAt)) }} à {{ time(a.startsAt) }} · {{ humanise(a.format) }}</p></div></div>
                  <div class="row req-actions">
                    <app-button size="sm" variant="primary" icon="Check" [busy]="busyId() === a.appointmentId" (click)="confirm(a)">Accepter</app-button>
                    <app-button size="sm" variant="quiet" (click)="cancelling.set(a)">Décliner</app-button>
                  </div>
                </li>
              }
            </ul>
          </app-card>
          @if (needsOutcome().length) {
            <app-card appReveal="3">
              <app-card-head title="Issue à indiquer" icon="ClipboardCheck" subtitle="La séance a-t-elle eu lieu ?" />
              <ul class="reqs">
                @for (a of needsOutcome(); track a.appointmentId) {
                  <li class="req-item">
                    <p class="small"><b>{{ label(a.patientId) }}</b> · {{ capital(friendlyDay(a.startsAt)) }} {{ time(a.startsAt) }}</p>
                    <div class="row req-actions">
                      <app-button size="sm" variant="secondary" icon="Check" (click)="outcome(a, 'COMPLETED')">Tenue</app-button>
                      <app-button size="sm" variant="quiet" icon="UserX" (click)="outcome(a, 'NO_SHOW')">Absent·e</app-button>
                    </div>
                  </li>
                }
              </ul>
            </app-card>
          }
          <app-card appReveal="4">
            <app-card-head title="Abonnement d’agenda" icon="RefreshCw" subtitle="Vos séances dans Outlook ou Google Agenda, avec les initiales seulement." />
            @if (feedUrl(); as url) {
              <code class="feed mono">{{ url }}</code>
              <div class="row"><app-button size="sm" variant="secondary" icon="Copy" (click)="copyFeed()">Copier</app-button><app-button size="sm" variant="danger-quiet" (click)="revokeFeed()">Révoquer</app-button></div>
            } @else {
              <app-button size="sm" variant="secondary" icon="Link" [busy]="feedBusy()" (click)="issueFeed()">Créer le lien</app-button>
            }
          </app-card>
        </aside>
      </div>
    </div>

    @if (selected(); as a) {
      <app-dialog [title]="label(a.patientId)" [subtitle]="capital(friendlyDay(a.startsAt)) + ' · ' + time(a.startsAt) + '–' + time(a.endsAt)" (dismissed)="selected.set(null)">
        <div class="detail">
          <app-avatar [who]="a.patientId" [size]="64" />
          <dl>
            <div><dt>Format</dt><dd>{{ humanise(a.format) }}</dd></div>
            <div><dt>État</dt><dd><app-badge [tone]="a.status === 'CONFIRMED' ? 'accent' : a.status === 'REQUESTED' ? 'caution' : 'neutral'">{{ humanise(a.status) }}</app-badge></dd></div>
            <div><dt>Déplacements</dt><dd>{{ a.rescheduleCount ?? 0 }} sur 3</dd></div>
          </dl>
        </div>
        <div footer>
          <app-button variant="quiet" [routerLink]="['/therapist/patients', a.patientId]" (click)="selected.set(null)">Ouvrir le dossier</app-button>
          @if (!isPast(a) && a.status === 'CONFIRMED') {
            <app-button variant="secondary" icon="CalendarClock" (click)="startReschedule(a)">Déplacer</app-button>
            <app-button variant="danger-quiet" (click)="cancelling.set(a); selected.set(null)">Annuler</app-button>
          }
        </div>
      </app-dialog>
    }

    @if (moving(); as a) {
      <app-dialog [title]="'Déplacer la séance de ' + first(a.patientId)" subtitle="Le patient est prévenu automatiquement. Les heures sont dans votre fuseau." (dismissed)="moving.set(null)">
        @if (slotsLoading()) { <p class="muted">Recherche des créneaux…</p> }
        <div class="slot-days">
          @for (g of slotDays(); track g.key) {
            <div><p class="caption strong">{{ g.label }}</p><div class="slots">@for (s of g.items; track s.startsAt) { <button type="button" [class.on]="chosenSlot() === s.startsAt" (click)="chosenSlot.set(s.startsAt)">{{ time(s.startsAt) }}</button> }</div></div>
          } @empty { @if (!slotsLoading()) { <p class="muted">Aucun créneau libre sur deux semaines.</p> } }
        </div>
        <div footer>
          <app-button variant="quiet" (click)="moving.set(null)">Annuler</app-button>
          <app-button variant="primary" [busy]="busyId() === a.appointmentId" [disabled]="!chosenSlot()" (click)="reschedule(a)">Déplacer ici</app-button>
        </div>
      </app-dialog>
    }

    @if (cancelling(); as a) {
      <app-dialog [title]="a.status === 'REQUESTED' ? 'Décliner la demande ?' : 'Annuler la séance ?'" [subtitle]="label(a.patientId) + ' · ' + capital(friendlyDay(a.startsAt)) + ' ' + time(a.startsAt)" (dismissed)="cancelling.set(null)">
        <app-field label="Un mot pour le patient" hint="Il le lira. Restez bref et bienveillant." [optional]="true">
          <textarea name="reason" rows="3" [(ngModel)]="reason" placeholder="Je suis indisponible ce jour-là ; pouvez-vous choisir un autre créneau ?"></textarea>
        </app-field>
        <div footer>
          <app-button variant="quiet" (click)="cancelling.set(null)">Retour</app-button>
          <app-button variant="danger" [busy]="busyId() === a.appointmentId" (click)="cancel(a)">{{ a.status === 'REQUESTED' ? 'Décliner' : 'Annuler la séance' }}</app-button>
        </div>
      </app-dialog>
    }
  `,
  styles: `
    .wide { max-width: 1320px; }
    .weeknav { display: inline-flex; gap: 4px; padding: 4px; border-radius: 14px; background: var(--surface-sunken); }
    .weeknav button { border: 0; background: none; height: 36px; min-width: 36px; border-radius: 10px; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; font-weight: 650; color: var(--ink-secondary); padding: 0 10px; }
    .weeknav button:hover { background: var(--surface); }
    .weeknav .today.on { background: var(--surface); color: var(--accent-ink); box-shadow: var(--shadow-sm); }
    .layout { display: grid; grid-template-columns: minmax(0, 1fr) 320px; gap: var(--s-6); align-items: start; }
    .cal { background: var(--surface); border: 1px solid var(--line); border-radius: 24px; box-shadow: var(--shadow-md); padding: var(--s-4); overflow-x: auto; }
    .cal-head, .cal-body { display: grid; grid-template-columns: 52px repeat(7, minmax(96px, 1fr)); min-width: 760px; }
    .cal-head { padding-bottom: 10px; }
    .dh { text-align: center; font-size: 12.5px; color: var(--ink-tertiary); font-weight: 600; text-transform: capitalize; }
    .dh b { display: block; font-size: 22px; color: var(--ink); line-height: 1.1; }
    .dh.today b { width: 38px; height: 38px; border-radius: 50%; margin: 0 auto 2px; display: grid; place-items: center; background: var(--grad); color: #fff; font-size: 18px; }
    .cal-body { position: relative; }
    .hours { position: relative; }
    .hours span { position: absolute; right: 8px; transform: translateY(-50%); font-size: 11px; color: var(--ink-tertiary); font-variant-numeric: tabular-nums; }
    .col { position: relative; border-left: 1px solid var(--line); }
    .col.today { background: color-mix(in srgb, var(--accent) 4%, transparent); }
    .line { position: absolute; left: 0; right: 0; height: 1px; background: var(--line); opacity: .7; }
    .open { position: absolute; left: 3px; right: 3px; border-radius: 8px; background: repeating-linear-gradient(0deg, color-mix(in srgb, var(--positive) 10%, transparent) 0 2px, transparent 2px 6px); border-left: 3px solid color-mix(in srgb, var(--positive) 45%, transparent); }
    .blocked { position: absolute; left: 3px; right: 3px; border-radius: 8px; background: repeating-linear-gradient(135deg, var(--surface-sunken) 0 6px, var(--bg-sunken) 6px 12px); border: 1px dashed var(--line-strong); display: grid; place-items: center; overflow: hidden; }
    .blocked span { font-size: 11px; color: var(--ink-tertiary); writing-mode: vertical-rl; transform: rotate(180deg); padding: 8px 0; }
    .appt { position: absolute; left: 5px; right: 5px; z-index: 2; display: grid; grid-template-columns: auto 1fr; grid-template-rows: auto auto; column-gap: 6px; align-content: start; text-align: left; padding: 5px 7px; border-radius: 10px; border: 0; cursor: pointer; color: #fff; background: var(--grad); box-shadow: 0 6px 14px rgba(126, 87, 194, .3); overflow: hidden; animation: drop-in .5s var(--ease-spring) calc(var(--i) * 50ms) both; transition: transform .25s var(--ease-spring), box-shadow var(--base); }
    .appt:hover { transform: scale(1.04); z-index: 3; box-shadow: 0 10px 22px rgba(126, 87, 194, .4); }
    .appt[data-status='REQUESTED'] { background: repeating-linear-gradient(135deg, #fff3dc 0 8px, #ffe9c2 8px 16px); color: #7a5310; border: 1.5px dashed #e0a440; box-shadow: none; }
    .appt.past { opacity: .5; filter: saturate(.5); }
    .appt app-avatar { grid-row: span 2; }
    .who { font-size: 12.5px; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .when { font-size: 11px; opacity: .85; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    @keyframes drop-in { from { opacity: 0; transform: translateY(-8px) scale(.9); } }
    .now { position: absolute; left: -1px; right: 0; height: 2px; background: #e5485d; z-index: 4; }
    .now b { position: absolute; left: -5px; top: -4px; width: 10px; height: 10px; border-radius: 50%; background: #e5485d; animation: breathe 2s infinite; }
    .legend { display: flex; flex-wrap: wrap; gap: 14px; margin-top: var(--s-3); padding-left: 52px; }
    .legend span { display: inline-flex; align-items: center; gap: 6px; }
    .lg { width: 14px; height: 10px; border-radius: 3px; display: inline-block; }
    .lg.open { background: color-mix(in srgb, var(--positive) 22%, transparent); border-left: 3px solid var(--positive); }
    .lg.conf { background: var(--grad); }
    .lg.req { background: #ffe9c2; border: 1px dashed #e0a440; }
    .lg.blk { background: repeating-linear-gradient(135deg, var(--line-strong) 0 2px, transparent 2px 4px); }
    .side { display: grid; gap: var(--s-5); }
    .reqs { display: grid; gap: 10px; }
    .req-item { display: grid; gap: 8px; padding: 12px; border-radius: 16px; background: var(--bg-sunken); animation: rise .4s var(--ease-out); }
    .req-actions { gap: 6px; }
    .feed { display: block; padding: 8px 10px; border-radius: 10px; background: var(--bg-sunken); margin-bottom: 8px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .detail { display: flex; gap: 16px; align-items: center; }
    .detail dl { display: grid; gap: 6px; margin: 0; }
    .detail dl div { display: flex; gap: 10px; }
    .detail dt { width: 100px; color: var(--ink-tertiary); font-size: 13px; }
    .detail dd { margin: 0; font-weight: 600; }
    .slot-days { display: grid; gap: 12px; }
    .slots { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 6px; }
    .slots button { height: 36px; min-width: 76px; border-radius: 10px; border: 1.5px solid var(--line-strong); background: var(--surface); font-weight: 650; cursor: pointer; }
    .slots button.on { background: var(--accent); border-color: var(--accent); color: #fff; }
    @media (max-width: 1180px) { .layout { grid-template-columns: 1fr; } }
  `,
})
export class Schedule {
  private readonly api = inject(Api);
  private readonly auth = inject(Auth);
  private readonly toasts = inject(Toasts);

  protected readonly time = time;
  protected readonly friendlyDay = friendlyDay;
  protected readonly capital = capital;
  protected readonly humanise = humanise;
  protected readonly label = patientLabel;
  protected readonly H0 = H0;
  protected readonly H1 = H1;
  protected readonly ROW = ROW;
  protected readonly hours = Array.from({ length: H1 - H0 + 1 }, (_, i) => H0 + i);

  protected readonly appointments = signal<Appointment[]>([]);
  protected readonly rules = signal<Rule[]>([]);
  protected readonly exceptions = signal<Block[]>([]);
  protected readonly week = signal(0);
  protected readonly busyId = signal<string | null>(null);
  protected readonly selected = signal<Appointment | null>(null);
  protected readonly cancelling = signal<Appointment | null>(null);
  protected readonly moving = signal<Appointment | null>(null);
  protected readonly slots = signal<Slot[]>([]);
  protected readonly slotsLoading = signal(false);
  protected readonly chosenSlot = signal<string | null>(null);
  protected readonly feedUrl = signal<string | null>(null);
  protected readonly feedBusy = signal(false);
  private readonly now = signal(Date.now());
  protected reason = '';

  /** Monday of the displayed week. */
  private readonly monday = computed(() => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7) + this.week() * 7);
    return d;
  });

  protected readonly days = computed(() => {
    const today = new Date().toDateString();
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(this.monday());
      d.setDate(d.getDate() + i);
      const key = d.toDateString();
      const items = this.appointments().filter((a) => new Date(a.startsAt).toDateString() === key && a.status !== 'CANCELLED' && a.status !== 'RESCHEDULED');
      const open = this.rules().filter((r) => r.dayOfWeek === DAYS[i]).map((r) => ({ top: (hm(r.startLocalTime) - H0) * ROW, height: (hm(r.endLocalTime) - hm(r.startLocalTime)) * ROW }));
      const blocks = this.exceptions().filter((b) => b.kind === 'BLOCK' && new Date(b.startsAt).toDateString() === key).map((b) => ({ ...b, top: this.top(b.startsAt), height: Math.max(ROW, (hourOf(b.endsAt) - hourOf(b.startsAt)) * ROW) }));
      return { iso: key, num: d.getDate(), name: new Intl.DateTimeFormat('fr-FR', { weekday: 'short' }).format(d).replace('.', ''), today: key === today, items, open, blocks };
    });
  });

  protected readonly weekLabel = computed(() => {
    const a = this.monday(), b = new Date(a);
    b.setDate(b.getDate() + 6);
    const f = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long' });
    return `Du ${f.format(a)} au ${f.format(b)}`;
  });

  protected readonly weekCount = computed(() => this.days().reduce((n, d) => n + d.items.length, 0));
  protected readonly requests = computed(() => this.appointments().filter((a) => a.status === 'REQUESTED' && new Date(a.startsAt).getTime() > this.now()).sort((a, b) => a.startsAt.localeCompare(b.startsAt)));
  protected readonly needsOutcome = computed(() => this.appointments().filter((a) => LIVE.has(a.status) && new Date(a.endsAt).getTime() <= this.now()).sort((a, b) => b.startsAt.localeCompare(a.startsAt)));
  protected readonly nowTop = computed(() => {
    const h = hourOf(new Date(this.now()).toISOString());
    return h < H0 || h > H1 ? null : (h - H0) * ROW;
  });
  protected readonly slotDays = computed(() => {
    const groups = new Map<string, Slot[]>();
    for (const s of this.slots()) {
      const k = new Date(s.startsAt).toDateString();
      groups.set(k, [...(groups.get(k) ?? []), s]);
    }
    return [...groups.entries()].map(([key, items]) => ({ key, label: capital(friendlyDay(items[0].startsAt)), items }));
  });

  constructor() {
    this.load();
    this.api.get<Rule[]>('/therapists/me/availability').subscribe({ next: (r) => this.rules.set(r), error: () => {} });
    this.api.get<Block[]>('/therapists/me/availability/exceptions').subscribe({ next: (e) => this.exceptions.set(e), error: () => {} });
    const timer = setInterval(() => this.now.set(Date.now()), 60_000);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }

  private load(): void {
    this.api.get<Appointment[]>('/appointments').subscribe({ next: (l) => this.appointments.set(l), error: (e) => this.toasts.error(describe(e)) });
  }

  protected first(patientId: string): string {
    return patientLabel(patientId).split(' ')[0];
  }

  protected shift(n: number): void {
    this.week.update((w) => w + n);
  }

  protected top(iso: string): number {
    return Math.max(0, (hourOf(iso) - H0) * ROW);
  }

  protected height(a: Appointment): number {
    return Math.max(40, (hourOf(a.endsAt) - hourOf(a.startsAt)) * ROW - 3);
  }

  protected isPast(a: Appointment): boolean {
    return new Date(a.endsAt).getTime() < this.now();
  }

  protected confirm(a: Appointment): void {
    this.run(a, this.api.post<Appointment>(`/appointments/${a.appointmentId}/confirm`), `Séance acceptée. ${this.first(a.patientId)} est prévenu·e.`);
  }

  protected cancel(a: Appointment): void {
    this.run(a, this.api.post<Appointment>(`/appointments/${a.appointmentId}/cancel`, { reason: this.reason.trim() || null }), a.status === 'REQUESTED' ? 'Demande déclinée.' : 'Séance annulée.', () => {
      this.cancelling.set(null);
      this.reason = '';
    });
  }

  protected outcome(a: Appointment, outcome: 'COMPLETED' | 'NO_SHOW'): void {
    this.run(a, this.api.post<Appointment>(`/appointments/${a.appointmentId}/outcome`, { outcome }), outcome === 'COMPLETED' ? 'Séance marquée comme tenue.' : 'Absence enregistrée.');
  }

  protected startReschedule(a: Appointment): void {
    this.selected.set(null);
    this.moving.set(a);
    this.chosenSlot.set(null);
    this.slots.set([]);
    this.slotsLoading.set(true);
    this.api.get<Slot[]>(`/therapists/${this.auth.me()?.id}/slots`, { from: isoDayOffset(0), to: isoDayOffset(14), format: a.format }).subscribe({
      next: (s) => {
        this.slots.set(s.filter((x) => new Date(x.startsAt).getTime() > Date.now()));
        this.slotsLoading.set(false);
      },
      error: () => this.slotsLoading.set(false),
    });
  }

  protected reschedule(a: Appointment): void {
    const startsAt = this.chosenSlot();
    if (!startsAt) return;
    this.busyId.set(a.appointmentId);
    this.api.post<Appointment>(`/appointments/${a.appointmentId}/reschedule`, { startsAt }).subscribe({
      next: () => {
        this.busyId.set(null);
        this.moving.set(null);
        this.load();
        this.toasts.success('Séance déplacée. Le patient est prévenu.');
      },
      error: (e) => {
        this.busyId.set(null);
        this.toasts.error(describe(e));
      },
    });
  }

  protected issueFeed(): void {
    this.feedBusy.set(true);
    this.api.post<{ feedUrl: string }>('/me/calendar/feed').subscribe({
      next: (r) => {
        this.feedBusy.set(false);
        this.feedUrl.set(r.feedUrl);
      },
      error: (e) => {
        this.feedBusy.set(false);
        this.toasts.error(describe(e));
      },
    });
  }

  protected copyFeed(): void {
    const url = this.feedUrl();
    if (url) void navigator.clipboard?.writeText(url).then(() => this.toasts.success('Lien copié.'));
  }

  protected revokeFeed(): void {
    this.api.delete('/me/calendar/feed').subscribe({
      next: () => {
        this.feedUrl.set(null);
        this.toasts.success('Le lien d’abonnement ne fonctionne plus.');
      },
      error: (e) => this.toasts.error(describe(e)),
    });
  }

  private run(a: Appointment, call: ReturnType<Api['post']>, message: string, after?: () => void): void {
    this.busyId.set(a.appointmentId);
    call.subscribe({
      next: (updated) => {
        this.busyId.set(null);
        this.appointments.update((list) => list.map((x) => (x.appointmentId === a.appointmentId ? (updated as Appointment) : x)));
        after?.();
        this.toasts.success(message);
      },
      error: (e) => {
        this.busyId.set(null);
        this.toasts.error(describe(e));
      },
    });
  }
}

function hm(text: string): number {
  const [h, m] = text.split(':').map(Number);
  return h + (m || 0) / 60;
}

function hourOf(iso: string): number {
  const d = new Date(iso);
  return d.getHours() + d.getMinutes() / 60;
}
