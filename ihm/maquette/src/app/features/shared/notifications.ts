import { ChangeDetectionStrategy, Component, Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Api } from '../../core/api';
import { Auth } from '../../core/auth';
import { ago, capital, friendlyDay, time } from '../../core/format';
import { Button } from '../../ui/button';
import { Icon } from '../../ui/icon';
import { Reveal } from '../../ui/motion';
import { Empty, Skeleton } from '../../ui/surfaces';

export interface NotificationItem {
  notificationId: string;
  type: string;
  payload: Record<string, unknown>;
  status: string;
  createdAt: string;
  readAt?: string;
}

/**
 * The unread count in the header, and the list behind it.
 *
 * <p>Polled rather than pushed. Notifications are not time-critical — anything that is, like a
 * session about to start, is on the page itself.
 */
@Injectable({ providedIn: 'root' })
export class Notifications {
  private readonly api = inject(Api);
  readonly unread = signal(0);
  private started = false;

  start(): void {
    if (this.started) return;
    this.started = true;
    this.refresh();
    setInterval(() => this.refresh(), 30_000);
  }

  refresh(): void {
    this.api.get<{ unread: number }>('/notifications/unread-count').subscribe({ next: (r) => this.unread.set(r.unread ?? 0), error: () => {} });
  }

  list(limit = 50) {
    return this.api.get<NotificationItem[]>('/notifications', { limit });
  }

  markRead(idv: string) {
    return this.api.post(`/notifications/${idv}/read`);
  }

  markAllRead() {
    return this.api.post<{ marked: number }>('/notifications/read-all');
  }
}

interface Kind {
  icon: string;
  tone: string;
  title: (p: Record<string, unknown>) => string;
  detail?: (p: Record<string, unknown>) => string;
  link: { patient: string; therapist: string };
  action: string;
}

const s = (v: unknown) => (typeof v === 'string' ? v : '');
const when = (p: Record<string, unknown>) => (s(p['startsAt']) ? `${capital(friendlyDay(s(p['startsAt'])))} à ${time(s(p['startsAt']))}` : '');

const KINDS: Record<string, Kind> = {
  MESSAGE_RECEIVED: { icon: 'MessageCircle', tone: 'accent', title: (p) => `Nouveau message de ${s(p['senderName']) || 'votre interlocuteur'}`, link: { patient: '/app/messages', therapist: '/therapist/messages' }, action: 'Lire' },
  APPOINTMENT_REMINDER: { icon: 'CalendarClock', tone: 'sky', title: () => 'Rappel : séance à venir', detail: (p) => `${when(p)} avec ${s(p['therapistName']) || s(p['patientName'])}`, link: { patient: '/app/appointments', therapist: '/therapist/schedule' }, action: 'Voir' },
  APPOINTMENT_BOOKED: { icon: 'CalendarCheck', tone: 'mint', title: (p) => `${s(p['patientName']) || 'Une séance'} a réservé un créneau`, detail: when, link: { patient: '/app/appointments', therapist: '/therapist/schedule' }, action: 'Voir l’agenda' },
  APPOINTMENT_REQUESTED: { icon: 'CalendarPlus', tone: 'sun', title: (p) => `${s(p['patientName'])} demande un rendez-vous`, detail: (p) => `${when(p)} · à confirmer`, link: { patient: '/app/appointments', therapist: '/therapist/schedule' }, action: 'Répondre' },
  APPOINTMENT_CANCELLED: { icon: 'CalendarX', tone: 'rose', title: () => 'Une séance a été annulée', detail: when, link: { patient: '/app/appointments', therapist: '/therapist/schedule' }, action: 'Voir' },
  APPOINTMENT_RESCHEDULED: { icon: 'CalendarSync', tone: 'sky', title: () => 'Une séance a été déplacée', detail: when, link: { patient: '/app/appointments', therapist: '/therapist/schedule' }, action: 'Voir' },
  WORKSHEET_ASSIGNED: { icon: 'ClipboardList', tone: 'accent', title: () => 'Une fiche vous a été confiée', detail: (p) => s(p['title']), link: { patient: '/app/worksheets', therapist: '/therapist/worksheets' }, action: 'Ouvrir' },
  WORKSHEET_SUBMITTED: { icon: 'ClipboardCheck', tone: 'mint', title: (p) => `${s(p['patientName'])} a rendu une fiche`, detail: (p) => s(p['title']), link: { patient: '/app/worksheets', therapist: '/therapist/worksheets' }, action: 'Relire' },
  GOAL_REVIEWED: { icon: 'Target', tone: 'mint', title: () => 'Votre thérapeute a commenté un objectif', detail: (p) => s(p['title']), link: { patient: '/app/goals', therapist: '/therapist/patients' }, action: 'Voir' },
  REVIEW_RECEIVED: { icon: 'Star', tone: 'sun', title: (p) => `Nouvel avis : ${p['rating'] ?? '?'} sur 5`, link: { patient: '/app', therapist: '/therapist/reviews' }, action: 'Lire' },
  SAFETY_ESCALATION: { icon: 'ShieldAlert', tone: 'rose', title: (p) => `Signal de sécurité pour ${s(p['patientName']) || 'un patient'}`, detail: () => 'L’assistant a bloqué un échange et affiché les numéros d’urgence.', link: { patient: '/app/safety', therapist: '/therapist/patients' }, action: 'Voir le dossier' },
  MODERATION_NOTICE: { icon: 'Flag', tone: 'sun', title: () => 'Un message de la modération', link: { patient: '/account', therapist: '/account' }, action: 'Voir' },
  SESSION_SUMMARY_SHARED: { icon: 'ScrollText', tone: 'accent', title: () => 'Un résumé de séance est disponible', link: { patient: '/app/appointments', therapist: '/therapist/sessions' }, action: 'Lire' },
  PROFILE_VERIFIED: { icon: 'BadgeCheck', tone: 'mint', title: () => 'Votre profil est vérifié', detail: () => 'Les patients peuvent maintenant vous trouver et vous choisir.', link: { patient: '/app', therapist: '/therapist/profile' }, action: 'Voir mon profil' },
  WELCOME: { icon: 'Sparkles', tone: 'accent', title: () => 'Bienvenue sur Theraply', detail: () => 'Commencez par les cinq questions d’accueil.', link: { patient: '/app/onboarding', therapist: '/therapist/profile' }, action: 'Commencer' },
};
KINDS['NEW_MESSAGE'] = KINDS['MESSAGE_RECEIVED'];

/**
 * Les notifications.
 *
 * <p>Une notification ne montre jamais le contenu d'un message ou d'une entrée : un écran se
 * partage, se regarde par-dessus l'épaule, et le backend n'envoie d'ailleurs que des identifiants
 * et des heures. Maquette : chaque notification devient une action (elle mène à l'endroit concerné),
 * elles sont groupées par moment, et « tout marquer comme lu » s'anime en cascade.
 */
@Component({
  selector: 'app-notifications-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Icon, Reveal, Empty, Skeleton],
  template: `
    <div class="page narrow">
      <header class="page-head" appReveal>
        <div>
          <span class="eyebrow-row">Mon compte</span>
          <h1>Notifications</h1>
          <p>Rappels, réponses et tout ce que la plateforme doit vous dire. Jamais le contenu d’un message.</p>
        </div>
        @if (unreadCount()) { <app-button icon="CheckCheck" (click)="readAll()">Tout marquer comme lu</app-button> }
      </header>

      <div class="tabs" role="tablist" appReveal="1">
        <button type="button" role="tab" [attr.aria-selected]="!onlyUnread()" [class.on]="!onlyUnread()" (click)="onlyUnread.set(false)">Toutes <span>{{ items().length }}</span></button>
        <button type="button" role="tab" [attr.aria-selected]="onlyUnread()" [class.on]="onlyUnread()" (click)="onlyUnread.set(true)">Non lues <span>{{ unreadCount() }}</span></button>
      </div>

      @if (loading()) {
        <div class="stack"><app-skeleton [height]="76" /><app-skeleton [height]="76" /><app-skeleton [height]="76" /></div>
      } @else if (!groups().length) {
        <app-empty icon="BellOff" [title]="onlyUnread() ? 'Tout est lu' : 'Rien de nouveau'" hint="Les rappels de séance et les messages apparaîtront ici." />
      } @else {
        @for (g of groups(); track g.label) {
          <h2 class="group">{{ g.label }}</h2>
          <ul class="list" data-note="notifications.list">
            @for (n of g.items; track n.notificationId; let i = $index) {
              <li [appReveal]="i">
                <button type="button" class="item" [class.unread]="!n.readAt" [class.critical]="n.type === 'SAFETY_ESCALATION'" [style.--d]="i" (click)="open(n)">
                  <span class="glyph" [attr.data-tone]="kind(n).tone"><app-icon [name]="kind(n).icon" [size]="19" /></span>
                  <span class="text">
                    <span class="strong">{{ kind(n).title(n.payload) }}</span>
                    @if (kind(n).detail?.(n.payload); as d) { <span class="small muted">{{ d }}</span> }
                    <span class="caption">{{ ago(n.createdAt) }}</span>
                  </span>
                  <span class="act">{{ kind(n).action }} <app-icon name="ArrowRight" [size]="14" /></span>
                  @if (!n.readAt) { <span class="pip" aria-label="Non lue"></span> }
                </button>
              </li>
            }
          </ul>
        }
      }
    </div>
  `,
  styles: `
    .narrow { max-width: 860px; }
    .tabs { display: inline-flex; gap: 4px; padding: 4px; border-radius: 14px; background: var(--surface-sunken); margin-bottom: var(--s-5); }
    .tabs button { display: inline-flex; align-items: center; gap: 8px; border: 0; background: none; padding: 8px 16px; border-radius: 10px; font-weight: 600; color: var(--ink-secondary); cursor: pointer; }
    .tabs button span { font-size: 12px; padding: 1px 7px; border-radius: 999px; background: var(--line); }
    .tabs button.on { background: var(--surface); color: var(--accent-ink); box-shadow: var(--shadow-sm); }
    .tabs button.on span { background: var(--accent-tint); }
    .group { font-size: 13px; text-transform: uppercase; letter-spacing: .1em; color: var(--ink-tertiary); margin: var(--s-6) 0 var(--s-3); }
    .list { display: grid; gap: 8px; }
    .item { position: relative; width: 100%; display: flex; align-items: center; gap: var(--s-4); padding: var(--s-4) var(--s-5); border-radius: 18px; border: 1px solid var(--line); background: var(--surface); text-align: left; cursor: pointer; color: inherit; transition: background .6s var(--ease) calc(var(--d) * 60ms), border-color .6s calc(var(--d) * 60ms), transform .3s var(--ease-out), box-shadow var(--base); }
    .item:hover { transform: translateX(4px); box-shadow: var(--shadow-md); }
    .item.unread { background: var(--accent-wash); border-color: var(--accent-line); }
    .item.critical { border-color: #ffc2cf; }
    .glyph { width: 44px; height: 44px; border-radius: 14px; display: grid; place-items: center; flex: none; color: #fff; background: var(--accent); }
    .glyph[data-tone='accent'] { background: linear-gradient(135deg, #6D4BB3, #9C7FD6); }
    .glyph[data-tone='sky'] { background: linear-gradient(135deg, #5aa9ff, #7a8cff); }
    .glyph[data-tone='mint'] { background: linear-gradient(135deg, #3fbf8a, #5ec2c9); }
    .glyph[data-tone='sun'] { background: linear-gradient(135deg, #ffb84d, #ff9a5a); }
    .glyph[data-tone='rose'] { background: linear-gradient(135deg, #e26d85, #d6455c); }
    .text { flex: 1; min-width: 0; display: grid; gap: 1px; }
    .act { display: inline-flex; align-items: center; gap: 4px; font-size: 13px; font-weight: 650; color: var(--accent-ink); opacity: 0; transform: translateX(-6px); transition: all .3s var(--ease-out); }
    .item:hover .act, .item:focus-visible .act { opacity: 1; transform: none; }
    .pip { position: absolute; top: 14px; right: 14px; width: 9px; height: 9px; border-radius: 50%; background: var(--rose); box-shadow: 0 0 0 4px color-mix(in srgb, var(--rose) 20%, transparent); }
  `,
})
export class NotificationsPage {
  private readonly service = inject(Notifications);
  private readonly router = inject(Router);
  private readonly therapist = inject(Auth).role() === 'THERAPIST';

  protected readonly ago = ago;
  protected readonly items = signal<NotificationItem[]>([]);
  protected readonly loading = signal(true);
  protected readonly onlyUnread = signal(false);
  protected readonly unreadCount = computed(() => this.items().filter((n) => !n.readAt).length);

  protected readonly groups = computed(() => {
    const now = new Date();
    const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const buckets: { label: string; items: NotificationItem[] }[] = [
      { label: 'Aujourd’hui', items: [] },
      { label: 'Cette semaine', items: [] },
      { label: 'Plus tôt', items: [] },
    ];
    for (const n of this.items().filter((x) => !this.onlyUnread() || !x.readAt)) {
      const t = new Date(n.createdAt).getTime();
      buckets[t >= startOfDay ? 0 : t >= startOfDay - 6 * 86_400_000 ? 1 : 2].items.push(n);
    }
    return buckets.filter((b) => b.items.length);
  });

  constructor() {
    this.service.list().subscribe({
      next: (items) => {
        this.items.set(items);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }

  protected kind(n: NotificationItem): Kind {
    return KINDS[n.type] ?? { icon: 'Bell', tone: 'accent', title: () => 'Notification', link: { patient: '/app', therapist: '/therapist' }, action: 'Voir' };
  }

  protected open(n: NotificationItem): void {
    const go = () => void this.router.navigateByUrl(this.kind(n).link[this.therapist ? 'therapist' : 'patient']);
    if (n.readAt) return go();
    this.service.markRead(n.notificationId).subscribe({
      next: () => {
        this.items.update((list) => list.map((x) => (x.notificationId === n.notificationId ? { ...x, readAt: new Date().toISOString() } : x)));
        this.service.refresh();
        go();
      },
      error: () => go(),
    });
  }

  protected readAll(): void {
    this.service.markAllRead().subscribe({
      next: () => {
        const now = new Date().toISOString();
        this.items.update((list) => list.map((n) => ({ ...n, readAt: n.readAt ?? now })));
        this.service.refresh();
      },
      error: () => {},
    });
  }
}
