import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api, describe } from '../../core/api';
import { capital, friendlyDay, humanise, money, time } from '../../core/format';
import type { Appointment, MyCare, Slot, TherapistProfile } from '../../core/models';
import { Toasts } from '../../core/toast';
import { Avatar } from '../../ui/avatar';
import { Button } from '../../ui/button';
import { Confirm } from '../../ui/dialog';
import { Icon } from '../../ui/icon';
import { Reveal, Ripple } from '../../ui/motion';
import { Badge, Card, CardHead, Empty, Skeleton } from '../../ui/surfaces';

const FORMAT_ICON: Record<string, string> = { VIDEO: 'Video', AUDIO: 'Phone', TEXT: 'MessageSquareText', IN_PERSON: 'MapPin' };
const FORMAT_HINT: Record<string, string> = {
  VIDEO: 'Face à face, depuis chez vous.',
  AUDIO: 'La voix seulement — plus simple quand on n’a pas envie d’être vu·e.',
  TEXT: 'Par écrit, en direct, pendant 50 minutes.',
  IN_PERSON: 'Au cabinet.',
};

/**
 * Les rendez-vous : ce qui est prévu, et en prendre un autre.
 *
 * <p>Les créneaux viennent des disponibilités du thérapeute, calculées dans son fuseau et affichées
 * dans celui du patient. L'annulation annonce la règle avant de demander — mieux vaut le savoir que
 * de le découvrir par un refus. Maquette : la réservation n'est plus une longue liste de créneaux
 * dans une fenêtre, mais trois gestes visibles en même temps (format, jour, heure) et un
 * récapitulatif qui se complète au fur et à mesure.
 */
@Component({
  selector: 'app-appointments',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, Avatar, Button, Confirm, Icon, Reveal, Ripple, Badge, Card, CardHead, Empty, Skeleton],
  template: `
    <div class="page">
      <header class="page-head" appReveal>
        <div>
          <span class="eyebrow-row">Mon suivi</span>
          <h1>Rendez-vous</h1>
          <p>Les heures sont affichées dans votre fuseau horaire (Tunis).</p>
        </div>
        @if (!booking()) {
          <app-button variant="primary" icon="CalendarPlus" [disabled]="!therapistId()" (click)="openBooking()">Prendre rendez-vous</app-button>
        }
      </header>

      <!-- ============================================================ booking -->
      @if (booking() || rescheduling()) {
        <section class="booker" data-note="appointments.booking">
          <header class="b-head">
            <div class="row">
              <app-avatar [who]="therapistId()" [size]="48" />
              <div>
                <h2>{{ rescheduling() ? 'Déplacer la séance' : 'Nouvelle séance' }} avec {{ therapist()?.displayName }}</h2>
                <p class="small muted">{{ rescheduling() ? 'Choisissez un autre créneau : l’ancien sera libéré.' : 'Trois choix, et c’est réservé.' }}</p>
              </div>
            </div>
            <button type="button" class="x" (click)="closeBooking()" aria-label="Fermer"><app-icon name="X" [size]="18" /></button>
          </header>

          <div class="b-grid">
            <div class="b-steps">
              @if (!rescheduling()) {
                <div class="b-step">
                  <h3><span class="n">1</span> Le format</h3>
                  <div class="formats">
                    @for (f of formatOptions(); track f.format) {
                      <button type="button" class="fmt" appRipple [class.on]="format() === f.format" (click)="chooseFormat(f.format)" [attr.aria-pressed]="format() === f.format">
                        <span class="fi"><app-icon [name]="icon(f.format)" [size]="20" /></span>
                        <span class="strong">{{ humanise(f.format) }}</span>
                        <span class="caption">{{ hint(f.format) }}</span>
                        <span class="price">{{ money(f.priceMinor, f.currency) }} · {{ f.durationMinutes }} min</span>
                      </button>
                    }
                  </div>
                </div>
              }

              <div class="b-step">
                <h3><span class="n">{{ rescheduling() ? 1 : 2 }}</span> Le jour</h3>
                <div class="days" role="listbox" aria-label="Jours">
                  @for (d of days(); track d.iso; let i = $index) {
                    <button type="button" role="option" class="day" [class.on]="day() === d.iso" [disabled]="!d.count" [attr.aria-selected]="day() === d.iso" (click)="pickDay(d.iso)" [style.--i]="i">
                      <span class="wd">{{ d.weekday }}</span>
                      <span class="dn">{{ d.num }}</span>
                      <span class="mo">{{ d.month }}</span>
                      <span class="pips">@for (p of pips(d.count); track p) { <i></i> }</span>
                    </button>
                  }
                  @if (loadingSlots()) { <div class="days-loading"><app-skeleton [height]="92" /></div> }
                </div>
              </div>

              <div class="b-step">
                <h3><span class="n">{{ rescheduling() ? 2 : 3 }}</span> L’heure</h3>
                @if (!day()) {
                  <p class="caption">Choisissez d’abord un jour.</p>
                } @else {
                  <div class="times">
                    @for (s of slotsOfDay(); track s.startsAt; let i = $index) {
                      <button type="button" class="time" [class.on]="chosen()?.startsAt === s.startsAt" (click)="chosen.set(s)" [style.--i]="i">{{ time(s.startsAt) }}</button>
                    }
                  </div>
                }
              </div>
            </div>

            <aside class="recap" [class.ready]="!!chosen()">
              <p class="eyebrow">Récapitulatif</p>
              <dl>
                <div><dt>Avec</dt><dd>{{ therapist()?.displayName }}</dd></div>
                <div><dt>Format</dt><dd>{{ humanise(format()) }}</dd></div>
                <div><dt>Quand</dt><dd>{{ chosen() ? capital(friendlyDay(chosen()!.startsAt)) + ' à ' + time(chosen()!.startsAt) : '—' }}</dd></div>
                <div><dt>Durée</dt><dd>50 min</dd></div>
                @if (!rescheduling()) { <div><dt>Prix</dt><dd>{{ priceLabel() }}</dd></div> }
              </dl>
              <p class="caption policy"><app-icon name="Info" [size]="13" /> Annulation ou déplacement gratuits jusqu’à 24 h avant.</p>
              <app-button variant="primary" size="lg" [block]="true" icon="Check" [busy]="saving()" [disabled]="!chosen()" (click)="rescheduling() ? reschedule() : book()">
                {{ rescheduling() ? 'Déplacer ici' : 'Réserver ce créneau' }}
              </app-button>
            </aside>
          </div>
        </section>
      }

      <!-- ============================================================ upcoming -->
      @if (loading()) {
        <div class="stack"><app-skeleton [height]="120" /><app-skeleton [height]="120" /></div>
      } @else {
        <h2 class="sec" appReveal>À venir</h2>
        @if (!upcoming().length) {
          <app-card appReveal><app-empty icon="CalendarDays" title="Aucune séance prévue" hint="Réservez un créneau : il apparaîtra ici, avec un rappel la veille." /></app-card>
        }
        <div class="tickets" data-note="appointments.ticket">
          @for (a of upcoming(); track a.appointmentId; let i = $index) {
            <article class="ticket" [appReveal]="i + 1" [class.soon]="isSoon(a)">
              <div class="stub">
                <span class="wd">{{ weekday(a.startsAt) }}</span>
                <span class="dn">{{ dayNum(a.startsAt) }}</span>
                <span class="mo">{{ month(a.startsAt) }}</span>
              </div>
              <div class="t-body">
                <div class="row-between wrap">
                  <div class="row">
                    <span class="hour">{{ time(a.startsAt) }}</span>
                    <span class="chip-soft"><app-icon [name]="icon(a.format)" [size]="13" /> {{ humanise(a.format) }}</span>
                    <app-badge [tone]="tone(a.status)">{{ humanise(a.status) }}</app-badge>
                  </div>
                  <span class="caption">{{ until(a.startsAt) }}</span>
                </div>
                <div class="row who">
                  <app-avatar [who]="a.therapistId" [size]="32" />
                  <span class="small">{{ therapist()?.displayName }} · {{ lengthOf(a) }}</span>
                </div>
                <div class="row wrap acts">
                  @if (a.status === 'CONFIRMED' && a.format !== 'TEXT') {
                    @if (isSoon(a)) {
                      <app-button size="sm" variant="primary" [icon]="a.format === 'AUDIO' ? 'Phone' : 'Video'" [routerLink]="['/app/session', a.appointmentId]">Rejoindre</app-button>
                    } @else {
                      <app-button size="sm" variant="tinted" icon="DoorOpen" [routerLink]="['/app/session', a.appointmentId]">Salle d’attente</app-button>
                    }
                  }
                  @if (a.status === 'REQUESTED') {
                    <span class="small muted"><span class="live-dot pending"></span> En attente de la réponse de {{ firstName() }}</span>
                  }
                  <app-button size="sm" variant="secondary" icon="CalendarClock" [disabled]="(a.rescheduleCount ?? 0) >= 3" (click)="openReschedule(a)">Déplacer</app-button>
                  <app-button size="sm" variant="quiet" icon="CalendarPlus" (click)="downloadIcs(a)">Ajouter à mon agenda</app-button>
                  <span class="grow"></span>
                  <app-button size="sm" variant="danger-quiet" icon="X" (click)="cancelling.set(a)">Annuler</app-button>
                </div>
              </div>
            </article>
          }
        </div>

        <div class="lower">
          <app-card appReveal>
            <app-card-head title="Séances passées" icon="History" subtitle="Avec le résumé que votre thérapeute a écrit pour vous." />
            <ul class="past">
              @for (a of past(); track a.appointmentId) {
                <li>
                  <div class="p-line">
                    <span class="pd">{{ shortDate(a.startsAt) }}</span>
                    <span class="grow small">{{ humanise(a.format) }} · {{ time(a.startsAt) }}</span>
                    <app-badge [tone]="tone(a.status)">{{ humanise(a.status) }}</app-badge>
                  </div>
                  @if (summaries()[a.appointmentId]; as text) {
                    <div class="said">
                      <app-avatar [who]="a.therapistId" [size]="28" />
                      <p><span class="caption">Le mot de {{ firstName() }}</span>{{ text }}</p>
                    </div>
                  } @else if (a.status === 'COMPLETED') {
                    <p class="caption pending-sum">Le résumé n’est pas encore arrivé.</p>
                  }
                </li>
              } @empty {
                <li class="caption">Pas encore de séance passée.</li>
              }
            </ul>
          </app-card>
          <app-card appReveal="1" [accent]="true">
            <app-card-head title="Synchroniser mon agenda" icon="RefreshCw" subtitle="Vos séances apparaissent dans Google Agenda, Outlook ou l’agenda du téléphone, sans le nom du thérapeute ni le motif." />
            @if (feedUrl(); as url) {
              <div class="feed"><code class="mono truncate">{{ url }}</code><app-button size="sm" variant="secondary" icon="Copy" (click)="copy(url)">Copier</app-button></div>
            } @else {
              <app-button variant="secondary" icon="Link" (click)="calendarFeed()">Créer un lien d’abonnement</app-button>
            }
          </app-card>
        </div>
      }
    </div>

    @if (cancelling(); as a) {
      <app-confirm title="Annuler cette séance ?" [message]="capital(friendlyDay(a.startsAt)) + ' à ' + time(a.startsAt) + ', avec ' + (therapist()?.displayName ?? 'votre thérapeute') + '.'"
        [consequence]="lateCancel(a) ? 'Moins de 24 h avant la séance : elle reste due selon la règle du cabinet. Si c’est une urgence, écrivez à ' + firstName() + '.' : 'Plus de 24 h avant : l’annulation est gratuite et le créneau est libéré.'"
        confirmLabel="Annuler la séance" [busy]="saving()" (confirmed)="cancel(a)" (cancelled)="cancelling.set(null)" />
    }
  `,
  styles: `
    .sec { font-size: 20px; margin: var(--s-2) 0 var(--s-4); }
    .booker { position: relative; margin-bottom: var(--s-8); padding: var(--s-6); border-radius: 28px; background: var(--surface); border: 1px solid var(--accent-line); box-shadow: var(--shadow-lg); animation: drop .6s var(--ease-out) both; overflow: hidden; }
    .booker::before { content: ''; position: absolute; inset: 0 0 auto 0; height: 5px; background: var(--grad); }
    @keyframes drop { from { opacity: 0; transform: translateY(-14px) scale(.98); } }
    .b-head { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: var(--s-5); }
    .b-head h2 { font-size: 20px; }
    .x { width: 38px; height: 38px; border-radius: 50%; border: 0; background: var(--surface-sunken); cursor: pointer; display: grid; place-items: center; color: var(--ink-secondary); transition: transform .3s var(--ease-spring); }
    .x:hover { transform: rotate(90deg); }
    .b-grid { display: grid; grid-template-columns: minmax(0, 1fr) 300px; gap: var(--s-6); }
    .b-steps { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--s-6); min-width: 0; }
    .b-step { min-width: 0; }
    .b-step h3 { display: flex; align-items: center; gap: 10px; font-size: 15px; margin-bottom: var(--s-3); }
    .n { width: 26px; height: 26px; border-radius: 50%; background: var(--grad); color: #fff; display: grid; place-items: center; font-size: 13px; }
    .formats { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: var(--s-3); }
    .fmt { display: grid; gap: 4px; text-align: left; padding: var(--s-4); border-radius: 18px; border: 2px solid var(--line); background: var(--surface); cursor: pointer; transition: all .3s var(--ease); }
    .fmt:hover { border-color: var(--accent-line); transform: translateY(-2px); }
    .fmt.on { border-color: var(--accent); background: var(--grad-soft); box-shadow: var(--shadow-md); }
    .fi { width: 40px; height: 40px; border-radius: 13px; background: var(--accent-tint); color: var(--accent-ink); display: grid; place-items: center; margin-bottom: 4px; transition: all .3s; }
    .fmt.on .fi { background: var(--grad); color: #fff; }
    .price { font-size: 12.5px; font-weight: 700; color: var(--accent-ink); margin-top: 4px; }
    .days { position: relative; display: flex; gap: 8px; overflow-x: auto; padding: 4px 2px 10px; scroll-snap-type: x mandatory; }
    .day { scroll-snap-align: start; flex: none; width: 74px; display: grid; justify-items: center; gap: 1px; padding: 10px 0; border-radius: 18px; border: 2px solid var(--line); background: var(--surface); cursor: pointer; transition: all .3s var(--ease-spring); animation: pop .5s var(--ease-spring) calc(var(--i) * 30ms) both; }
    .day:hover:not(:disabled) { border-color: var(--accent-line); transform: translateY(-3px); }
    .day:disabled { opacity: .38; cursor: not-allowed; background: var(--bg-sunken); }
    .day.on { border-color: transparent; background: var(--grad); color: #fff; transform: translateY(-3px) scale(1.04); box-shadow: var(--shadow-glow); }
    .wd, .mo { font-size: 11.5px; font-weight: 650; text-transform: uppercase; letter-spacing: .04em; opacity: .75; }
    .dn { font-size: 24px; font-weight: 700; line-height: 1.1; }
    .pips { display: flex; gap: 3px; height: 6px; margin-top: 4px; }
    .pips i { width: 5px; height: 5px; border-radius: 50%; background: var(--accent); }
    .day.on .pips i { background: #fff; }
    .days-loading { position: absolute; inset: 4px 2px 10px; }
    @keyframes pop { from { opacity: 0; transform: scale(.8); } }
    .times { display: flex; flex-wrap: wrap; gap: 8px; }
    .time { height: 42px; min-width: 92px; border-radius: 13px; border: 1.5px solid var(--line-strong); background: var(--surface); font-weight: 650; font-variant-numeric: tabular-nums; cursor: pointer; transition: all .25s var(--ease-spring); animation: pop .4s var(--ease-spring) calc(var(--i) * 40ms) both; }
    .time:hover { border-color: var(--accent); color: var(--accent-ink); }
    .time.on { background: var(--accent); border-color: var(--accent); color: #fff; transform: scale(1.06); }
    .recap { align-self: start; position: sticky; top: 90px; display: grid; gap: var(--s-3); padding: var(--s-5); border-radius: 22px; background: var(--bg-sunken); border: 1px dashed var(--line-strong); transition: all .5s var(--ease); }
    .recap.ready { background: var(--grad-soft); border: 1px solid var(--accent-line); box-shadow: var(--shadow-md); }
    dl { display: grid; gap: 8px; margin: 0; }
    dl div { display: flex; justify-content: space-between; gap: 10px; font-size: var(--t-small); }
    dt { color: var(--ink-tertiary); }
    dd { margin: 0; font-weight: 650; text-align: right; }
    .policy { display: flex; gap: 6px; align-items: flex-start; }

    .tickets { display: grid; gap: var(--s-3); margin-bottom: var(--s-8); }
    .ticket { display: flex; border-radius: 22px; background: var(--surface); border: 1px solid var(--line); box-shadow: var(--shadow-sm); overflow: hidden; transition: box-shadow var(--base), transform .35s var(--ease-out); }
    .ticket:hover { box-shadow: var(--shadow-md); transform: translateY(-2px); }
    .ticket.soon { border-color: var(--accent); box-shadow: 0 0 0 4px color-mix(in srgb, var(--accent) 12%, transparent); }
    .stub { position: relative; width: 104px; flex: none; display: grid; justify-items: center; align-content: center; padding: var(--s-4) 0; background: var(--grad); color: #fff; }
    .stub::after { content: ''; position: absolute; right: -1px; top: 10px; bottom: 10px; border-right: 3px dotted var(--surface); }
    .stub .dn { font-size: 36px; }
    .t-body { flex: 1; min-width: 0; display: grid; gap: var(--s-3); padding: var(--s-4) var(--s-5); }
    .hour { font-size: 24px; font-weight: 700; letter-spacing: -0.03em; font-variant-numeric: tabular-nums; }
    .who { gap: 8px; color: var(--ink-secondary); }
    .acts { gap: 6px; }
    .pending { background: var(--sun); display: inline-block; margin-right: 6px; }
    .lower { display: grid; grid-template-columns: 1.3fr 1fr; gap: var(--s-5); align-items: start; }
    .past { display: grid; gap: 4px; }
    .past li { display: grid; gap: 8px; padding: 10px; border-radius: 14px; }
    .past li + li { border-top: 1px solid var(--line); border-radius: 0; }
    .p-line { display: flex; align-items: center; gap: var(--s-3); }
    .said { display: flex; gap: 10px; align-items: flex-start; margin-left: 64px; padding: 10px 12px; border-radius: 14px; background: var(--accent-wash); }
    .said p { display: grid; gap: 2px; font-size: var(--t-small); line-height: 1.55; }
    .pending-sum { margin-left: 64px; }
    @media (max-width: 600px) { .said, .pending-sum { margin-left: 0; } }
    .pd { width: 64px; font-weight: 650; font-size: var(--t-small); color: var(--ink-secondary); }
    .feed { display: flex; gap: 8px; align-items: center; padding: 8px 8px 8px 14px; border-radius: 14px; background: var(--surface); border: 1px solid var(--line); }
    .feed code { flex: 1; }
    @media (max-width: 1000px) { .b-grid, .lower { grid-template-columns: 1fr; } .recap { position: static; } }
    @media (max-width: 600px) { .stub { width: 76px; } }
  `,
})
export class Appointments {
  private readonly api = inject(Api);
  private readonly toasts = inject(Toasts);

  protected readonly humanise = humanise;
  protected readonly friendlyDay = friendlyDay;
  protected readonly time = time;
  protected readonly money = money;
  protected readonly capital = capital;

  protected readonly loading = signal(true);
  protected readonly appointments = signal<Appointment[]>([]);
  protected readonly therapistId = signal<string | null>(null);
  protected readonly therapist = signal<TherapistProfile | null>(null);
  protected readonly slots = signal<Slot[]>([]);
  protected readonly loadingSlots = signal(false);
  protected readonly chosen = signal<Slot | null>(null);
  protected readonly day = signal<string | null>(null);
  protected readonly booking = signal(false);
  protected readonly rescheduling = signal<Appointment | null>(null);
  protected readonly cancelling = signal<Appointment | null>(null);
  protected readonly saving = signal(false);
  protected readonly feedUrl = signal<string | null>(null);
  /** What the therapist wrote after each session, by appointment. */
  protected readonly summaries = signal<Record<string, string>>({});
  protected readonly format = signal('VIDEO');

  protected readonly firstName = computed(() => (this.therapist()?.displayName ?? 'votre thérapeute').split(' ')[0]);

  protected readonly upcoming = computed(() =>
    this.appointments()
      .filter((a) => new Date(a.endsAt).getTime() > Date.now() && !['CANCELLED', 'RESCHEDULED', 'COMPLETED'].includes(a.status))
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt)),
  );

  protected readonly past = computed(() =>
    this.appointments()
      .filter((a) => !this.upcoming().includes(a))
      .sort((a, b) => b.startsAt.localeCompare(a.startsAt))
      .slice(0, 10),
  );

  protected readonly formatOptions = computed(() => {
    const types = this.therapist()?.sessionTypes ?? [];
    return types.length ? types : [{ format: 'VIDEO', durationMinutes: 50, priceMinor: 6000, currency: 'TND' }];
  });

  protected readonly priceLabel = computed(() => {
    const t = this.formatOptions().find((f) => f.format === this.format());
    return t ? money(t.priceMinor, t.currency) : '—';
  });

  /** The next fortnight, one tile per day, with how many slots each holds. */
  protected readonly days = computed(() => {
    const counts = new Map<string, number>();
    for (const s of this.slots()) {
      const k = localIso(s.startsAt);
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }
    return Array.from({ length: 14 }, (_, i) => {
      const d = new Date();
      d.setDate(d.getDate() + i);
      const iso = localIso(d.toISOString());
      return {
        iso,
        weekday: i === 0 ? 'Auj.' : new Intl.DateTimeFormat('fr-FR', { weekday: 'short' }).format(d).replace('.', ''),
        num: d.getDate(),
        month: new Intl.DateTimeFormat('fr-FR', { month: 'short' }).format(d).replace('.', ''),
        count: counts.get(iso) ?? 0,
      };
    });
  });

  protected readonly slotsOfDay = computed(() => this.slots().filter((s) => localIso(s.startsAt) === this.day()));

  constructor() {
    this.api.get<Appointment[]>('/appointments').subscribe({
      next: (list) => {
        this.appointments.set(list);
        this.loading.set(false);
        for (const a of list.filter((x) => x.status === 'COMPLETED')) {
          this.api.get<{ content: string }>(`/sessions/ses-${a.appointmentId}/summary`).subscribe({
            next: (r) => r.content && this.summaries.update((m) => ({ ...m, [a.appointmentId]: r.content })),
            error: () => {},
          });
        }
      },
      error: () => this.loading.set(false),
    });
    this.api.get<MyCare>('/care/relationships/me').subscribe({
      next: (care) => {
        const idv = care.active?.therapistId ?? null;
        this.therapistId.set(idv);
        if (idv) {
          this.api.get<TherapistProfile>(`/therapists/${idv}`).subscribe({
            next: (t) => {
              this.therapist.set(t);
              this.format.set(t.sessionTypes?.[0]?.format ?? 'VIDEO');
            },
            error: () => {},
          });
        }
      },
      error: () => {},
    });
  }

  protected icon(format: string): string {
    return FORMAT_ICON[format] ?? 'Video';
  }

  protected hint(format: string): string {
    return FORMAT_HINT[format] ?? '';
  }

  protected pips(count: number): number[] {
    return Array.from({ length: Math.min(count, 4) }, (_, i) => i);
  }

  protected tone(status: string): 'neutral' | 'accent' | 'positive' | 'caution' | 'critical' {
    return ({ CONFIRMED: 'accent', COMPLETED: 'positive', CANCELLED: 'critical', NO_SHOW: 'critical', REQUESTED: 'caution' } as const)[status as 'CONFIRMED'] ?? 'neutral';
  }

  protected weekday(iso: string): string {
    return new Intl.DateTimeFormat('fr-FR', { weekday: 'short' }).format(new Date(iso)).replace('.', '');
  }

  protected dayNum(iso: string): number {
    return new Date(iso).getDate();
  }

  protected month(iso: string): string {
    return new Intl.DateTimeFormat('fr-FR', { month: 'short' }).format(new Date(iso)).replace('.', '');
  }

  protected shortDate(iso: string): string {
    return new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' }).format(new Date(iso));
  }

  protected until(iso: string): string {
    const ms = new Date(iso).getTime() - Date.now();
    if (ms < 0) return 'En cours';
    const h = Math.round(ms / 3_600_000);
    if (h < 1) return `Dans ${Math.max(1, Math.round(ms / 60_000))} min`;
    if (h < 24) return `Dans ${h} h`;
    const d = Math.round(h / 24);
    return `Dans ${d} jour${d > 1 ? 's' : ''}`;
  }

  protected isSoon(a: Appointment): boolean {
    const ms = new Date(a.startsAt).getTime() - Date.now();
    return ms < 15 * 60_000 && new Date(a.endsAt).getTime() > Date.now();
  }

  protected lateCancel(a: Appointment): boolean {
    return new Date(a.startsAt).getTime() - Date.now() < 24 * 3_600_000;
  }

  protected lengthOf(a: Appointment): string {
    return `${Math.round((new Date(a.endsAt).getTime() - new Date(a.startsAt).getTime()) / 60_000)} min`;
  }

  protected openBooking(): void {
    this.rescheduling.set(null);
    this.chosen.set(null);
    this.day.set(null);
    this.booking.set(true);
    this.loadSlots();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  protected openReschedule(a: Appointment): void {
    this.booking.set(false);
    this.chosen.set(null);
    this.day.set(null);
    this.format.set(a.format);
    this.rescheduling.set(a);
    this.loadSlots();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  protected closeBooking(): void {
    this.booking.set(false);
    this.rescheduling.set(null);
  }

  protected chooseFormat(format: string): void {
    this.format.set(format);
    this.chosen.set(null);
    this.loadSlots();
  }

  protected pickDay(iso: string): void {
    this.day.set(iso);
    this.chosen.set(null);
  }

  protected loadSlots(): void {
    const therapistId = this.therapistId();
    if (!therapistId) return;
    this.loadingSlots.set(true);
    const from = new Date();
    const to = new Date(from.getTime() + 14 * 86_400_000);
    this.api.get<Slot[]>(`/therapists/${therapistId}/slots`, { from: from.toISOString().slice(0, 10), to: to.toISOString().slice(0, 10), format: this.format() }).subscribe({
      next: (slots) => {
        this.slots.set(slots.filter((s) => new Date(s.startsAt).getTime() > Date.now()));
        this.loadingSlots.set(false);
        if (!this.day()) this.day.set(this.days().find((d) => d.count)?.iso ?? null);
      },
      error: (e) => {
        this.slots.set([]);
        this.loadingSlots.set(false);
        this.toasts.error(describe(e));
      },
    });
  }

  protected book(): void {
    const slot = this.chosen();
    const therapistId = this.therapistId();
    if (!slot || !therapistId) return;
    this.saving.set(true);
    this.api.post<Appointment>('/appointments', { therapistId, startsAt: slot.startsAt, format: this.format() }).subscribe({
      next: (a) => {
        this.saving.set(false);
        this.booking.set(false);
        this.appointments.update((list) => [...list, a]);
        this.toasts.success(a.status === 'CONFIRMED' ? 'Réservé et confirmé. Un rappel arrivera la veille.' : `Demande envoyée. ${this.firstName()} vous confirmera le créneau.`);
      },
      error: (e) => {
        this.saving.set(false);
        this.toasts.error(describe(e));
      },
    });
  }

  protected reschedule(): void {
    const a = this.rescheduling();
    const slot = this.chosen();
    if (!a || !slot) return;
    this.saving.set(true);
    this.api.post<Appointment>(`/appointments/${a.appointmentId}/reschedule`, { startsAt: slot.startsAt }).subscribe({
      next: (updated) => {
        this.saving.set(false);
        this.rescheduling.set(null);
        this.api.get<Appointment[]>('/appointments').subscribe((list) => this.appointments.set(list));
        this.toasts.success(`Séance déplacée à ${capital(friendlyDay(updated.startsAt))} ${time(updated.startsAt)}.`);
      },
      error: (e) => {
        this.saving.set(false);
        this.toasts.error(describe(e));
      },
    });
  }

  protected cancel(a: Appointment): void {
    this.saving.set(true);
    this.api.post<Appointment>(`/appointments/${a.appointmentId}/cancel`, { reason: 'Annulé par le patient' }).subscribe({
      next: (updated) => {
        this.saving.set(false);
        this.cancelling.set(null);
        this.appointments.update((list) => list.map((x) => (x.appointmentId === updated.appointmentId ? updated : x)));
        this.toasts.success('Séance annulée. Le créneau est libéré.');
      },
      error: (e) => {
        this.saving.set(false);
        this.cancelling.set(null);
        this.toasts.error(describe(e));
      },
    });
  }

  protected downloadIcs(a: Appointment): void {
    const start = a.startsAt.replace(/[-:]/g, '').replace(/\.\d+/, '');
    const end = a.endsAt.replace(/[-:]/g, '').replace(/\.\d+/, '');
    const ics = `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Theraply//Maquette//FR\r\nBEGIN:VEVENT\r\nUID:${a.appointmentId}@theraply\r\nDTSTAMP:${start}\r\nDTSTART:${start}\r\nDTEND:${end}\r\nSUMMARY:Séance Theraply\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n`;
    const url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' }));
    const link = Object.assign(document.createElement('a'), { href: url, download: 'seance-theraply.ics' });
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  protected calendarFeed(): void {
    this.api.post<{ feedUrl: string }>('/me/calendar/feed').subscribe({
      next: (r) => this.feedUrl.set(r.feedUrl),
      error: (e) => this.toasts.error(describe(e)),
    });
  }

  protected copy(text: string): void {
    void navigator.clipboard?.writeText(text);
    this.toasts.success('Lien copié.');
  }
}

function localIso(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
