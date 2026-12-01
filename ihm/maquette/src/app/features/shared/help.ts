import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api } from '../../core/api';
import { Auth } from '../../core/auth';
import { Icon } from '../../ui/icon';
import { Reveal } from '../../ui/motion';
import { Breathing } from '../../ui/visuals';

export interface CrisisResource {
  resourceId: string;
  country: string;
  language: string;
  type: string;
  name: string;
  contact: string;
  hours?: string;
  verified: boolean;
  placeholder: boolean;
}

const GROUNDING = [
  { n: 5, sense: 'choses que vous voyez', hint: 'Une couleur, une forme, la lumière sur un mur…', icon: 'Eye' },
  { n: 4, sense: 'choses que vous pouvez toucher', hint: 'Le tissu de vos vêtements, le sol sous vos pieds…', icon: 'Hand' },
  { n: 3, sense: 'sons que vous entendez', hint: 'Une voiture au loin, votre respiration, un frigo…', icon: 'Ear' },
  { n: 2, sense: 'odeurs que vous sentez', hint: 'Ou deux odeurs que vous aimez, si rien ne vient.', icon: 'Flower' },
  { n: 1, sense: 'chose que vous goûtez', hint: 'Une gorgée d’eau, ou simplement le goût de votre bouche.', icon: 'Coffee' },
];

/**
 * L'aide immédiate, accessible sans compte.
 *
 * <p>C'est la seule page du produit qui ne demande rien : ni connexion, ni consentement, ni
 * chargement devant les numéros. La personne qui arrive ici traverse peut-être la pire heure de son
 * année. Maquette : les numéros sont de grands boutons d'appel (cible tactile ≥ 64 px), le texte
 * est court et direct, et deux exercices — respiration et ancrage 5-4-3-2-1 — occupent l'attention
 * en attendant. Un numéro fictif est signalé comme tel, en clair.
 */
@Component({
  selector: 'app-help',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, Icon, Reveal, Breathing],
  template: `
    @if (!signedIn) {
      <header class="bare">
        <a routerLink="/sign-in" class="brand"><span class="mark"><app-icon name="Heart" [size]="16" /></span> Theraply</a>
        <a routerLink="/sign-in" class="small">Se connecter</a>
      </header>
    }
    <div class="page help">
      <section class="top" appReveal>
        <span class="pulse" aria-hidden="true"><app-icon name="LifeBuoy" [size]="30" /></span>
        <h1>Vous n’êtes pas seul·e.</h1>
        <p class="lead">Si vous êtes en danger ou pensez à vous faire du mal, appelez maintenant. Ces lignes répondent à toute heure.</p>
      </section>

      <section class="calls" data-note="help.calls">
        @for (r of resources(); track r.resourceId; let i = $index) {
          <a class="call" [class.urgent]="r.type === 'EMERGENCY'" [class.fake]="r.placeholder" [href]="tel(r.contact)" [appReveal]="i + 1">
            <span class="ci"><app-icon [name]="r.type === 'EMERGENCY' ? 'Siren' : 'Phone'" [size]="24" /></span>
            <span class="grow">
              <span class="num">{{ r.contact }}</span>
              <span class="name">{{ r.name }}</span>
              <span class="hours">{{ r.hours }}</span>
              @if (r.placeholder || !r.verified) { <span class="warn"><app-icon name="TriangleAlert" [size]="13" /> Numéro d’exemple pour la maquette — ne pas appeler.</span> }
            </span>
            <span class="go"><app-icon name="PhoneCall" [size]="20" /></span>
          </a>
        } @empty {
          <a class="call urgent" href="tel:190"><span class="ci"><app-icon name="Siren" [size]="24" /></span><span class="grow"><span class="num">190</span><span class="name">SAMU — urgences médicales</span></span></a>
        }
      </section>

      @if (signedIn && isPatient) {
        <a class="therapist" routerLink="/app/messages" appReveal="4">
          <app-icon name="MessageCircle" [size]="20" />
          <span class="grow"><b>Écrire à votre thérapeute</b><span class="small">La messagerie n’est jamais bloquée. Ce n’est pas un service d’urgence : votre thérapeute lira dès que possible.</span></span>
          <app-icon name="ArrowRight" [size]="18" />
        </a>
      }

      <h2 class="sec" appReveal>En attendant, pour revenir dans l’instant</h2>
      <div class="exercises">
        <article class="ex" appReveal="1" data-note="help.grounding">
          <h3>Ancrage 5-4-3-2-1</h3>
          <p class="small muted">Nommez, à voix haute ou dans votre tête. Touchez la carte pour passer à la suite.</p>
          <button type="button" class="ground" (click)="nextSense()" [attr.aria-label]="ground() < 5 ? 'Étape suivante' : 'Recommencer'">
            @if (ground() < 5) {
              @for (g of [senses[ground()]]; track g.n) {
                <span class="g-in">
                  <span class="g-n">{{ g.n }}</span>
                  <span class="g-icon"><app-icon [name]="g.icon" [size]="26" /></span>
                  <span class="g-sense">{{ g.sense }}</span>
                  <span class="g-hint">{{ g.hint }}</span>
                </span>
              }
            } @else {
              <span class="g-in done"><app-icon name="Sparkles" [size]="30" /><span class="g-sense">C’est fait.</span><span class="g-hint">Remarquez votre respiration maintenant. Touchez pour recommencer.</span></span>
            }
          </button>
          <div class="dots">@for (g of senses; track g.n; let i = $index) { <i [class.on]="i <= ground()"></i> }</div>
        </article>
        <article class="ex" appReveal="2">
          <h3>Respirer</h3>
          <p class="small muted">Suivez le cercle. Une minute suffit pour que le cœur ralentisse.</p>
          <app-breathing />
        </article>
      </div>

      <p class="foot caption" appReveal>Theraply n’est pas un service d’urgence. Les numéros affichés sont ceux de la Tunisie ; à l’étranger, composez le 112.</p>
    </div>
  `,
  styles: `
    .bare { display: flex; justify-content: space-between; align-items: center; padding: 18px 28px; }
    .brand { display: inline-flex; align-items: center; gap: 10px; font-weight: 700; color: var(--ink); }
    .mark { width: 32px; height: 32px; border-radius: 10px; background: var(--grad); color: #fff; display: grid; place-items: center; }
    .help { max-width: 920px; }
    .top { display: grid; justify-items: center; text-align: center; gap: var(--s-3); padding: var(--s-6) 0 var(--s-8); }
    .top h1 { font-size: clamp(32px, 4vw, 44px); }
    .top .lead { max-width: 560px; color: var(--ink-secondary); }
    .pulse { width: 76px; height: 76px; border-radius: 50%; background: var(--rose); color: #fff; display: grid; place-items: center; box-shadow: 0 0 0 0 rgba(226, 109, 133, .5); animation: sos 2.4s ease-out infinite; }
    @keyframes sos { 0% { box-shadow: 0 0 0 0 rgba(226, 109, 133, .5); } 80%, 100% { box-shadow: 0 0 0 26px rgba(226, 109, 133, 0); } }
    .calls { display: grid; gap: var(--s-3); }
    .call { display: flex; align-items: center; gap: var(--s-4); min-height: 88px; padding: var(--s-4) var(--s-6); border-radius: 24px; background: var(--surface); border: 2px solid var(--line); color: var(--ink); text-decoration: none !important; box-shadow: var(--shadow-sm); transition: transform .3s var(--ease-spring), box-shadow var(--base), border-color var(--base); }
    .call:hover { transform: translateY(-3px); box-shadow: var(--shadow-lg); border-color: var(--critical); }
    .call:active { transform: scale(.98); }
    .call.urgent { border-color: #ffc2cf; background: linear-gradient(120deg, #fff4f6, var(--surface)); }
    :host-context([data-theme='dark']) .call.urgent { background: var(--critical-tint); border-color: #5a2a36; }
    .call.fake { opacity: .8; border-style: dashed; }
    .ci { width: 56px; height: 56px; border-radius: 18px; display: grid; place-items: center; background: var(--critical-tint); color: var(--critical-ink); flex: none; }
    .urgent .ci { background: linear-gradient(135deg, #ff7a9c, #e5485d); color: #fff; }
    .grow { display: grid; flex: 1; min-width: 0; }
    .num { font-size: 34px; font-weight: 800; letter-spacing: -0.03em; line-height: 1.1; color: var(--critical-ink); }
    .name { font-weight: 650; }
    .hours { font-size: 13px; color: var(--ink-tertiary); }
    .warn { display: inline-flex; align-items: center; gap: 4px; font-size: 12.5px; font-weight: 650; color: var(--caution); margin-top: 2px; }
    .go { width: 52px; height: 52px; border-radius: 50%; display: grid; place-items: center; background: var(--critical); color: #fff; flex: none; transition: transform .35s var(--ease-spring); }
    .call:hover .go { transform: rotate(-15deg) scale(1.1); }
    .therapist { display: flex; align-items: center; gap: var(--s-4); margin-top: var(--s-4); padding: var(--s-4) var(--s-6); border-radius: 20px; background: var(--grad-soft); border: 1px solid var(--accent-line); color: var(--ink); text-decoration: none !important; }
    .therapist .grow { gap: 2px; }
    .sec { font-size: 20px; margin: var(--s-10) 0 var(--s-4); }
    .exercises { display: grid; grid-template-columns: 1fr 1fr; gap: var(--s-5); }
    .ex { padding: var(--s-6); border-radius: 24px; background: var(--surface); border: 1px solid var(--line); box-shadow: var(--shadow-sm); display: grid; gap: var(--s-3); align-content: start; }
    .ground { min-height: 300px; border-radius: 22px; border: 0; cursor: pointer; background: radial-gradient(circle at 50% 40%, var(--accent-tint), var(--accent-wash) 60%, var(--surface)); display: grid; place-items: center; padding: var(--s-6); color: var(--ink); }
    .g-in { display: grid; justify-items: center; gap: 6px; text-align: center; animation: g .55s var(--ease-spring) both; }
    @keyframes g { from { opacity: 0; transform: scale(.85) translateY(10px); } }
    .g-n { font-size: 84px; font-weight: 800; line-height: 1; background: var(--grad); -webkit-background-clip: text; background-clip: text; color: transparent; font-family: var(--font-display); }
    .g-icon { color: var(--accent-ink); }
    .g-sense { font-size: 20px; font-weight: 700; }
    .g-hint { font-size: 14px; color: var(--ink-secondary); max-width: 280px; }
    .done app-icon { color: var(--accent); }
    .dots { display: flex; justify-content: center; gap: 6px; }
    .dots i { width: 28px; height: 6px; border-radius: 4px; background: var(--line); transition: background .4s; }
    .dots i.on { background: var(--grad); }
    .foot { text-align: center; margin-top: var(--s-10); }
    @media (max-width: 860px) { .exercises { grid-template-columns: 1fr; } .num { font-size: 28px; } }
  `,
})
export class Help {
  private readonly api = inject(Api);
  private readonly auth = inject(Auth);

  protected readonly senses = GROUNDING;
  protected readonly signedIn = this.auth.signedIn();
  protected readonly isPatient = this.auth.role() === 'PATIENT';
  protected readonly resources = signal<CrisisResource[]>([]);
  protected readonly ground = signal(0);
  protected readonly loading = computed(() => !this.resources().length);

  constructor() {
    this.api.get<CrisisResource[]>('/safety/resources', { country: 'TN', lang: 'fr' }).subscribe({
      next: (list) => this.resources.set(list),
      error: () => this.resources.set([]),
    });
  }

  protected tel(contact: string): string {
    return 'tel:' + contact.replace(/[^\d+]/g, '');
  }

  protected nextSense(): void {
    this.ground.update((g) => (g >= 5 ? 0 : g + 1));
  }
}
