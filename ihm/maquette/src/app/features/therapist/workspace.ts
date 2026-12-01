import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api } from '../../core/api';
import { Auth } from '../../core/auth';
import { capital, friendlyDay, greeting, humanise, patientLabel, time } from '../../core/format';
import { NAMES } from '../../core/mock/data';
import { Avatar } from '../../ui/avatar';
import { Button } from '../../ui/button';
import { Icon } from '../../ui/icon';
import { CountUp, Reveal, Tilt } from '../../ui/motion';
import { Card, CardHead, Empty, Skeleton } from '../../ui/surfaces';

export interface AttentionFlag {
  reason: 'OPEN_SAFETY_FLAG' | 'OVERDUE_WORKSHEET' | 'MISSED_CHECK_INS' | 'SUSTAINED_MOOD_DECLINE' | 'NO_RECENT_CONTACT';
  detail?: string;
}

export interface PatientSummary {
  patientId: string;
  relationshipStartedAt: string;
  grantedScopes?: string[];
  attention?: AttentionFlag[];
}

interface AppointmentView {
  appointmentId: string;
  patientId: string;
  startsAt: string;
  endsAt: string;
  format: string;
  status: string;
}

interface Dashboard {
  todaysSessions: AppointmentView[];
  upcomingSessions: AppointmentView[];
  unreadMessages: number;
  outstandingWrapUps: number;
  patientsRequiringAttention: PatientSummary[];
}

export const ATTENTION_WORDS: Record<string, { label: string; icon: string; tone: 'critical' | 'caution' | 'neutral' }> = {
  OPEN_SAFETY_FLAG: { label: 'Signal de sécurité ouvert', icon: 'ShieldAlert', tone: 'critical' },
  SUSTAINED_MOOD_DECLINE: { label: 'Humeur en baisse', icon: 'TrendingDown', tone: 'caution' },
  MISSED_CHECK_INS: { label: 'Pas de bilan récent', icon: 'CalendarOff', tone: 'caution' },
  NO_RECENT_CONTACT: { label: 'Pas de contact récent', icon: 'MessageSquareOff', tone: 'neutral' },
  OVERDUE_WORKSHEET: { label: 'Fiche en retard', icon: 'ClipboardX', tone: 'neutral' },
};

const DAY_START = 8, DAY_END = 20;

/**
 * La journée du thérapeute.
 *
 * <p>Les signaux d'attention passent en premier, et ce sont des règles — un bilan manqué, une fiche
 * en retard, une humeur qui baisse trois semaines de suite — jamais un score de risque calculé par
 * un modèle. Maquette : une horloge de la journée situe les séances et l'heure présente d'un coup
 * d'œil ; chaque signal dit pourquoi il est là ; et le patient est nommé, pas réduit à un code.
 */
@Component({
  selector: 'app-workspace',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, Avatar, Button, Icon, CountUp, Reveal, Tilt, Card, CardHead, Empty, Skeleton],
  template: `
    <div class="page">
      @if (loading()) {
        <div class="stack-lg"><app-skeleton [height]="240" /><div class="grid grid-3"><app-skeleton [height]="110" /><app-skeleton [height]="110" /><app-skeleton [height]="110" /></div></div>
      } @else {
        <section class="hero top" appReveal data-note="workspace.hero">
          <div class="grow">
            <p class="date">{{ todayLabel }}</p>
            <h1>{{ hello }}, <span class="gradient-text">{{ firstName() }}</span>.</h1>
            <p class="lead muted">{{ summary() }}</p>
            <div class="row wrap hero-actions">
              @if (nextSession(); as n) {
                <app-button variant="primary" icon="Video" routerLink="/therapist/sessions">Prochaine séance · {{ time(n.startsAt) }}</app-button>
              }
              <app-button variant="secondary" icon="CalendarDays" routerLink="/therapist/schedule">Mon agenda</app-button>
            </div>
          </div>
          <figure class="clock" data-note="workspace.clock" [attr.aria-label]="'Journée : ' + todays().length + ' séances entre 8 h et 20 h'">
            <svg viewBox="-14 -14 248 248">
              <defs><linearGradient id="arc-g" x1="0" x2="1"><stop offset="0" stop-color="#6D4BB3" /><stop offset="1" stop-color="#BBA5E6" /></linearGradient></defs>
              <circle cx="110" cy="110" r="88" class="track" />
              <path [attr.d]="arc(DAY_START, nowHour())" class="elapsed" />
              @for (s of todays(); track s.appointmentId; let i = $index) {
                <path [attr.d]="arc(hourOf(s.startsAt), hourOf(s.endsAt))" class="slot" [style.--i]="i" [class.done]="past(s.endsAt)" />
              }
              @for (h of ticks; track h) {
                <text [attr.x]="pos(h, 110).x" [attr.y]="pos(h, 110).y + 4" class="tick">{{ h }} h</text>
              }
              <line [attr.x1]="110" [attr.y1]="110" [attr.x2]="pos(nowHour(), 98).x" [attr.y2]="pos(nowHour(), 98).y" class="needle" />
              <circle cx="110" cy="110" r="6" class="hub" />
            </svg>
            <figcaption><b>{{ todays().length }}</b><span>séance{{ todays().length > 1 ? 's' : '' }} aujourd’hui</span></figcaption>
          </figure>
        </section>

        <div class="kpis">
          @for (k of kpis(); track k.label; let i = $index) {
            <a class="kpi" [routerLink]="k.link" appTilt="6" [appReveal]="i + 1" [style.--h]="k.hue">
              <span class="ki"><app-icon [name]="k.icon" [size]="20" /></span>
              @if (k.value) {
                <b [appCountUp]="k.value"></b>
                <span class="small muted">{{ k.label }}</span>
              } @else {
                <b class="zero"><app-icon name="Check" [size]="24" /></b>
                <span class="small muted">{{ k.none }}</span>
              }
            </a>
          }
        </div>

        <div class="cols">
          <app-card [raised]="true" appReveal="2" data-note="workspace.attention">
            <app-card-head title="À surveiller" icon="Radar" subtitle="Des règles simples, jamais un score de risque. Chaque signal dit pourquoi il est là." />
            <ul class="attention">
              @for (p of attention(); track p.patientId; let i = $index) {
                <li [appReveal]="i">
                  <a class="att" [routerLink]="['/therapist/patients', p.patientId]" [class.crit]="worst(p) === 'critical'">
                    <app-avatar [who]="p.patientId" [size]="46" [expr]="worst(p) === 'critical' ? 'worried' : 'neutral'" />
                    <span class="grow">
                      <span class="strong block">{{ name(p.patientId) }}</span>
                      @for (f of p.attention ?? []; track f.reason) {
                        <span class="flag" [attr.data-tone]="words(f.reason).tone"><app-icon [name]="words(f.reason).icon" [size]="13" /> {{ words(f.reason).label }}</span>
                        @if (f.detail) { <span class="detail">{{ f.detail }}</span> }
                      }
                    </span>
                    <app-icon name="ChevronRight" [size]="18" />
                  </a>
                </li>
              } @empty {
                <li><app-empty icon="ShieldCheck" title="Rien à signaler" hint="Aucun patient ne déclenche de règle d’attention aujourd’hui." /></li>
              }
            </ul>
          </app-card>

          <div class="stack-lg">
            <app-card appReveal="3" data-note="workspace.today">
              <app-card-head title="Aujourd’hui" icon="Clock" />
              <ol class="timeline">
                @for (s of todays(); track s.appointmentId) {
                  <li [class.past]="past(s.endsAt)" [class.now]="ongoing(s)">
                    <span class="t">{{ time(s.startsAt) }}</span>
                    <span class="node"></span>
                    <app-avatar [who]="s.patientId" [size]="34" />
                    <span class="grow"><span class="strong small block">{{ name(s.patientId) }}</span><span class="caption">{{ humanise(s.format) }} · {{ s.status === 'REQUESTED' ? 'à confirmer' : 'confirmée' }}</span></span>
                    @if (ongoing(s) || soon(s)) { <app-button size="sm" variant="primary" icon="Video" routerLink="/therapist/sessions">Rejoindre</app-button> }
                    @else if (!past(s.endsAt)) { <app-button size="sm" variant="quiet" [routerLink]="['/therapist/patients', s.patientId]">Préparer</app-button> }
                  </li>
                } @empty {
                  <li class="free"><app-icon name="Coffee" [size]="18" /> Pas de séance aujourd’hui.</li>
                }
              </ol>
            </app-card>
            <app-card appReveal="4">
              <app-card-head title="Prochains jours" icon="CalendarRange">
                <a routerLink="/therapist/schedule" class="small">Agenda</a>
              </app-card-head>
              <ul class="upcoming">
                @for (s of upcoming(); track s.appointmentId) {
                  <li>
                    <span class="day">{{ capital(friendlyDay(s.startsAt)) }}</span>
                    <span class="hour">{{ time(s.startsAt) }}</span>
                    <span class="grow small">{{ name(s.patientId) }}</span>
                    @if (s.status === 'REQUESTED') { <span class="req">À confirmer</span> }
                  </li>
                } @empty { <li class="caption">Rien de prévu.</li> }
              </ul>
            </app-card>
          </div>
        </div>
      }
    </div>
  `,
  styles: `
    .top { display: flex; align-items: center; gap: var(--s-8); padding: var(--s-8) var(--s-10); }
    .date { font-size: var(--t-small); font-weight: 650; color: var(--accent-ink); }
    .top h1 { font-size: clamp(32px, 4vw, 44px); margin: 4px 0 6px; }
    .hero-actions { margin-top: var(--s-5); }
    .clock { position: relative; width: 236px; height: 236px; flex: none; margin: 0; }
    .clock svg { width: 100%; height: 100%; }
    .track { fill: none; stroke: var(--glass); stroke-width: 16; }
    .elapsed { fill: none; stroke: color-mix(in srgb, var(--accent) 22%, transparent); stroke-width: 16; stroke-linecap: round; }
    .slot { fill: none; stroke: url(#arc-g); stroke-width: 16; stroke-linecap: round; stroke-dasharray: 400; stroke-dashoffset: 400; animation: draw 1s var(--ease-out) calc(.3s + var(--i) * .2s) forwards; }
    .slot.done { opacity: .45; }
    @keyframes draw { to { stroke-dashoffset: 0; } }
    .tick { font-size: 10px; fill: var(--ink-tertiary); text-anchor: middle; font-weight: 600; }
    .needle { stroke: var(--ink); stroke-width: 2.5; stroke-linecap: round; transform-origin: 110px 110px; animation: needle 1.2s var(--ease-spring) both; }
    @keyframes needle { from { transform: rotate(-60deg); opacity: 0; } }
    .hub { fill: var(--ink); }
    .clock figcaption { position: absolute; left: 50%; top: 60%; transform: translateX(-50%); display: grid; justify-items: center; }
    .clock figcaption b { font-size: 22px; line-height: 1; }
    .clock figcaption span { font-size: 11px; color: var(--ink-tertiary); white-space: nowrap; }
    .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: var(--s-4); margin: var(--s-6) 0; }
    .kpi { display: grid; gap: 2px; padding: var(--s-5); border-radius: 22px; background: var(--surface); border: 1px solid var(--line); box-shadow: var(--shadow-sm); color: var(--ink); text-decoration: none !important; }
    .kpi:hover { box-shadow: var(--shadow-md); }
    .ki { width: 42px; height: 42px; border-radius: 14px; display: grid; place-items: center; margin-bottom: 8px; color: #fff; background: linear-gradient(135deg, hsl(var(--h) 46% 50%), hsl(calc(var(--h) + 6) 58% 70%)); }
    .kpi b { font-size: 32px; letter-spacing: -0.04em; line-height: 1.1; font-family: var(--font-display); }
    .kpi b.zero { display: grid; place-items: center; width: 38px; height: 38px; margin: 0 0 1px; border-radius: 50%; background: var(--positive-tint); color: var(--positive); }
    .cols { display: grid; grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr); gap: var(--s-6); align-items: start; }
    .attention { display: grid; gap: 8px; }
    .att { display: flex; gap: var(--s-3); align-items: flex-start; padding: 14px; border-radius: 18px; border: 1px solid var(--line); color: var(--ink); text-decoration: none !important; transition: all .3s var(--ease-out); }
    .att:hover { border-color: var(--accent-line); background: var(--surface-hover); transform: translateX(3px); }
    .att.crit { border-color: #ffc2cf; background: linear-gradient(120deg, #fff6f8, var(--surface)); }
    :host-context([data-theme='dark']) .att.crit { background: var(--critical-tint); }
    .block { display: block; }
    .flag { display: inline-flex; align-items: center; gap: 5px; margin: 6px 6px 0 0; font-size: 12px; font-weight: 700; padding: 3px 9px; border-radius: 999px; }
    .flag[data-tone='critical'] { background: var(--critical-tint); color: var(--critical-ink); }
    .flag[data-tone='caution'] { background: var(--caution-tint); color: var(--caution); }
    .flag[data-tone='neutral'] { background: var(--surface-sunken); color: var(--ink-secondary); }
    .detail { display: block; font-size: 13px; color: var(--ink-secondary); margin-top: 3px; }
    .timeline { position: relative; display: grid; gap: 4px; }
    .timeline li { display: flex; align-items: center; gap: 12px; padding: 10px 8px; border-radius: 14px; position: relative; }
    .timeline li.past { opacity: .55; }
    .timeline li.now { background: var(--accent-wash); }
    .t { width: 50px; font-weight: 700; font-variant-numeric: tabular-nums; color: var(--accent-ink); font-size: 14px; }
    .node { width: 12px; height: 12px; border-radius: 50%; border: 3px solid var(--accent); background: var(--surface); flex: none; }
    .now .node { background: var(--accent); box-shadow: 0 0 0 5px color-mix(in srgb, var(--accent) 22%, transparent); animation: breathe 2s infinite; }
    .free { color: var(--ink-tertiary); gap: 8px; }
    .upcoming { display: grid; gap: 2px; }
    .upcoming li { display: flex; align-items: center; gap: 10px; padding: 8px; border-radius: 12px; }
    .upcoming li:hover { background: var(--surface-hover); }
    .day { width: 96px; font-size: 13px; font-weight: 650; color: var(--ink-secondary); }
    .hour { width: 62px; font-weight: 700; font-variant-numeric: tabular-nums; }
    .req { font-size: 11.5px; font-weight: 700; padding: 2px 8px; border-radius: 999px; background: var(--caution-tint); color: var(--caution); }
    @media (max-width: 1100px) { .cols { grid-template-columns: 1fr; } .kpis { grid-template-columns: 1fr 1fr; } }
    @media (max-width: 760px) { .top { flex-direction: column; padding: var(--s-6); } }
  `,
})
export class Workspace {
  private readonly api = inject(Api);
  private readonly auth = inject(Auth);

  protected readonly humanise = humanise;
  protected readonly time = time;
  protected readonly friendlyDay = friendlyDay;
  protected readonly capital = capital;
  protected readonly hello = greeting();
  protected readonly todayLabel = capital(new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date()));
  protected readonly DAY_START = DAY_START;
  protected readonly ticks = [8, 11, 14, 17, 20];

  protected readonly dashboard = signal<Dashboard | null>(null);
  protected readonly caseload = signal(0);
  protected readonly loading = signal(true);
  private readonly now = signal(Date.now());

  protected readonly firstName = computed(() => (NAMES[this.auth.me()?.id ?? ''] ?? '').split(' ')[0]);
  protected readonly attention = computed(() => this.dashboard()?.patientsRequiringAttention ?? []);
  protected readonly todays = computed(() => this.dashboard()?.todaysSessions ?? []);
  protected readonly upcoming = computed(() => (this.dashboard()?.upcomingSessions ?? []).slice(0, 6));
  protected readonly nextSession = computed(() => this.todays().find((s) => new Date(s.endsAt).getTime() > this.now()) ?? this.upcoming()[0]);
  protected readonly nowHour = computed(() => {
    const d = new Date(this.now());
    return Math.min(DAY_END, Math.max(DAY_START, d.getHours() + d.getMinutes() / 60));
  });

  protected readonly summary = computed(() => {
    const d = this.dashboard();
    if (!d) return '';
    const parts = [
      `${d.todaysSessions.length} séance${d.todaysSessions.length > 1 ? 's' : ''} aujourd’hui`,
      d.unreadMessages ? `${d.unreadMessages} message${d.unreadMessages > 1 ? 's' : ''} non lu${d.unreadMessages > 1 ? 's' : ''}` : '',
      d.outstandingWrapUps ? `${d.outstandingWrapUps} compte${d.outstandingWrapUps > 1 ? 's' : ''} rendu${d.outstandingWrapUps > 1 ? 's' : ''} à terminer` : '',
      d.patientsRequiringAttention.length ? `${d.patientsRequiringAttention.length} patient${d.patientsRequiringAttention.length > 1 ? 's' : ''} à surveiller` : '',
    ].filter(Boolean);
    return parts.join(' · ') + '.';
  });

  protected readonly kpis = computed(() => {
    const d = this.dashboard();
    return [
      { label: 'Séances aujourd’hui', none: 'Pas de séance aujourd’hui', value: d?.todaysSessions.length ?? 0, icon: 'Video', link: '/therapist/schedule', hue: 262 },
      { label: 'Messages non lus', none: 'Tout est lu', value: d?.unreadMessages ?? 0, icon: 'MessageCircle', link: '/therapist/messages', hue: 250 },
      { label: 'Comptes rendus à finir', none: 'Comptes rendus à jour', value: d?.outstandingWrapUps ?? 0, icon: 'ClipboardPen', link: '/therapist/sessions', hue: 276 },
      { label: 'Patients suivis', none: 'Aucun patient pour l’instant', value: this.caseload(), icon: 'Users', link: '/therapist/patients', hue: 282 },
    ];
  });

  constructor() {
    this.api.get<Dashboard>('/workspace/dashboard').subscribe({
      next: (d) => {
        this.dashboard.set(d);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
    this.api.get<PatientSummary[]>('/workspace/patients').subscribe({ next: (l) => this.caseload.set(l.length), error: () => {} });
    const timer = setInterval(() => this.now.set(Date.now()), 60_000);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }

  protected name(patientId: string): string {
    return patientLabel(patientId);
  }

  protected words(reason: string) {
    return ATTENTION_WORDS[reason] ?? { label: humanise(reason), icon: 'Flag', tone: 'neutral' as const };
  }

  protected worst(p: PatientSummary): string {
    const tones = (p.attention ?? []).map((f) => this.words(f.reason).tone);
    return tones.includes('critical') ? 'critical' : tones.includes('caution') ? 'caution' : 'neutral';
  }

  protected hourOf(iso: string): number {
    const d = new Date(iso);
    return d.getHours() + d.getMinutes() / 60;
  }

  protected past(iso: string): boolean {
    return new Date(iso).getTime() < this.now();
  }

  protected ongoing(s: AppointmentView): boolean {
    return new Date(s.startsAt).getTime() <= this.now() && !this.past(s.endsAt);
  }

  protected soon(s: AppointmentView): boolean {
    const ms = new Date(s.startsAt).getTime() - this.now();
    return ms > 0 && ms < 15 * 60_000;
  }

  /** The day, 8 h to 20 h, is drawn on 300° of the dial, starting at the bottom left. */
  protected pos(hour: number, r: number): { x: number; y: number } {
    const t = (Math.min(DAY_END, Math.max(DAY_START, hour)) - DAY_START) / (DAY_END - DAY_START);
    const angle = ((120 + t * 300) * Math.PI) / 180;
    return { x: 110 + r * Math.cos(angle), y: 110 + r * Math.sin(angle) };
  }

  protected arc(from: number, to: number): string {
    if (to <= from) return '';
    const a = this.pos(from, 88), b = this.pos(to, 88);
    const large = ((to - from) / (DAY_END - DAY_START)) * 300 > 180 ? 1 : 0;
    return `M${a.x.toFixed(1)},${a.y.toFixed(1)} A88,88 0 ${large} 1 ${b.x.toFixed(1)},${b.y.toFixed(1)}`;
  }
}
