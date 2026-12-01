import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { describe } from '../../core/api';
import { Auth } from '../../core/auth';
import { backend } from '../../core/mock/backend';
import { PERSONAS, Persona } from '../../core/mock/data';
import { Avatar } from '../../ui/avatar';
import { Button } from '../../ui/button';
import { Field } from '../../ui/field';
import { Icon } from '../../ui/icon';
import { Reveal, Ripple, Tilt } from '../../ui/motion';

/**
 * L'entrée de la maquette.
 *
 * <p>Deux chemins : les personnages des storyboards, qui ouvrent la session en un clic (c'est le
 * chemin de la démonstration), et le formulaire classique pour qui veut voir la saisie, ses
 * erreurs et ses états. À droite, les trois promesses qu'une personne doit lire avant de confier
 * quoi que ce soit à une application de santé mentale.
 */
@Component({
  selector: 'app-sign-in',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, Avatar, Button, Field, Icon, Reveal, Ripple, Tilt],
  template: `
    <div class="split">
      <div class="panel">
        <div class="aurora" aria-hidden="true"><i></i><i></i><i></i></div>
        <div class="form">
          <a class="brand" routerLink="/" appReveal>
            <span class="mark"><svg viewBox="0 0 40 40" aria-hidden="true"><g class="petals">@for (r of petals; track r) {<ellipse cx="20" cy="11" rx="5.5" ry="9" [attr.transform]="'rotate(' + r + ' 20 20)'" />}</g><circle cx="20" cy="20" r="4.5" fill="#fff" /></svg></span>
            <span>Theraply</span><span class="tag">maquette</span>
          </a>

          <div class="intro" appReveal="1">
            <h1>Bonjour <span class="wave"><app-icon name="Hand" [size]="34" /></span></h1>
            <p class="lead muted">Choisissez un personnage pour explorer l’application — aucune donnée réelle, tout est fictif.</p>
          </div>

          <div class="personas" data-note="auth.personas">
            @for (p of personas; track p.key; let i = $index) {
              <button type="button" class="persona" appTilt="5" appRipple [appReveal]="i + 2" [class.busy]="pending() === p.key" [disabled]="!!pending()" (click)="enter(p)"
                [attr.aria-label]="'Entrer en tant que ' + p.name">
                <app-avatar [who]="p.key" [size]="56" [expr]="pending() === p.key ? 'happy' : 'smile'" />
                <span class="who">
                  <span class="name">{{ p.short }}</span>
                  <span class="role" [class.t]="p.user.role === 'THERAPIST'">{{ p.user.role === 'THERAPIST' ? 'Thérapeute' : 'Patient' }}</span>
                  <span class="blurb">{{ p.blurb }}</span>
                </span>
                <span class="go">@if (pending() === p.key) { <span class="spinner"></span> } @else { <app-icon name="ArrowRight" [size]="16" /> }</span>
              </button>
            }
          </div>

          <div class="or" appReveal="6"><span>ou avec une adresse e-mail</span></div>

          <form class="stack" (ngSubmit)="submit()" data-note="auth.form" appReveal="7" novalidate>
            <app-field label="Adresse e-mail" [error]="emailError()">
              <input type="email" name="email" autocomplete="email" [(ngModel)]="email" placeholder="prenom.nom@exemple.tn" (input)="emailError.set('')" />
            </app-field>
            <app-field label="Mot de passe" [error]="passwordError()" hint="Pour la démonstration, n’importe quel mot de passe convient.">
              <span class="pw">
                <input [type]="showPassword() ? 'text' : 'password'" name="password" autocomplete="current-password" [(ngModel)]="password" (input)="passwordError.set('')" />
                <button type="button" class="eye" (click)="showPassword.set(!showPassword())" [attr.aria-label]="showPassword() ? 'Masquer le mot de passe' : 'Afficher le mot de passe'" [attr.aria-pressed]="showPassword()">
                  <app-icon [name]="showPassword() ? 'EyeOff' : 'Eye'" [size]="18" />
                </button>
              </span>
            </app-field>
            @if (error()) {
              <div class="notice notice-critical rise" role="alert"><app-icon name="CircleAlert" [size]="16" /><span>{{ error() }}</span></div>
            }
            <app-button type="submit" variant="primary" size="lg" [busy]="busy()" [block]="true" iconTrailing="ArrowRight">Se connecter</app-button>
          </form>

          <p class="small muted foot" appReveal="8">Nouveau sur Theraply ? <a routerLink="/create-account">Créer un compte</a> · <button type="button" class="reset" (click)="resetDemo()">Recommencer la démonstration</button></p>
        </div>
      </div>

      <aside class="aside">
        <div class="orbit" aria-hidden="true">
          <div class="ring r1"></div><div class="ring r2"></div><div class="ring r3"></div>
          <div class="planet p1"><app-avatar who="lina" [size]="64" /></div>
          <div class="planet p2"><app-avatar who="youssef" [size]="56" /></div>
          <div class="planet p3"><app-avatar who="habib" [size]="52" /></div>
          <div class="planet p4"><app-avatar who="amel" [size]="48" /></div>
          <div class="sun"><app-icon name="Heart" [size]="30" /></div>
        </div>
        <div class="aside-inner">
          <h2 appReveal="2">Un endroit plus calme <br /><span class="gradient-text">pour avancer.</span></h2>
          <ul class="points">
            <li appReveal="3"><span class="pi"><app-icon name="Lock" [size]="18" /></span><div><p class="strong">Vos écrits vous appartiennent</p><p class="small muted">Le journal reste privé tant que vous ne partagez pas une entrée précise. Rien n’est jamais vendu.</p></div></li>
            <li appReveal="4"><span class="pi"><app-icon name="Sparkles" [size]="18" /></span><div><p class="strong">Une IA qui reste à sa place</p><p class="small muted">L’assistant ne lit que ce que vous avez écrit, cite ses sources et ne pose aucun diagnostic. Désactivable à tout moment.</p></div></li>
            <li appReveal="5"><span class="pi"><app-icon name="LifeBuoy" [size]="18" /></span><div><p class="strong">L’aide n’est jamais derrière un mot de passe</p><p class="small muted">Les numéros d’urgence sont accessibles sans connexion.</p></div></li>
          </ul>
          <a class="crisis" routerLink="/help" appReveal="6"><span class="beat"></span>Besoin d’aide maintenant ? <app-icon name="ArrowRight" [size]="15" /></a>
        </div>
      </aside>
    </div>
  `,
  styles: `
    .split { min-height: 100vh; display: grid; grid-template-columns: minmax(0, 1.05fr) minmax(0, 1fr); background: var(--bg); }
    .panel { position: relative; display: grid; place-items: center; padding: var(--s-10) var(--s-8); overflow: hidden; }
    .aurora i { position: absolute; border-radius: 50%; filter: blur(60px); opacity: .5; animation: drift 20s ease-in-out infinite alternate; }
    .aurora i:nth-child(1) { width: 380px; height: 380px; left: -140px; top: -120px; background: #e6dcf7; }
    .aurora i:nth-child(2) { width: 300px; height: 300px; right: -120px; bottom: 10%; background: #efe6fb; animation-duration: 26s; }
    .aurora i:nth-child(3) { width: 220px; height: 220px; left: 40%; bottom: -120px; background: #d9f3ea; animation-duration: 31s; }
    :host-context([data-theme='dark']) .aurora i { opacity: .12; }
    .form { position: relative; width: min(500px, 100%); }
    .brand { display: inline-flex; align-items: center; gap: var(--s-3); color: var(--ink); font-size: 20px; font-weight: 700; letter-spacing: -0.02em; text-decoration: none !important; }
    .mark { width: 40px; height: 40px; border-radius: 13px; background: var(--grad); display: inline-flex; align-items: center; justify-content: center; box-shadow: var(--shadow-glow); }
    .mark svg { width: 30px; height: 30px; }
    .mark ellipse { fill: rgba(255, 255, 255, .55); }
    .petals { transform-origin: 20px 20px; animation: spin 24s linear infinite; }
    .tag { font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: .08em; color: var(--accent-ink); background: var(--accent-tint); padding: 3px 8px; border-radius: 999px; }
    .intro { margin: var(--s-8) 0 var(--s-5); display: grid; gap: var(--s-2); }
    .intro h1 { font-size: 40px; }
    .wave { display: inline-block; transform-origin: 70% 70%; animation: wave 2.4s ease-in-out 1s 2; }
    @keyframes wave { 0%, 60%, 100% { transform: rotate(0); } 10%, 30% { transform: rotate(14deg); } 20%, 40% { transform: rotate(-8deg); } }

    .personas { display: grid; grid-template-columns: 1fr 1fr; gap: var(--s-3); }
    .persona { position: relative; display: flex; align-items: flex-start; gap: var(--s-3); text-align: left; padding: var(--s-4) var(--s-4) var(--s-4) var(--s-3); border-radius: 20px; border: 1.5px solid var(--line); background: var(--surface); cursor: pointer;
      box-shadow: var(--shadow-sm); transition: border-color var(--base) var(--ease), box-shadow var(--base) var(--ease), transform .45s var(--ease-out); }
    .persona:hover:not(:disabled) { border-color: var(--accent); box-shadow: var(--shadow-md), 0 0 0 4px color-mix(in srgb, var(--accent) 10%, transparent); }
    .persona:disabled { cursor: progress; }
    .persona:disabled:not(.busy) { opacity: .5; }
    .persona.busy { border-color: var(--accent); background: var(--grad-soft); }
    .who { display: grid; justify-items: start; gap: 3px; flex: 1; min-width: 0; padding-right: 18px; }
    .name { font-weight: 700; font-size: 16.5px; line-height: 1.2; }
    .role { font-size: 10.5px; font-weight: 700; text-transform: uppercase; letter-spacing: .06em; padding: 2px 7px; border-radius: 999px; background: #f3eefb; color: #6d4bb3; border: 1px solid #ddd3f1; }
    .role.t { background: #5b3e9e; color: #fff; border-color: #5b3e9e; }
    .blurb { font-size: 12.5px; color: var(--ink-secondary); line-height: 1.4; }
    .go { position: absolute; top: 12px; right: 12px; width: 28px; height: 28px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; color: var(--accent-ink); background: var(--accent-tint); flex: none; transition: transform .35s var(--ease-spring), background var(--base); }
    .persona:hover .go { transform: translateX(3px); background: var(--accent); color: #fff; }
    .spinner { width: 15px; height: 15px; border-radius: 50%; border: 2.5px solid currentColor; border-right-color: transparent; animation: spin .6s linear infinite; }

    .or { display: flex; align-items: center; gap: var(--s-3); margin: var(--s-6) 0 var(--s-4); color: var(--ink-tertiary); font-size: var(--t-small); }
    .or::before, .or::after { content: ''; flex: 1; height: 1px; background: var(--line); }
    .pw { position: relative; display: block; }
    .pw input { padding-right: 48px !important; }
    .eye { position: absolute; right: 6px; top: 50%; transform: translateY(-50%); width: 36px; height: 36px; border: 0; border-radius: 10px; background: none; color: var(--ink-tertiary); cursor: pointer; display: inline-flex; align-items: center; justify-content: center; }
    .eye:hover { background: var(--surface-sunken); color: var(--ink); }
    .foot { margin-top: var(--s-5); text-align: center; }
    .reset { border: 0; background: none; padding: 0; color: var(--ink-tertiary); text-decoration: underline; text-underline-offset: 3px; cursor: pointer; font-size: inherit; }

    .aside { position: relative; overflow: hidden; background: linear-gradient(165deg, #f1ebfb, #f6f1fd 60%, #fbf8ff); border-left: 1px solid var(--accent-line); display: grid; place-items: center; padding: var(--s-10); }
    :host-context([data-theme='dark']) .aside { background: linear-gradient(165deg, #1d1832, #23192f 60%, #2a1a26); }
    .aside-inner { position: relative; max-width: 440px; margin-top: 250px; }
    .aside h2 { font-size: 34px; letter-spacing: -0.035em; margin-bottom: var(--s-6); line-height: 1.12; }
    .points { display: grid; gap: var(--s-4); }
    .points li { display: flex; gap: var(--s-3); padding: var(--s-3) var(--s-4); border-radius: 18px; background: var(--glass); backdrop-filter: blur(10px); border: 1px solid var(--accent-line); }
    .pi { width: 36px; height: 36px; border-radius: 12px; background: var(--grad); color: #fff; display: inline-flex; align-items: center; justify-content: center; flex: none; }
    .points p.strong { color: var(--ink); margin-bottom: 2px; }
    .crisis { display: inline-flex; align-items: center; gap: var(--s-2); margin-top: var(--s-6); font-size: var(--t-small); font-weight: 650; color: var(--critical-ink); }
    .beat { width: 10px; height: 10px; border-radius: 50%; background: var(--rose); animation: breathe 2.4s ease-in-out infinite; }

    .orbit { position: absolute; top: 40px; left: 50%; width: 300px; height: 300px; transform: translateX(-50%); }
    .ring { position: absolute; inset: 0; margin: auto; border-radius: 50%; border: 1.5px dashed color-mix(in srgb, var(--accent) 30%, transparent); }
    .r1 { width: 110px; height: 110px; } .r2 { width: 200px; height: 200px; } .r3 { width: 290px; height: 290px; }
    .sun { position: absolute; inset: 0; margin: auto; width: 64px; height: 64px; border-radius: 50%; background: var(--grad); color: #fff; display: grid; place-items: center; box-shadow: 0 0 0 10px color-mix(in srgb, var(--accent) 12%, transparent), var(--shadow-glow); animation: breathe 3.6s ease-in-out infinite; }
    .planet { position: absolute; inset: 0; animation: orbit linear infinite; }
    .planet app-avatar { position: absolute; left: 50%; top: 0; transform: translate(-50%, -50%); animation: counter linear infinite; animation-duration: inherit; animation-direction: inherit; }
    .p1 { inset: 5px; animation-duration: 38s; } .p2 { inset: 50px; animation-duration: 26s; animation-direction: reverse; }
    .p3 { inset: 5px; animation-duration: 38s; animation-delay: -19s; } .p4 { inset: 50px; animation-duration: 26s; animation-delay: -13s; animation-direction: reverse; }
    @keyframes orbit { to { transform: rotate(360deg); } }
    @keyframes counter { from { transform: translate(-50%, -50%) rotate(0); } to { transform: translate(-50%, -50%) rotate(-360deg); } }

    @media (max-width: 980px) { .split { grid-template-columns: 1fr; } .aside { display: none; } }
    @media (max-width: 520px) { .personas { grid-template-columns: 1fr; } }
  `,
})
export class SignIn {
  private readonly auth = inject(Auth);
  private readonly router = inject(Router);

  protected readonly personas = PERSONAS;
  protected readonly petals = [0, 60, 120, 180, 240, 300];
  protected email = '';
  protected password = '';
  protected readonly busy = signal(false);
  protected readonly pending = signal<Persona['key'] | null>(null);
  protected readonly error = signal('');
  protected readonly emailError = signal('');
  protected readonly passwordError = signal('');
  protected readonly showPassword = signal(false);

  /** Forgets what was typed in this tab: back to the fixtures. */
  protected resetDemo(): void {
    backend.reset();
    location.reload();
  }

  protected enter(persona: Persona): void {
    this.pending.set(persona.key);
    this.auth.login(persona.user.email, 'demo').subscribe({
      next: () => void this.router.navigateByUrl(this.auth.home()),
      error: (e) => {
        this.pending.set(null);
        this.error.set(describe(e));
      },
    });
  }

  protected submit(): void {
    if (this.busy()) return;
    this.error.set('');
    this.emailError.set(!this.email.trim() ? 'Indiquez votre adresse e-mail.' : /.+@.+\..+/.test(this.email.trim()) ? '' : 'Cette adresse ne semble pas complète : il manque peut-être « @ » ou le domaine.');
    this.passwordError.set(this.password ? '' : 'Indiquez votre mot de passe.');
    if (this.emailError() || this.passwordError()) return;
    this.busy.set(true);
    this.auth.login(this.email.trim(), this.password).subscribe({
      next: () => {
        this.busy.set(false);
        void this.router.navigateByUrl(this.auth.home());
      },
      error: (e) => {
        this.busy.set(false);
        // A wrong password and an unknown address get the same answer, on purpose.
        this.error.set(describe(e));
      },
    });
  }
}
