import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Api, describe } from '../../core/api';
import { date, humanise, money } from '../../core/format';
import type { MatchRun, MyCare, Recommendation, TherapistProfile } from '../../core/models';
import { Toasts } from '../../core/toast';
import { SCOPES } from '../../core/vocab';
import { Avatar } from '../../ui/avatar';
import { Button } from '../../ui/button';
import { Confirm, Dialog } from '../../ui/dialog';
import { Field, Toggle } from '../../ui/field';
import { Icon } from '../../ui/icon';
import { Reveal, Tilt } from '../../ui/motion';
import { Card, CardHead, Skeleton } from '../../ui/surfaces';
import { Ring } from '../../ui/visuals';

const SCOPE_ICON: Record<string, string> = { INTAKE: 'ClipboardList', MOOD: 'HeartPulse', GOALS: 'Target', WORKSHEETS: 'FileText', SESSION_SUMMARIES: 'ScrollText' };
const NEVER = [
  { icon: 'NotebookPen', label: 'Votre journal', hint: 'sauf les entrées que vous partagez, une par une' },
  { icon: 'Sparkles', label: 'Vos questions à l’assistant IA', hint: 'jamais, sous aucune forme' },
  { icon: 'CreditCard', label: 'Vos moyens de paiement', hint: 'jamais' },
];

/**
 * Trouver, garder et changer de thérapeute.
 *
 * <p>Deux choses ont un traitement particulier. La mise en relation montre son raisonnement — le
 * détail par critère et l'avertissement du backend — parce qu'une recommandation que l'on ne peut
 * pas interroger n'est qu'une affirmation. Et les autorisations sont présentées comme cinq
 * décisions séparées, chacune décrite simplement, à côté de ce qui reste toujours invisible.
 */
@Component({
  selector: 'app-care',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, Avatar, Button, Confirm, Dialog, Field, Toggle, Icon, Reveal, Tilt, Card, CardHead, Skeleton, Ring],
  template: `
    <div class="page">
      <header class="page-head" appReveal>
        <div>
          <span class="eyebrow-row">Mon suivi</span>
          <h1>{{ active() ? 'Mon thérapeute' : 'Trouver mon thérapeute' }}</h1>
          <p>{{ active() ? 'Avec qui vous travaillez, et ce qu’il ou elle peut voir.' : 'Trois propositions, chacune avec ses raisons. C’est vous qui choisissez.' }}</p>
        </div>
      </header>

      @if (loading()) {
        <div class="grid grid-2"><app-skeleton [height]="320" /><app-skeleton [height]="320" /></div>
      } @else if (active(); as rel) {
        <div class="layout">
          <!-- ============================================================ profile -->
          <section class="profile" appReveal="1">
            <div class="p-hero">
              <app-avatar [who]="rel.therapistId" [size]="110" [live]="true" />
              <div class="grow">
                <p class="caption">Votre thérapeute depuis le {{ date(rel.startedAt) }}</p>
                <h2>{{ therapist()?.displayName }}</h2>
                <div class="row wrap meta">
                  <span class="stars" [attr.aria-label]="'Note ' + (therapist()?.aggregateRating ?? 0) + ' sur 5'">
                    @for (s of [1, 2, 3, 4, 5]; track s) { <app-icon name="Star" [size]="15" [class.on]="s <= Math.round(therapist()?.aggregateRating ?? 0)" /> }
                  </span>
                  <span class="small muted">{{ therapist()?.reviewCount }} avis · {{ years(therapist()?.yearsExperience) }} d’expérience</span>
                </div>
              </div>
            </div>
            <p class="bio">{{ therapist()?.bio }}</p>
            <div class="facts">
              <div><span class="caption">Accompagne</span><div class="chips">@for (s of therapist()?.specializations ?? []; track s) { <span class="chip-soft">{{ humanise(s) }}</span> }</div></div>
              <div><span class="caption">Approches</span><div class="chips">@for (s of therapist()?.approaches ?? []; track s) { <span class="tagline">{{ humanise(s) }}</span> }</div></div>
              <div><span class="caption">Séances</span><div class="chips">@for (t of therapist()?.sessionTypes ?? []; track t.format) { <span class="tagline">{{ humanise(t.format) }} · {{ money(t.priceMinor, t.currency) }}</span> }</div></div>
            </div>
            @if (therapist()?.credentials?.length) {
              <ul class="creds">
                @for (c of therapist()!.credentials!; track c.title) {
                  <li><span class="seal"><app-icon name="BadgeCheck" [size]="16" /></span><span class="grow"><span class="strong small">{{ c.title }}</span><span class="caption block">{{ c.institution }}{{ c.year ? ' · ' + c.year : '' }}</span></span></li>
                }
              </ul>
              <p class="caption verified"><app-icon name="ShieldCheck" [size]="13" /> Diplômes et inscription vérifiés par l’équipe Theraply.</p>
            }
            <div class="row wrap p-actions">
              <app-button variant="primary" icon="MessageCircle" routerLink="/app/messages">Écrire</app-button>
              <app-button variant="secondary" icon="CalendarPlus" routerLink="/app/appointments">Prendre rendez-vous</app-button>
              <span class="grow"></span>
              <app-button variant="quiet" icon="Repeat" (click)="changing.set(true)">Changer de thérapeute</app-button>
            </div>
          </section>

          <!-- ============================================================ privacy -->
          <section class="privacy" appReveal="2" data-note="care.scopes">
            <app-card [raised]="true">
              <app-card-head [title]="'Ce que ' + firstName() + ' peut voir'" icon="Eye" subtitle="Chaque accès se règle séparément et prend effet immédiatement." />
              <ul class="scopes">
                @for (s of scopes; track s.value; let i = $index) {
                  <li class="scope" [class.on]="hasScope(s.value)" [appReveal]="i">
                    <span class="si"><app-icon [name]="scopeIcon(s.value)" [size]="18" /></span>
                    <div class="grow"><p class="strong small">{{ s.label }}</p><p class="caption">{{ s.explains }}</p></div>
                    <span class="eye" [class.open]="hasScope(s.value)" aria-hidden="true"><app-icon [name]="hasScope(s.value) ? 'Eye' : 'EyeOff'" [size]="16" /></span>
                    <app-toggle [checked]="hasScope(s.value)" [label]="s.label" [changed]="scopeChanged(s.value)" />
                  </li>
                }
              </ul>
              <div class="never" data-note="care.never">
                <p class="strong small"><app-icon name="Lock" [size]="14" /> Jamais visible, quels que soient ces réglages</p>
                <ul>
                  @for (n of never; track n.label) {
                    <li><app-icon [name]="n.icon" [size]="15" /><span><b>{{ n.label }}</b> — {{ n.hint }}</span></li>
                  }
                </ul>
              </div>
            </app-card>
            <button type="button" class="end" (click)="ending.set(true)"><app-icon name="CircleStop" [size]="15" /> Mettre fin au suivi</button>
          </section>
        </div>
      } @else {
        <!-- ============================================================ matching -->
        @if (!run() && !matching()) {
          <section class="hero match-hero" appReveal="1" data-note="care.matching">
            <div class="grow stack">
              <h2>Nous avons trois personnes à vous proposer.</h2>
              <p class="lead muted">La proposition s’appuie sur vos réponses d’accueil : ce qui vous amène, le format souhaité, la langue. Chaque résultat explique pourquoi il est là.</p>
              <div class="row"><app-button variant="primary" size="lg" icon="Sparkles" (click)="findMatches()">Voir mes propositions</app-button></div>
            </div>
            <div class="constellation" aria-hidden="true">
              @for (w of ['salma', 'mehdi', 'nour', 'amel', 'youssef']; track w; let i = $index) { <span class="star s{{ i }}"><app-avatar [who]="w" [size]="44" /></span> }
            </div>
          </section>
        } @else if (matching()) {
          <section class="searching" aria-live="polite">
            <div class="radar"><i></i><i></i><i></i><span class="core"><app-icon name="Search" [size]="26" /></span></div>
            <p class="lead">On compare vos réponses aux profils disponibles…</p>
            <p class="caption">Préoccupations · format · langue · approche · disponibilité</p>
          </section>
        } @else if (run(); as r) {
          <div class="notice notice-accent disclaimer" appReveal><app-icon name="Info" [size]="16" /><span>{{ r.disclaimer }}</span></div>
          <div class="matches">
            @for (m of r.recommendations; track m.therapistId; let i = $index) {
              <article class="match" [class.first]="i === 0" appTilt="4" [appReveal]="i + 1">
                @if (i === 0) { <span class="ribbon">Le plus proche de vos réponses</span> }
                <div class="m-head">
                  <app-avatar [who]="m.therapistId" [size]="72" />
                  <div class="grow"><h3>{{ m.displayName }}</h3><p class="caption">{{ years(m.yearsExperience) }} d’expérience · dès {{ money(m.lowestPriceMinor, m.currency) }}</p></div>
                  <div class="score"><app-ring [value]="pct(m.score)" [max]="100" [size]="64" [stroke]="7" /><b>{{ pct(m.score) }}<small>%</small></b></div>
                </div>
                <ul class="reasons">
                  @for (reason of m.reasons ?? []; track reason) { <li><app-icon name="Check" [size]="15" />{{ reason }}</li> }
                </ul>
                <div class="chips">@for (s of m.specializations ?? []; track s) { <span class="chip-soft">{{ humanise(s) }}</span> }</div>
                <div class="row m-foot">
                  <app-button size="sm" variant="quiet" icon="ChartBar" (click)="explain.set(m)">Comment ce score est calculé</app-button>
                  <span class="grow"></span>
                  <app-button size="sm" [variant]="i === 0 ? 'primary' : 'secondary'" (click)="choosing.set(m)">Choisir</app-button>
                </div>
              </article>
            }
          </div>
          <p class="center small muted again"><button type="button" class="link" (click)="findMatches()">Relancer la recherche</button></p>
        }
      }
    </div>

    @if (explain(); as m) {
      <app-dialog [title]="'Pourquoi ' + m.displayName + ' ?'" subtitle="Le score est une moyenne pondérée. Rien d’autre n’entre en compte — ni la note, ni le prix." (dismissed)="explain.set(null)">
        <ul class="factors" data-note="care.explain">
          @for (f of factorList(m); track f.name; let i = $index) {
            <li [style.--i]="i">
              <div class="row-between"><span class="strong small">{{ f.name }}</span><span class="caption">poids {{ pct(f.weight) }} % · score {{ pct(f.score) }} %</span></div>
              <span class="bar"><i [style.width.%]="pct(f.score)" [style.--w]="pct(f.weight) / 45"></i></span>
            </li>
          }
        </ul>
        <p class="total">Total : <b>{{ pct(m.score) }} %</b></p>
      </app-dialog>
    }

    @if (choosing(); as m) {
      <app-dialog [title]="'Commencer avec ' + m.displayName" subtitle="Choisissez ce que cette personne pourra voir. Vous pourrez le changer à tout moment." (dismissed)="choosing.set(null)">
        <ul class="scopes compact">
          @for (s of scopes; track s.value) {
            <li class="scope" [class.on]="draftScopes().includes(s.value)">
              <span class="si"><app-icon [name]="scopeIcon(s.value)" [size]="17" /></span>
              <div class="grow"><p class="strong small">{{ s.label }}</p><p class="caption">{{ s.explains }}</p></div>
              <app-toggle [checked]="draftScopes().includes(s.value)" [label]="s.label" [changed]="draftScopeChanged(s.value)" />
            </li>
          }
        </ul>
        <div footer>
          <app-button variant="quiet" (click)="choosing.set(null)">Annuler</app-button>
          <app-button variant="primary" icon="Check" [busy]="starting()" (click)="confirmChoice()">Commencer le suivi</app-button>
        </div>
      </app-dialog>
    }

    @if (changing()) {
      <app-dialog title="Changer de thérapeute" subtitle="C’est fréquent, et ce n’est jamais un échec : la relation compte autant que la méthode." (dismissed)="changing.set(false)">
        <div class="stack">
          <app-field label="Ce qui ne vous convient pas" hint="Facultatif. Cela aide à mieux vous orienter ; votre thérapeute actuel ne le lit pas." [optional]="true">
            <textarea name="reason" [(ngModel)]="changeReason" rows="3" placeholder="Par exemple : je préférerais quelqu’un spécialisé dans le deuil."></textarea>
          </app-field>
          <div class="notice"><app-icon name="Info" [size]="16" /><span>Le suivi actuel se termine au moment où vous choisissez la nouvelle personne — pas avant. Vos écrits restent à vous.</span></div>
        </div>
        <div footer>
          <app-button variant="quiet" (click)="changing.set(false)">Annuler</app-button>
          <app-button variant="primary" icon="Sparkles" [busy]="starting()" (click)="requestChange()">Voir d’autres propositions</app-button>
        </div>
      </app-dialog>
    }

    @if (ending()) {
      <app-confirm title="Mettre fin au suivi ?" [message]="firstName() + ' n’aura plus accès à vos données à partir de maintenant.'"
        consequence="Les accès sont retirés immédiatement. Les séances à venir sont annulées. Vous pourrez chercher quelqu’un d’autre ensuite."
        confirmLabel="Mettre fin" [busy]="starting()" (confirmed)="endRelationship()" (cancelled)="ending.set(false)" />
    }
  `,
  styles: `
    .layout { display: grid; grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr); gap: var(--s-6); align-items: start; }
    .profile { padding: var(--s-8); border-radius: 28px; background: var(--surface); border: 1px solid var(--line); box-shadow: var(--shadow-md); position: relative; overflow: hidden; }
    .profile::before { content: ''; position: absolute; inset: 0 0 auto; height: 120px; background: var(--grad-soft); z-index: 0; }
    .p-hero { position: relative; display: flex; gap: var(--s-5); align-items: flex-end; }
    .p-hero h2 { font-size: 28px; }
    .meta { gap: 10px; margin-top: 4px; }
    .stars { display: inline-flex; gap: 1px; color: var(--line-strong); }
    .stars .on { color: #f5b42a; }
    .stars .on ::ng-deep svg { fill: currentColor; }
    .bio { margin: var(--s-5) 0; font-size: 15.5px; line-height: 1.7; color: var(--ink-secondary); }
    .facts { display: grid; gap: var(--s-3); }
    .chips { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 4px; }
    .tagline { font-size: 12.5px; font-weight: 600; padding: 4px 10px; border-radius: 999px; background: var(--surface-sunken); color: var(--ink-secondary); }
    .creds { display: grid; gap: 6px; margin-top: var(--s-5); }
    .creds li { display: flex; gap: 10px; align-items: center; padding: 10px 12px; border-radius: 14px; background: var(--bg-sunken); }
    .seal { width: 32px; height: 32px; border-radius: 10px; display: grid; place-items: center; background: var(--positive-tint); color: var(--positive); }
    .block { display: block; }
    .verified { display: flex; gap: 6px; align-items: center; margin-top: 8px; }
    .p-actions { margin-top: var(--s-6); padding-top: var(--s-5); border-top: 1px solid var(--line); gap: 8px; }

    .scopes { display: grid; gap: 8px; }
    .scope { display: flex; gap: var(--s-3); align-items: center; padding: 12px 14px; border-radius: 16px; border: 1px solid var(--line); transition: background .4s var(--ease), border-color .4s; }
    .scope.on { background: var(--accent-wash); border-color: var(--accent-line); }
    .si { width: 38px; height: 38px; border-radius: 12px; display: grid; place-items: center; background: var(--surface-sunken); color: var(--ink-tertiary); flex: none; transition: all .4s var(--ease); }
    .scope.on .si { background: var(--grad); color: #fff; }
    .eye { color: var(--ink-tertiary); transition: transform .4s var(--ease-spring), color .3s; }
    .eye.open { color: var(--accent-ink); transform: scale(1.15); }
    .never { margin-top: var(--s-5); padding: var(--s-4); border-radius: 16px; background: repeating-linear-gradient(135deg, var(--bg-sunken) 0 10px, var(--surface) 10px 20px); border: 1px dashed var(--line-strong); }
    .never .strong { display: flex; gap: 6px; align-items: center; margin-bottom: 8px; }
    .never ul { display: grid; gap: 6px; }
    .never li { display: flex; gap: 8px; align-items: center; font-size: var(--t-small); color: var(--ink-secondary); }
    .end { margin: var(--s-4) auto 0; display: flex; align-items: center; gap: 6px; border: 0; background: none; color: var(--ink-tertiary); font-size: var(--t-small); cursor: pointer; }
    .end:hover { color: var(--critical-ink); }

    .match-hero { display: flex; align-items: center; gap: var(--s-8); padding: var(--s-10); }
    .match-hero h2 { font-size: 30px; }
    .constellation { position: relative; width: 260px; height: 220px; flex: none; }
    .star { position: absolute; animation: float-y 4s ease-in-out infinite; }
    .s0 { left: 10px; top: 20px; } .s1 { left: 120px; top: 0; animation-delay: -1s; } .s2 { left: 200px; top: 70px; animation-delay: -2s; } .s3 { left: 40px; top: 130px; animation-delay: -3s; } .s4 { left: 140px; top: 150px; animation-delay: -1.5s; }
    .searching { display: grid; justify-items: center; gap: var(--s-3); padding: var(--s-16) 0; text-align: center; }
    .radar { position: relative; width: 160px; height: 160px; display: grid; place-items: center; margin-bottom: var(--s-4); }
    .radar i { position: absolute; inset: 0; border-radius: 50%; border: 2px solid var(--accent); opacity: 0; animation: ping 2.4s ease-out infinite; }
    .radar i:nth-child(2) { animation-delay: .8s; } .radar i:nth-child(3) { animation-delay: 1.6s; }
    .radar .core { width: 72px; height: 72px; border-radius: 50%; background: var(--grad); color: #fff; display: grid; place-items: center; box-shadow: var(--shadow-glow); }
    @keyframes ping { 0% { transform: scale(.4); opacity: .8; } 100% { transform: scale(1.3); opacity: 0; } }
    .disclaimer { margin-bottom: var(--s-5); }
    .matches { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: var(--s-5); }
    .match { position: relative; min-width: 0; display: flex; flex-direction: column; gap: var(--s-4); padding: var(--s-6); border-radius: 24px; background: var(--surface); border: 1px solid var(--line); box-shadow: var(--shadow-sm); }
    .match.first { border: 2px solid var(--accent); box-shadow: var(--shadow-lg); }
    .ribbon { position: absolute; top: -12px; left: 20px; padding: 4px 12px; border-radius: 999px; background: var(--grad); color: #fff; font-size: 12px; font-weight: 700; box-shadow: var(--shadow-glow); }
    .m-head { display: flex; gap: var(--s-3); align-items: center; }
    .score { position: relative; display: grid; place-items: center; }
    .score b { position: absolute; font-size: 16px; }
    .score small { font-size: 10px; }
    .reasons { display: grid; gap: 6px; }
    .reasons li { display: flex; gap: 8px; align-items: flex-start; font-size: var(--t-small); color: var(--ink-secondary); }
    .reasons app-icon { color: var(--positive); margin-top: 2px; flex: none; }
    .m-foot { margin-top: auto; }
    .again { margin-top: var(--s-6); }
    .link { border: 0; background: none; color: var(--accent-ink); cursor: pointer; font-weight: 600; }
    .factors { display: grid; gap: var(--s-4); }
    .bar { display: block; height: 10px; border-radius: 999px; background: var(--surface-sunken); margin-top: 6px; overflow: hidden; }
    .bar i { display: block; height: 100%; border-radius: 999px; background: var(--grad); transform-origin: left; animation: fill .9s var(--ease-out) calc(var(--i) * 120ms) both; }
    @keyframes fill { from { transform: scaleX(0); } }
    .total { margin-top: var(--s-5); text-align: right; font-size: var(--t-lead); }
    .compact .scope { padding: 10px 12px; }
    @media (max-width: 1100px) { .layout, .matches { grid-template-columns: 1fr; } .match-hero { flex-direction: column; } }
  `,
})
export class Care {
  private readonly api = inject(Api);
  private readonly toasts = inject(Toasts);

  protected readonly humanise = humanise;
  protected readonly money = money;
  protected readonly date = date;
  protected readonly scopes = SCOPES;
  protected readonly never = NEVER;
  protected readonly Math = Math;

  protected readonly loading = signal(true);
  protected readonly care = signal<MyCare | null>(null);
  protected readonly therapist = signal<TherapistProfile | null>(null);
  protected readonly run = signal<MatchRun | null>(null);
  protected readonly matching = signal(false);
  protected readonly starting = signal(false);
  protected readonly explain = signal<Recommendation | null>(null);
  protected readonly choosing = signal<Recommendation | null>(null);
  protected readonly changing = signal(false);
  protected readonly ending = signal(false);
  protected readonly draftScopes = signal<string[]>([]);
  protected changeReason = '';

  /** Set when a therapist change is in flight: the selection then goes through that request. */
  private changeRequestId: string | null = null;

  protected readonly active = computed(() => this.care()?.active);
  protected readonly firstName = computed(() => (this.therapist()?.displayName ?? 'Votre thérapeute').split(' ')[0]);

  constructor() {
    this.load();
  }

  private load(): void {
    this.api.get<MyCare>('/care/relationships/me').subscribe({
      next: (care) => {
        this.care.set(care);
        this.draftScopes.set(care.defaultScopes ?? []);
        this.loading.set(false);
        const therapistId = care.active?.therapistId;
        if (therapistId) this.api.get<TherapistProfile>(`/therapists/${therapistId}`).subscribe({ next: (t) => this.therapist.set(t), error: () => {} });
      },
      error: () => this.loading.set(false),
    });
  }

  protected years(n: number | undefined): string {
    const v = n ?? 0;
    return v < 1 ? 'Moins d’un an' : `${v} an${v > 1 ? 's' : ''}`;
  }

  protected pct(value: number | undefined): number {
    const v = value ?? 0;
    return Math.round(v <= 1 ? v * 100 : v);
  }

  protected scopeIcon(scope: string): string {
    return SCOPE_ICON[scope] ?? 'Eye';
  }

  protected factorList(match: Recommendation): { name: string; weight: number; score: number }[] {
    return Object.entries(match.factors ?? {}).map(([name, f]) => ({ name, weight: f.weight, score: f.score }));
  }

  protected hasScope(scope: string): boolean {
    return (this.active()?.grantedScopes ?? []).includes(scope as never);
  }

  protected scopeChanged(scope: string): (value: boolean) => void {
    return (value) => {
      const rel = this.active();
      if (!rel) return;
      const current = new Set(rel.grantedScopes ?? []);
      if (value) current.add(scope as never);
      else current.delete(scope as never);
      // Optimistic: the switch moves at once, and moves back if the server says no.
      this.care.update((c) => (c?.active ? { ...c, active: { ...c.active, grantedScopes: [...current] } } : c));
      this.api.put(`/care/relationships/${rel.relationshipId}/scopes`, { scopes: [...current] }).subscribe({
        next: () => this.toasts.success(value ? `${this.firstName()} peut maintenant voir : ${label(scope)}.` : `${this.firstName()} ne voit plus : ${label(scope)}.`),
        error: (e) => {
          this.load();
          this.toasts.error(describe(e));
        },
      });
    };
  }

  protected draftScopeChanged(scope: string): (value: boolean) => void {
    return (value) => {
      const current = this.draftScopes();
      this.draftScopes.set(value ? [...new Set([...current, scope])] : current.filter((s) => s !== scope));
    };
  }

  protected findMatches(): void {
    this.matching.set(true);
    this.run.set(null);
    this.api.post<MatchRun>('/matching/runs', {}).subscribe({
      next: (run) => {
        // The search is instant; a short pause lets the person see that something was compared.
        setTimeout(() => {
          this.run.set(run);
          this.matching.set(false);
        }, 1400);
      },
      error: (e) => {
        this.matching.set(false);
        this.toasts.error(describe(e));
      },
    });
  }

  protected confirmChoice(): void {
    const match = this.choosing();
    if (!match) return;
    this.starting.set(true);
    // A change of therapist goes through the change request, so the switch is atomic on the backend.
    const call = this.changeRequestId
      ? this.api.post(`/matching/change-requests/${this.changeRequestId}/select`, { therapistId: match.therapistId, scopes: this.draftScopes() })
      : this.api.post('/care/relationships', { therapistId: match.therapistId, scopes: this.draftScopes() });
    call.subscribe({
      next: () => {
        this.starting.set(false);
        this.choosing.set(null);
        this.changeRequestId = null;
        this.run.set(null);
        this.load();
        this.toasts.success(`Vous travaillez désormais avec ${match.displayName}.`);
      },
      error: (e) => {
        this.starting.set(false);
        this.toasts.error(describe(e));
      },
    });
  }

  protected requestChange(): void {
    this.starting.set(true);
    this.api.post<{ request: { requestId: string }; run: MatchRun }>('/matching/change-requests', { reason: this.changeReason.trim() || undefined }).subscribe({
      next: (response) => {
        this.starting.set(false);
        this.changing.set(false);
        this.changeRequestId = response.request.requestId;
        this.care.update((care) => (care ? { ...care, active: undefined } : care));
        this.changeReason = '';
        this.matching.set(true);
        setTimeout(() => {
          this.run.set(response.run);
          this.matching.set(false);
        }, 1400);
      },
      error: (e) => {
        this.starting.set(false);
        this.toasts.error(describe(e));
      },
    });
  }

  protected endRelationship(): void {
    const rel = this.active();
    if (!rel) return;
    this.starting.set(true);
    this.api.post(`/care/relationships/${rel.relationshipId}/end`, { reasonCode: 'PATIENT_ENDED' }).subscribe({
      next: () => {
        this.starting.set(false);
        this.ending.set(false);
        this.load();
        this.toasts.success('Le suivi est terminé. Les accès ont été retirés.');
      },
      error: (e) => {
        this.starting.set(false);
        this.ending.set(false);
        this.toasts.error(describe(e));
      },
    });
  }
}

function label(scope: string): string {
  return (SCOPES.find((s) => s.value === scope)?.label ?? scope).toLowerCase();
}
