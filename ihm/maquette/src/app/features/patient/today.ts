import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Api } from '../../core/api';
import { Auth } from '../../core/auth';
import { ago, capital, friendlyDay, greeting, humanise, time } from '../../core/format';
import { NAMES } from '../../core/mock/data';
import type { Appointment, CheckIn, ContentItem, Conversation, Goal, JournalEntry, MyCare, PatientProfile, TherapistProfile } from '../../core/models';
import { Avatar } from '../../ui/avatar';
import { Button } from '../../ui/button';
import { Icon } from '../../ui/icon';
import { CountUp, Reveal, Ripple, Tilt } from '../../ui/motion';
import { Badge, Card, CardHead, Empty, Skeleton } from '../../ui/surfaces';
import { MoodFace, Ring } from '../../ui/visuals';

interface Assignment {
  assignmentId: string;
  templateId: string;
  status: string;
  dueAt?: string;
}

const FACES = [
  { value: 2, label: 'Très mal' },
  { value: 4, label: 'Pas terrible' },
  { value: 6, label: 'Moyen' },
  { value: 8, label: 'Bien' },
  { value: 10, label: 'Très bien' },
];

/**
 * L'accueil du patient.
 *
 * <p>Trois questions, puis rien d'autre : qu'est-ce qui arrive, comment je vais, que puis-je faire
 * maintenant. Un tableau de bord qui montre tout ne montre rien, et celui-ci est ouvert par des
 * personnes qui ont parfois très peu d'attention disponible. Si l'accueil n'est pas terminé, il
 * devient toute la page : rien d'autre ne vaut la peine d'être fait avant.
 */
@Component({
  selector: 'app-today',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, Avatar, Button, Icon, Badge, Card, CardHead, Empty, Skeleton, MoodFace, Ring, CountUp, Reveal, Ripple, Tilt],
  template: `
    <div class="page">
      @if (loading()) {
        <div class="stack-lg"><app-skeleton [height]="220" /><div class="grid grid-2"><app-skeleton [height]="180" /><app-skeleton [height]="180" /></div></div>
      } @else if (profile() && !profile()!.onboardingComplete) {
        <section class="hero welcome" appReveal>
          <div class="grow stack">
            <span class="eyebrow-row">Bienvenue</span>
            <h1>Faisons connaissance, {{ firstName() }}.</h1>
            <p class="lead muted">Cinq courtes questions pour vous proposer les thérapeutes qui vous correspondent. Environ quatre minutes ; vous pouvez vous arrêter et reprendre plus tard.</p>
            <div class="row wrap">
              <app-button variant="primary" size="lg" iconTrailing="ArrowRight" routerLink="/app/onboarding">Commencer</app-button>
              <app-button variant="quiet" icon="LifeBuoy" routerLink="/app/safety">Besoin d’aide tout de suite ?</app-button>
            </div>
          </div>
          <app-avatar who="neutral" [size]="150" expr="happy" />
        </section>
      } @else {
        <!-- ============================================================ hero -->
        <section class="hero top" data-note="today.hero" appReveal>
          <div class="grow">
            <p class="date">{{ todayLabel }}</p>
            <h1>{{ hello }}, <span class="gradient-text">{{ firstName() }}</span>.</h1>
            <p class="lead muted sub">{{ heroLine() }}</p>
            <div class="quick-mood" role="group" aria-label="Comment vous sentez-vous maintenant ?">
              <span class="small strong">Comment vous sentez-vous ?</span>
              <div class="faces">
                @for (f of faces; track f.value; let i = $index) {
                  <button type="button" class="face" appRipple [style.--i]="i" (click)="quickMood(f.value)" [attr.aria-label]="f.label" [title]="f.label">
                    <app-mood-face [value]="f.value" [size]="38" />
                  </button>
                }
              </div>
            </div>
          </div>
          <div class="hero-side">
            <app-mood-face [value]="lastMood() ?? 6" [size]="128" />
            <div class="streak">
              <app-ring [value]="streak()" [max]="7" [size]="64" [stroke]="7" label="Bilans cette semaine" />
              <div><b [appCountUp]="streak()"></b><span class="caption">bilans sur 7 jours</span></div>
            </div>
          </div>
        </section>

        <!-- ============================================================ quick actions -->
        <nav class="quick" aria-label="Actions rapides" data-note="today.quick">
          @for (q of quick; track q.label; let i = $index) {
            <a class="q" [routerLink]="q.link" [queryParams]="q.query" appTilt="8" [appReveal]="i + 1" [style.--h]="q.hue">
              <span class="qi"><app-icon [name]="q.icon" [size]="20" /></span>
              <span class="strong">{{ q.label }}</span>
              <span class="caption">{{ q.hint }}</span>
            </a>
          }
        </nav>

        <div class="cols">
          <div class="stack-lg">
            <!-- ============================================================ next appointment -->
            <app-card [raised]="true" data-note="today.next" appReveal="2">
              <app-card-head title="Votre prochain rendez-vous" icon="CalendarClock">
                <a routerLink="/app/appointments" class="small">Tous les rendez-vous</a>
              </app-card-head>
              @if (nextAppointment(); as a) {
                <div class="next">
                  <div class="when">
                    <span class="day">{{ capital(friendlyDay(a.startsAt)) }}</span>
                    <span class="hour">{{ time(a.startsAt) }}</span>
                    <span class="caption">{{ humanise(a.format) }} · 50 min</span>
                  </div>
                  <div class="countdown" aria-label="Temps restant">
                    @for (u of countdown(); track u.label) {
                      <div class="unit"><b>{{ u.value }}</b><span>{{ u.label }}</span></div>
                    }
                  </div>
                  <div class="with">
                    <app-avatar [who]="a.therapistId" [size]="52" />
                    <div class="grow"><p class="strong">{{ therapistName() }}</p><p class="caption">{{ a.status === 'REQUESTED' ? 'En attente de confirmation' : 'Confirmé' }}</p></div>
                    @if (a.status === 'REQUESTED') { <app-badge tone="caution">À confirmer</app-badge> } @else { <app-badge tone="positive">Confirmé</app-badge> }
                  </div>
                </div>
                <div class="row wrap actions">
                  @if (joinable()) {
                    <app-button variant="primary" [icon]="a.format === 'AUDIO' ? 'Phone' : 'Video'" [routerLink]="['/app/session', a.appointmentId]">Rejoindre la séance</app-button>
                  } @else if (a.status === 'CONFIRMED' && a.format !== 'TEXT') {
                    <app-button variant="tinted" icon="ListChecks" [routerLink]="['/app/session', a.appointmentId]">Préparer ce dont je veux parler</app-button>
                  } @else {
                    <app-button variant="tinted" icon="NotebookPen" routerLink="/app/journal" [queryParams]="{ ecrire: 1 }">Préparer ce que je veux dire</app-button>
                  }
                  <app-button variant="quiet" icon="MessageCircle" routerLink="/app/messages">Écrire à {{ therapistFirst() }}</app-button>
                </div>
              } @else {
                <app-empty icon="CalendarPlus" title="Aucun rendez-vous prévu" hint="Choisissez un créneau quand vous êtes prêt·e : les disponibilités de votre thérapeute sont à jour.">
                  <app-button variant="primary" routerLink="/app/appointments">Prendre rendez-vous</app-button>
                </app-empty>
              }
            </app-card>

            <!-- ============================================================ mood -->
            <app-card data-note="today.mood" appReveal="3">
              <app-card-head title="Votre humeur ces deux dernières semaines" icon="Activity" [subtitle]="trend()">
                <a routerLink="/app/insights" class="small">Tendances</a>
              </app-card-head>
              @if (bars().length) {
                <div class="bars" role="img" [attr.aria-label]="'Humeur des 14 derniers bilans : ' + bars().map(b => b.value).join(', ')">
                  @for (b of bars(); track $index; let i = $index) {
                    <div class="bar" [class.today]="b.last" [style.--h.%]="b.height" [style.--i]="i" [title]="b.label + ' · ' + b.value + '/10'">
                      <i></i><span class="v">{{ b.value }}</span><span class="d">{{ b.day }}</span>
                    </div>
                  }
                </div>
              } @else {
                <app-empty icon="Activity" title="Pas encore de bilan" hint="Un bilan prend trente secondes. Après quelques jours, une tendance apparaît ici." />
              }
            </app-card>

            <!-- ============================================================ journal -->
            <app-card appReveal="4">
              <app-card-head title="Dans votre journal" icon="NotebookPen" subtitle="Privé — rien n’est partagé sans votre accord, entrée par entrée.">
                <app-button size="sm" variant="tinted" icon="Plus" routerLink="/app/journal" [queryParams]="{ ecrire: 1 }">Écrire</app-button>
              </app-card-head>
              @if (entries().length) {
                <ul class="entries">
                  @for (e of entries().slice(0, 3); track e.entryId; let i = $index) {
                    <li [appReveal]="i">
                      <a routerLink="/app/journal" class="entry">
                        <span class="mood-dot" [style.--m]="e.mood ?? 5">{{ e.mood ?? '·' }}</span>
                        <span class="grow"><span class="strong truncate block">{{ e.title || 'Sans titre' }}</span><span class="small muted clamp">{{ e.body }}</span></span>
                        <span class="caption nowrap">{{ ago(e.createdAt) }}</span>
                      </a>
                    </li>
                  }
                </ul>
              } @else {
                <app-empty icon="Feather" title="Votre journal est vide" hint="Quelques lignes suffisent. Personne ne les lira sans votre accord." />
              }
            </app-card>
          </div>

          <div class="stack-lg">
            <!-- ============================================================ to do -->
            <app-card appReveal="3" data-note="today.todo">
              <app-card-head title="À faire" icon="ListChecks" />
              <ul class="todo">
                @for (t of todos(); track t.label; let i = $index) {
                  <li [appReveal]="i">
                    <a [routerLink]="t.link" class="t" [class.urgent]="t.urgent">
                      <span class="ti"><app-icon [name]="t.icon" [size]="17" /></span>
                      <span class="grow"><span class="strong block">{{ t.label }}</span><span class="caption">{{ t.hint }}</span></span>
                      <app-icon name="ChevronRight" [size]="16" />
                    </a>
                  </li>
                } @empty {
                  <li class="done-all"><span class="big"><app-icon name="Leaf" [size]="30" /></span><p class="strong">Rien d’urgent.</p><p class="small muted">Prenez soin de vous.</p></li>
                }
              </ul>
            </app-card>

            <!-- ============================================================ therapist -->
            @if (therapist(); as t) {
              <app-card [accent]="true" appReveal="4">
                <div class="tcard">
                  <app-avatar [who]="t.therapistId" [size]="64" [live]="true" />
                  <div class="grow">
                    <p class="caption">Votre thérapeute</p>
                    <p class="strong lead">{{ t.displayName }}</p>
                    <p class="small muted">{{ approachLine() }}</p>
                  </div>
                </div>
                <div class="row wrap" style="margin-top: var(--s-4)">
                  <app-button size="sm" variant="secondary" icon="MessageCircle" routerLink="/app/messages">Message</app-button>
                  <app-button size="sm" variant="quiet" icon="ShieldCheck" routerLink="/app/care">Ce qu’il voit</app-button>
                </div>
              </app-card>
            }

            <!-- ============================================================ suggestions -->
            @if (suggested().length) {
              <app-card appReveal="5">
                <app-card-head title="Pour vous, aujourd’hui" icon="Sparkles" subtitle="Choisi d’après vos objectifs, pas d’après vos écrits." />
                <ul class="sugg">
                  @for (c of suggested().slice(0, 3); track c.itemId) {
                    <li><a routerLink="/app/library" [queryParams]="{ item: c.itemId }" class="s">
                      <span class="si" [attr.data-type]="c.type"><app-icon [name]="iconFor(c.type)" [size]="17" /></span>
                      <span class="grow"><span class="strong block">{{ c.title }}</span><span class="caption">{{ humanise(c.type) }} · {{ c.durationMinutes }} min</span></span>
                    </a></li>
                  }
                </ul>
              </app-card>
            }

            <a class="sos" routerLink="/app/safety" appReveal="6">
              <span class="beat"><app-icon name="LifeBuoy" [size]="18" /></span>
              <span class="grow"><span class="strong block">Ça ne va pas du tout ?</span><span class="small">Numéros d’urgence et exercices pour tout de suite.</span></span>
              <app-icon name="ArrowRight" [size]="18" />
            </a>
          </div>
        </div>
      }
    </div>
  `,
  styles: `
    .welcome { display: flex; align-items: center; gap: var(--s-8); padding: var(--s-10); }
    .welcome h1 { font-size: 40px; }
    .top { display: flex; gap: var(--s-8); align-items: center; padding: var(--s-8) var(--s-10); }
    .date { font-size: var(--t-small); font-weight: 650; color: var(--accent-ink); }
    .top h1 { font-size: clamp(32px, 4vw, 46px); margin: 4px 0 6px; }
    .sub { max-width: 560px; }
    .quick-mood { margin-top: var(--s-6); display: flex; align-items: center; gap: var(--s-4); flex-wrap: wrap; }
    .faces { display: flex; gap: 6px; padding: 6px; border-radius: 999px; background: var(--glass); backdrop-filter: blur(10px); border: 1px solid var(--accent-line); }
    .face { width: 48px; height: 48px; border-radius: 50%; border: 0; background: transparent; cursor: pointer; padding: 0; display: grid; place-items: center; transition: transform .35s var(--ease-spring), background var(--base);
      animation: pop .6s var(--ease-spring) calc(.4s + var(--i) * 70ms) both; }
    .face:hover { transform: scale(1.22) translateY(-4px); background: var(--surface); }
    .face:active { transform: scale(.95); }
    @keyframes pop { from { opacity: 0; transform: scale(.3); } }
    .hero-side { display: grid; justify-items: center; gap: var(--s-3); }
    .streak { display: flex; align-items: center; gap: var(--s-3); padding: 8px 14px 8px 8px; border-radius: 999px; background: var(--glass); border: 1px solid var(--accent-line); }
    .streak b { font-size: 20px; display: block; line-height: 1; }

    .quick { display: grid; grid-template-columns: repeat(4, 1fr); gap: var(--s-3); margin: var(--s-6) 0; }
    .q { display: grid; gap: 4px; padding: var(--s-4) var(--s-5); border-radius: 20px; background: var(--surface); border: 1px solid var(--line); color: var(--ink); text-decoration: none !important; box-shadow: var(--shadow-sm); }
    .q:hover { border-color: var(--accent-line); box-shadow: var(--shadow-md); }
    .qi { width: 40px; height: 40px; border-radius: 13px; display: grid; place-items: center; margin-bottom: 6px; color: #fff; background: linear-gradient(135deg, hsl(var(--h) 46% 50%), hsl(calc(var(--h) + 6) 58% 70%)); box-shadow: 0 8px 18px hsl(var(--h) 46% 50% / .28); }
    .q:hover .qi { animation: wiggle .5s var(--ease-spring); }
    @keyframes wiggle { 30% { transform: rotate(-10deg) scale(1.1); } 60% { transform: rotate(6deg); } }

    .cols { display: grid; grid-template-columns: minmax(0, 1.55fr) minmax(0, 1fr); gap: var(--s-6); align-items: start; }
    .next { display: grid; grid-template-columns: auto 1fr; gap: var(--s-4) var(--s-6); align-items: center; }
    .when { display: grid; }
    .day { font-size: var(--t-small); font-weight: 700; color: var(--accent-ink); }
    .hour { font-size: 40px; font-weight: 700; letter-spacing: -0.04em; line-height: 1.05; font-family: var(--font-display); }
    .countdown { display: flex; gap: var(--s-2); justify-content: flex-end; }
    .unit { display: grid; justify-items: center; min-width: 62px; padding: 10px 8px; border-radius: 16px; background: var(--grad-soft); border: 1px solid var(--accent-line); }
    .unit b { font-size: 24px; font-variant-numeric: tabular-nums; line-height: 1.1; }
    .unit span { font-size: 11px; color: var(--ink-tertiary); font-weight: 650; text-transform: uppercase; letter-spacing: .05em; }
    .with { grid-column: 1 / -1; display: flex; align-items: center; gap: var(--s-3); padding: var(--s-3); border-radius: 16px; background: var(--bg-sunken); }
    .actions { margin-top: var(--s-4); }

    .bars { display: grid; grid-template-columns: repeat(14, 1fr); gap: 6px; height: 170px; align-items: end; padding-top: 18px; }
    .bar { position: relative; height: 100%; display: flex; flex-direction: column; justify-content: flex-end; align-items: center; }
    .bar i { width: 100%; max-width: 30px; height: var(--h); border-radius: 9px 9px 5px 5px; background: linear-gradient(180deg, #BBA5E6, #7E57C2); transform-origin: bottom; animation: grow .8s var(--ease-spring) calc(.2s + var(--i) * 45ms) both; transition: filter var(--base); }
    .bar.today i { background: var(--grad); box-shadow: 0 6px 16px rgba(126, 87, 194, .35); }
    .bar:hover i { filter: brightness(1.1) saturate(1.2); }
    .bar .v { position: absolute; bottom: calc(var(--h) + 18px); font-size: 11px; font-weight: 700; color: var(--ink-secondary); opacity: 0; transition: opacity var(--base); }
    .bar:hover .v, .bar.today .v { opacity: 1; }
    .bar .d { font-size: 10.5px; color: var(--ink-tertiary); margin-top: 6px; height: 14px; }
    @keyframes grow { from { transform: scaleY(0); } }

    .entries, .todo, .sugg { display: grid; gap: 4px; }
    .entry, .t, .s { display: flex; align-items: center; gap: var(--s-3); padding: 10px 12px; border-radius: 14px; color: var(--ink); text-decoration: none !important; transition: background var(--fast), transform .3s var(--ease-out); }
    .entry:hover, .t:hover, .s:hover { background: var(--surface-hover); transform: translateX(3px); }
    .mood-dot { width: 36px; height: 36px; border-radius: 12px; display: grid; place-items: center; font-weight: 700; font-size: 14px; flex: none; color: #fff; background: hsl(calc(260 - (10 - var(--m)) * 22) 70% 64%); }
    .block { display: block; }
    .clamp { display: -webkit-box; -webkit-line-clamp: 1; -webkit-box-orient: vertical; overflow: hidden; }
    .nowrap { white-space: nowrap; }
    .ti { width: 36px; height: 36px; border-radius: 12px; display: grid; place-items: center; background: var(--accent-tint); color: var(--accent-ink); flex: none; }
    .t.urgent .ti { background: var(--caution-tint); color: var(--caution); }
    .done-all { display: grid; justify-items: center; padding: var(--s-5); text-align: center; }
    .big { width: 60px; height: 60px; border-radius: 50%; display: grid; place-items: center; background: var(--positive-tint); color: var(--positive); animation: float-y 3s ease-in-out infinite; margin-bottom: 6px; }
    .tcard { display: flex; gap: var(--s-4); align-items: center; }
    .si { width: 36px; height: 36px; border-radius: 12px; display: grid; place-items: center; background: #e9f7f1; color: #1f8a5c; flex: none; }
    .si[data-type='ARTICLE'] { background: #eef3ff; color: #3d64c9; }
    .si[data-type='AUDIO'], .si[data-type='VIDEO'] { background: #fff1e6; color: #b5641a; }
    .sos { display: flex; align-items: center; gap: var(--s-3); padding: var(--s-4) var(--s-5); border-radius: 20px; background: linear-gradient(135deg, #fff0f3, #ffe6ee); border: 1px solid #ffd0dc; color: var(--critical-ink); text-decoration: none !important; transition: transform .3s var(--ease-out), box-shadow var(--base); }
    :host-context([data-theme='dark']) .sos { background: var(--critical-tint); border-color: #5a2a36; }
    .sos:hover { transform: translateY(-2px); box-shadow: 0 10px 24px rgba(214, 63, 79, .16); }
    .beat { width: 40px; height: 40px; border-radius: 50%; background: var(--rose); color: #fff; display: grid; place-items: center; animation: breathe 2.6s ease-in-out infinite; flex: none; }

    @media (max-width: 1100px) { .cols { grid-template-columns: 1fr; } }
    @media (max-width: 820px) { .quick { grid-template-columns: 1fr 1fr; } .top { flex-direction: column; align-items: flex-start; padding: var(--s-6); } .next { grid-template-columns: 1fr; } .countdown { justify-content: flex-start; } .welcome { flex-direction: column-reverse; padding: var(--s-6); } }
  `,
})
export class Today {
  private readonly api = inject(Api);
  private readonly auth = inject(Auth);
  private readonly router = inject(Router);

  protected readonly friendlyDay = friendlyDay;
  protected readonly time = time;
  protected readonly humanise = humanise;
  protected readonly ago = ago;
  protected readonly capital = capital;
  protected readonly faces = FACES;
  protected readonly hello = greeting();
  protected readonly todayLabel = capital(new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date()));
  protected readonly quick = [
    { label: 'Respirer', hint: 'Une minute pour se poser', icon: 'Wind', link: '/app/check-in', query: { respirer: 1 }, hue: 262 },
    { label: 'Faire mon bilan', hint: '30 secondes', icon: 'HeartPulse', link: '/app/check-in', query: {}, hue: 250 },
    { label: 'Écrire', hint: 'Dans mon journal privé', icon: 'PenLine', link: '/app/journal', query: { ecrire: 1 }, hue: 276 },
    { label: 'Demander', hint: 'À l’assistant, sur mes écrits', icon: 'Sparkles', link: '/app/assistant', query: {}, hue: 282 },
  ];

  protected readonly loading = signal(true);
  protected readonly profile = signal<PatientProfile | null>(null);
  protected readonly care = signal<MyCare | null>(null);
  protected readonly therapist = signal<TherapistProfile | null>(null);
  protected readonly appointments = signal<Appointment[]>([]);
  protected readonly checkIns = signal<CheckIn[]>([]);
  protected readonly entries = signal<JournalEntry[]>([]);
  protected readonly suggested = signal<ContentItem[]>([]);
  protected readonly goals = signal<Goal[]>([]);
  protected readonly assignments = signal<Assignment[]>([]);
  protected readonly conversations = signal<Conversation[]>([]);
  private readonly now = signal(Date.now());

  protected readonly firstName = computed(() => (NAMES[this.auth.me()?.id ?? ''] ?? 'vous').split(' ')[0]);

  protected readonly nextAppointment = computed(() => {
    const now = this.now();
    return this.appointments()
      .filter((a) => ['CONFIRMED', 'REQUESTED'].includes(a.status))
      .filter((a) => new Date(a.endsAt).getTime() > now)
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt))[0];
  });

  protected readonly joinable = computed(() => {
    const a = this.nextAppointment();
    if (!a || a.status !== 'CONFIRMED') return false;
    // Same rule as the waiting room: the room opens fifteen minutes before the start.
    return new Date(a.startsAt).getTime() - this.now() < 15 * 60_000;
  });

  protected readonly countdown = computed(() => {
    const a = this.nextAppointment();
    if (!a) return [];
    let ms = Math.max(0, new Date(a.startsAt).getTime() - this.now());
    const d = Math.floor(ms / 86_400_000);
    ms -= d * 86_400_000;
    const h = Math.floor(ms / 3_600_000);
    ms -= h * 3_600_000;
    const m = Math.floor(ms / 60_000);
    return d > 0 ? [{ value: d, label: 'jours' }, { value: h, label: 'heures' }] : [{ value: h, label: 'heures' }, { value: m, label: 'min' }];
  });

  protected readonly therapistName = computed(() => this.therapist()?.displayName ?? 'votre thérapeute');
  protected readonly therapistFirst = computed(() => this.therapistName().split(' ')[0]);
  protected readonly approachLine = computed(() => (this.therapist()?.approaches ?? []).slice(0, 2).map(humanise).join(' · ') || 'Psychologue');

  protected readonly sorted = computed(() => [...this.checkIns()].sort((a, b) => a.occurredAt.localeCompare(b.occurredAt)));
  protected readonly lastMood = computed(() => this.sorted().at(-1)?.mood ?? null);

  protected readonly streak = computed(() => {
    const since = this.now() - 7 * 86_400_000;
    return new Set(this.checkIns().filter((c) => new Date(c.occurredAt).getTime() > since).map((c) => c.occurredAt.slice(0, 10))).size;
  });

  protected readonly bars = computed(() => {
    const recent = this.sorted().slice(-14);
    return recent.map((c, i) => ({
      value: c.mood ?? 0,
      height: Math.max(6, ((c.mood ?? 0) / 10) * 100),
      label: new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric' }).format(new Date(c.occurredAt)),
      day: new Intl.DateTimeFormat('fr-FR', { weekday: 'narrow' }).format(new Date(c.occurredAt)),
      last: i === recent.length - 1,
    }));
  });

  protected readonly trend = computed(() => {
    const moods = this.sorted().map((c) => c.mood).filter((m): m is number => m != null);
    if (moods.length < 6) return 'Encore quelques bilans pour voir une tendance.';
    const avg = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;
    const recent = avg(moods.slice(-7));
    const before = avg(moods.slice(-14, -7));
    const delta = recent - before;
    const d = Math.abs(delta).toLocaleString('fr-FR', { maximumFractionDigits: 1 });
    if (delta > 0.4) return `En hausse de ${d} point sur la semaine — moyenne ${recent.toLocaleString('fr-FR', { maximumFractionDigits: 1 })}/10.`;
    if (delta < -0.4) return `En baisse de ${d} point cette semaine. C’est utile à dire en séance.`;
    return `Stable — autour de ${recent.toLocaleString('fr-FR', { maximumFractionDigits: 1 })}/10.`;
  });

  protected readonly heroLine = computed(() => {
    const a = this.nextAppointment();
    const unread = this.conversations().reduce((n, c) => n + (c.unreadCount ?? 0), 0);
    const parts: string[] = [];
    if (a) parts.push(`Séance ${friendlyDay(a.startsAt).toLowerCase()} à ${time(a.startsAt)}`);
    if (unread) parts.push(`${unread} message${unread > 1 ? 's' : ''} de ${this.therapistFirst()}`);
    return parts.length ? capital(parts.join(' · ')) + '.' : 'Rien n’est prévu aujourd’hui. Une petite chose pour vous, peut-être ?';
  });

  protected readonly todos = computed(() => {
    const items: { label: string; hint: string; icon: string; link: string; urgent?: boolean }[] = [];
    const today = new Date().toISOString().slice(0, 10);
    if (!this.checkIns().some((c) => c.occurredAt.slice(0, 10) === today)) {
      items.push({ label: 'Bilan du jour', hint: 'Trente secondes, cinq curseurs', icon: 'HeartPulse', link: '/app/check-in' });
    }
    for (const w of this.assignments().filter((x) => x.status === 'ASSIGNED' || x.status === 'IN_PROGRESS')) {
      const days = w.dueAt ? Math.ceil((new Date(w.dueAt).getTime() - this.now()) / 86_400_000) : null;
      items.push({
        label: TEMPLATE_TITLES[w.templateId] ?? 'Une fiche à remplir',
        hint: days === null ? 'Sans échéance' : days < 0 ? 'En retard — ce n’est pas grave, reprenez-la' : days === 0 ? 'À rendre aujourd’hui' : `À rendre dans ${days} jour${days > 1 ? 's' : ''}`,
        icon: 'ClipboardList', link: '/app/worksheets', urgent: days !== null && days <= 1,
      });
    }
    const unread = this.conversations().reduce((n, c) => n + (c.unreadCount ?? 0), 0);
    if (unread) items.push({ label: `${unread} message non lu${unread > 1 ? 's' : ''}`, hint: `De ${this.therapistName()}`, icon: 'MessageCircle', link: '/app/messages' });
    const active = this.goals().filter((g) => g.status === 'ACTIVE').length;
    if (active) items.push({ label: `${active} objectif${active > 1 ? 's' : ''} en cours`, hint: 'Noter un petit pas', icon: 'Target', link: '/app/goals' });
    return items;
  });

  constructor() {
    const timer = setInterval(() => this.now.set(Date.now()), 30_000);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
    this.load();
  }

  protected iconFor(type: string): string {
    return type === 'ARTICLE' ? 'BookOpen' : type === 'AUDIO' ? 'Headphones' : type === 'VIDEO' ? 'PlayCircle' : 'Wind';
  }

  protected quickMood(value: number): void {
    void this.router.navigate(['/app/check-in'], { queryParams: { humeur: value } });
  }

  private load(): void {
    const patientId = this.auth.me()?.id;
    this.api.get<PatientProfile>('/patients/me/profile').subscribe({
      next: (profile) => {
        this.profile.set(profile);
        this.loading.set(false);
        if (profile.onboardingComplete) this.loadRest(patientId);
      },
      error: () => this.loading.set(false),
    });
  }

  private loadRest(patientId: string | undefined): void {
    this.api.get<MyCare>('/care/relationships/me').subscribe({
      next: (care) => {
        this.care.set(care);
        const therapistId = care.active?.therapistId;
        if (therapistId) this.api.get<TherapistProfile>(`/therapists/${therapistId}`).subscribe({ next: (t) => this.therapist.set(t), error: () => {} });
      },
      error: () => {},
    });
    this.api.get<Appointment[]>('/appointments').subscribe({ next: (l) => this.appointments.set(l), error: () => {} });
    if (patientId) {
      this.api.get<CheckIn[]>(`/patients/${patientId}/checkins`).subscribe({ next: (l) => this.checkIns.set(l), error: () => {} });
      this.api.get<Goal[]>(`/patients/${patientId}/goals`).subscribe({ next: (l) => this.goals.set(l), error: () => {} });
    }
    this.api.get<JournalEntry[]>('/journal/entries').subscribe({ next: (l) => this.entries.set(l), error: () => {} });
    this.api.get<ContentItem[]>('/content/recommended', { limit: 4 }).subscribe({ next: (l) => this.suggested.set(l), error: () => {} });
    this.api.get<Assignment[]>('/worksheets/assignments').subscribe({ next: (l) => this.assignments.set(l), error: () => {} });
    this.api.get<Conversation[]>('/conversations').subscribe({ next: (l) => this.conversations.set(l), error: () => {} });
  }
}

const TEMPLATE_TITLES: Record<string, string> = {
  'tpl-tcc': 'Restructuration des pensées',
  'tpl-sommeil': 'Journal de sommeil',
  'tpl-lettre': 'Lettre à la personne disparue',
  'tpl-valeurs': 'Mes valeurs (ACT)',
};
