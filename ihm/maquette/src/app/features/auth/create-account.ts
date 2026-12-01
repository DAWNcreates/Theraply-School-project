import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { ApiError, describe } from '../../core/api';
import { Auth } from '../../core/auth';
import { Avatar } from '../../ui/avatar';
import { Button } from '../../ui/button';
import { Field } from '../../ui/field';
import { Icon } from '../../ui/icon';
import { Reveal, Ripple, Tilt } from '../../ui/motion';

type Step = 0 | 1 | 2 | 3;

/**
 * Créer un compte, en quatre petites étapes.
 *
 * <p>L'original tenait sur un seul long formulaire. La maquette le découpe : une question par
 * écran, une barre de progression qui dit où l'on en est, et chaque étape vérifiée avant de passer
 * à la suivante — les erreurs arrivent tôt, là où elles se corrigent. Les consentements ne sont
 * jamais pré-cochés, et chacun est expliqué en une phrase.
 */
@Component({
  selector: 'app-create-account',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, Avatar, Button, Field, Icon, Reveal, Ripple, Tilt],
  template: `
    <div class="wrap">
      <div class="aurora" aria-hidden="true"><i></i><i></i></div>
      <div class="card">
        <header class="top">
          <a routerLink="/sign-in" class="back"><app-icon name="ArrowLeft" [size]="16" /> Connexion</a>
          <span class="count">Étape {{ step() + 1 }} sur 4</span>
        </header>

        <ol class="steps" data-note="signup.steps" aria-label="Progression">
          @for (s of labels; track s; let i = $index) {
            <li [class.done]="i < step()" [class.on]="i === step()">
              <span class="dot">@if (i < step()) { <app-icon name="Check" [size]="13" /> } @else { {{ i + 1 }} }</span>
              <span class="lbl">{{ s }}</span>
            </li>
          }
          <i class="fill" [style.width.%]="(step() / 3) * 100"></i>
        </ol>

        @switch (step()) {
          @case (0) {
            <section class="pane" aria-labelledby="h0">
              <h1 id="h0" appReveal>Bienvenue. Vous venez…</h1>
              <p class="muted" appReveal="1">Cela détermine l’espace que nous préparons pour vous. Vous ne pourrez pas en changer ensuite.</p>
              <div class="roles">
                @for (r of roles; track r.value; let i = $index) {
                  <button type="button" class="role" appTilt="6" appRipple [appReveal]="i + 2" [class.on]="role() === r.value" [attr.aria-pressed]="role() === r.value" (click)="role.set(r.value)">
                    <app-avatar [who]="r.look" [size]="72" [expr]="role() === r.value ? 'happy' : 'smile'" />
                    <span class="strong">{{ r.label }}</span>
                    <span class="small muted">{{ r.hint }}</span>
                    <span class="check"><app-icon name="Check" [size]="14" /></span>
                  </button>
                }
              </div>
            </section>
          }
          @case (1) {
            <section class="pane stack" aria-labelledby="h1">
              <h1 id="h1" appReveal>Vos identifiants</h1>
              <p class="muted" appReveal="1">Votre adresse ne sera jamais visible par les autres patients.</p>
              <app-field label="Adresse e-mail" [error]="err('email')" appReveal="2">
                <input type="email" name="email" autocomplete="email" [(ngModel)]="email" (input)="clear('email')" placeholder="prenom.nom@exemple.tn" />
              </app-field>
              <app-field label="Mot de passe" [error]="err('password')" hint="12 caractères minimum. Une phrase de passe est plus facile à retenir et plus difficile à deviner." appReveal="3">
                <span class="pw">
                  <input [type]="show() ? 'text' : 'password'" name="password" autocomplete="new-password" [ngModel]="password()" (ngModelChange)="password.set($event); clear('password')" />
                  <button type="button" class="eye" (click)="show.set(!show())" [attr.aria-label]="show() ? 'Masquer le mot de passe' : 'Afficher le mot de passe'"><app-icon [name]="show() ? 'EyeOff' : 'Eye'" [size]="18" /></button>
                </span>
              </app-field>
              <div class="meter" data-note="signup.password" appReveal="4" aria-live="polite">
                <div class="bars">@for (b of [0, 1, 2, 3]; track b) { <i [class.on]="strength().score > b" [style.--c]="strength().color"></i> }</div>
                <span class="small" [style.color]="strength().color">{{ strength().word }}</span>
                <ul class="rules">
                  @for (rule of strength().rules; track rule.label) {
                    <li [class.ok]="rule.ok"><app-icon [name]="rule.ok ? 'CircleCheck' : 'Circle'" [size]="14" />{{ rule.label }}</li>
                  }
                </ul>
              </div>
            </section>
          }
          @case (2) {
            <section class="pane stack" aria-labelledby="h2" data-note="signup.age">
              <h1 id="h2" appReveal>Quelques repères</h1>
              <p class="muted" appReveal="1">Theraply est réservé aux personnes majeures. Nous le disons maintenant plutôt que de refuser à la fin.</p>
              <app-field label="Date de naissance" [error]="err('dateOfBirth')" appReveal="2">
                <input type="date" name="dob" [ngModel]="dateOfBirth()" (ngModelChange)="dateOfBirth.set($event); clear('dateOfBirth')" [max]="today" />
              </app-field>
              @if (age() !== null) {
                <div class="notice rise" [class.notice-accent]="age()! >= 18" [class.notice-caution]="age()! < 18">
                  <app-icon [name]="age()! >= 18 ? 'CircleCheck' : 'Info'" [size]="16" />
                  <span>@if (age()! >= 18) { Vous avez {{ age() }} ans : tout est en ordre. } @else { Vous avez {{ age() }} ans. Theraply n’est pas encore ouvert aux mineurs ; un adulte de confiance ou le 190 peuvent vous aider dès maintenant. }</span>
                </div>
              }
              <app-field label="Pays de résidence" [error]="err('country')" appReveal="3">
                <select name="country" [(ngModel)]="country">
                  @for (c of countries; track c.code) { <option [value]="c.code">{{ c.name }}</option> }
                </select>
              </app-field>
            </section>
          }
          @case (3) {
            <section class="pane stack" aria-labelledby="h3" data-note="signup.consents">
              <h1 id="h3" appReveal>Ce que vous acceptez</h1>
              <p class="muted" appReveal="1">Deux accords sont nécessaires pour ouvrir un compte. Les autres usages (assistant IA, tendances) se règlent plus tard, un par un.</p>
              @for (c of consents; track c.key; let i = $index) {
                <label class="consent" [class.on]="accepted()[c.key]" [appReveal]="i + 2">
                  <input type="checkbox" [checked]="accepted()[c.key]" (change)="toggleConsent(c.key)" />
                  <span class="box"><app-icon name="Check" [size]="14" /></span>
                  <span class="grow"><span class="strong">{{ c.title }}</span><span class="small muted block">{{ c.body }}</span></span>
                  <span class="ver">v{{ c.version }}</span>
                </label>
              }
              @if (error()) { <div class="notice notice-critical rise" role="alert"><app-icon name="CircleAlert" [size]="16" /><span>{{ error() }}</span></div> }
            </section>
          }
        }

        <footer class="nav">
          @if (step() > 0) { <app-button variant="quiet" icon="ArrowLeft" (click)="back()">Retour</app-button> } @else { <span></span> }
          @if (step() < 3) {
            <app-button variant="primary" size="lg" iconTrailing="ArrowRight" [disabled]="!canNext()" (click)="next()">Continuer</app-button>
          } @else {
            <app-button variant="primary" size="lg" iconTrailing="Sparkles" [busy]="busy()" [disabled]="!allAccepted()" (click)="submit()">Créer mon compte</app-button>
          }
        </footer>
      </div>
      <p class="small muted center">Déjà inscrit ? <a routerLink="/sign-in">Se connecter</a></p>
    </div>
  `,
  styles: `
    .wrap { position: relative; min-height: 100vh; display: grid; place-content: center; gap: var(--s-5); padding: var(--s-8) var(--s-4); background: var(--bg-sunken); overflow: hidden; }
    .aurora i { position: absolute; border-radius: 50%; filter: blur(70px); opacity: .55; animation: drift 22s ease-in-out infinite alternate; }
    .aurora i:first-child { width: 460px; height: 460px; left: -160px; top: -160px; background: #e6dcf7; }
    .aurora i:last-child { width: 420px; height: 420px; right: -160px; bottom: -160px; background: #efe6fb; animation-duration: 28s; }
    :host-context([data-theme='dark']) .aurora i { opacity: .1; }
    .card { position: relative; width: min(620px, calc(100vw - 32px)); background: var(--surface); border: 1px solid var(--line); border-radius: 30px; box-shadow: var(--shadow-lg); padding: var(--s-6) var(--s-8) var(--s-6); }
    .top { display: flex; justify-content: space-between; align-items: center; }
    .back { display: inline-flex; align-items: center; gap: 6px; font-size: var(--t-small); font-weight: 600; color: var(--ink-secondary); }
    .count { font-size: var(--t-caption); font-weight: 700; color: var(--ink-tertiary); text-transform: uppercase; letter-spacing: .06em; }
    .steps { position: relative; display: grid; grid-template-columns: repeat(4, 1fr); margin: var(--s-6) 0 var(--s-8); }
    .steps::before { content: ''; position: absolute; left: 12.5%; right: 12.5%; top: 15px; height: 3px; border-radius: 3px; background: var(--surface-sunken); }
    .fill { position: absolute; left: 12.5%; top: 15px; height: 3px; border-radius: 3px; background: var(--grad); max-width: 75%; transition: width .6s var(--ease-out); transform-origin: left; }
    .fill { width: 0; }
    .steps li { position: relative; z-index: 1; display: grid; justify-items: center; gap: 6px; }
    .dot { width: 32px; height: 32px; border-radius: 50%; display: grid; place-items: center; font-size: 13px; font-weight: 700; background: var(--surface); border: 2px solid var(--line-strong); color: var(--ink-tertiary); transition: all .4s var(--ease-spring); }
    .on .dot { border-color: var(--accent); color: var(--accent-ink); transform: scale(1.12); box-shadow: 0 0 0 6px color-mix(in srgb, var(--accent) 14%, transparent); }
    .done .dot { background: var(--grad); border-color: transparent; color: #fff; }
    .lbl { font-size: 12px; font-weight: 600; color: var(--ink-tertiary); }
    .on .lbl { color: var(--ink); }
    .pane { min-height: 330px; }
    .pane h1 { font-size: 30px; margin-bottom: 6px; }
    .roles { display: grid; grid-template-columns: 1fr 1fr; gap: var(--s-4); margin-top: var(--s-6); }
    .role { position: relative; display: grid; justify-items: center; gap: 6px; padding: var(--s-6) var(--s-4); border-radius: 22px; border: 2px solid var(--line); background: var(--surface); cursor: pointer; text-align: center; transition: border-color var(--base), box-shadow var(--base), transform .45s var(--ease-out); }
    .role:hover { border-color: var(--accent-line); }
    .role.on { border-color: var(--accent); background: var(--grad-soft); box-shadow: var(--shadow-md); }
    .role .strong { font-size: 17px; margin-top: 6px; }
    .check { position: absolute; top: 12px; right: 12px; width: 26px; height: 26px; border-radius: 50%; background: var(--grad); color: #fff; display: grid; place-items: center; transform: scale(0); transition: transform .4s var(--ease-spring); }
    .role.on .check { transform: scale(1); }
    .pw { position: relative; display: block; }
    .pw input { padding-right: 48px !important; }
    .eye { position: absolute; right: 6px; top: 50%; transform: translateY(-50%); width: 36px; height: 36px; border: 0; border-radius: 10px; background: none; color: var(--ink-tertiary); cursor: pointer; display: inline-flex; align-items: center; justify-content: center; }
    .meter { display: grid; grid-template-columns: 1fr auto; gap: 8px 12px; align-items: center; padding: var(--s-4); border-radius: 16px; background: var(--bg-sunken); border: 1px solid var(--line); }
    .bars { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; }
    .bars i { height: 6px; border-radius: 4px; background: var(--line); transition: background .4s var(--ease), transform .4s var(--ease-spring); }
    .bars i.on { background: var(--c); transform: scaleY(1.3); }
    .rules { grid-column: 1 / -1; display: grid; grid-template-columns: 1fr 1fr; gap: 4px 12px; }
    .rules li { display: flex; align-items: center; gap: 6px; font-size: 12.5px; color: var(--ink-tertiary); transition: color .3s; }
    .rules li.ok { color: var(--positive); }
    .consent { display: flex; gap: var(--s-3); align-items: flex-start; padding: var(--s-4); border-radius: 18px; border: 1.5px solid var(--line); cursor: pointer; transition: border-color var(--base), background var(--base); }
    .consent.on { border-color: var(--accent); background: var(--accent-wash); }
    .consent input { position: absolute; opacity: 0; pointer-events: none; }
    .consent:has(input:focus-visible) { outline: 3px solid var(--accent); outline-offset: 2px; }
    .box { width: 24px; height: 24px; border-radius: 8px; border: 2px solid var(--line-strong); display: grid; place-items: center; color: transparent; flex: none; transition: all .35s var(--ease-spring); }
    .consent.on .box { background: var(--grad); border-color: transparent; color: #fff; transform: rotate(-8deg) scale(1.08); }
    .block { display: block; margin-top: 2px; }
    .ver { font-size: 11px; font-weight: 700; color: var(--ink-tertiary); background: var(--surface-sunken); padding: 2px 8px; border-radius: 999px; }
    .nav { display: flex; justify-content: space-between; align-items: center; margin-top: var(--s-6); padding-top: var(--s-5); border-top: 1px solid var(--line); }
    @media (max-width: 560px) { .card { padding: var(--s-5); } .roles, .rules { grid-template-columns: 1fr; } .lbl { display: none; } }
  `,
})
export class CreateAccount {
  private readonly auth = inject(Auth);
  private readonly router = inject(Router);

  protected readonly labels = ['Profil', 'Identifiants', 'Repères', 'Accords'];
  protected readonly roles = [
    { value: 'PATIENT' as const, label: 'Chercher du soutien', hint: 'Pour moi-même : trouver un thérapeute, suivre mon bien-être.', look: 'lina' },
    { value: 'THERAPIST' as const, label: 'Je suis thérapeute', hint: 'Exercer ici : agenda, dossiers, fiches et messages.', look: 'youssef' },
  ];
  protected readonly countries = [
    { code: 'TN', name: 'Tunisie' },
    { code: 'FR', name: 'France' },
    { code: 'BE', name: 'Belgique' },
    { code: 'CH', name: 'Suisse' },
    { code: 'CA', name: 'Canada' },
    { code: 'MA', name: 'Maroc' },
    { code: 'DZ', name: 'Algérie' },
  ];
  protected readonly consents = [
    { key: 'TERMS', version: '2.1', title: 'Conditions d’utilisation', body: 'Ce que Theraply fait, ce qu’il ne fait pas (ce n’est pas un service d’urgence), et vos droits.' },
    { key: 'PRIVACY', version: '3.0', title: 'Politique de confidentialité', body: 'Vos données de santé sont chiffrées, jamais vendues, et vous pouvez les exporter ou les effacer à tout moment.' },
  ];
  protected readonly today = new Date().toISOString().slice(0, 10);

  protected readonly step = signal<Step>(0);
  protected readonly role = signal<'PATIENT' | 'THERAPIST' | null>(null);
  protected email = '';
  protected readonly password = signal('');
  protected readonly show = signal(false);
  protected readonly dateOfBirth = signal('');
  protected country = 'TN';
  protected readonly accepted = signal<Record<string, boolean>>({ TERMS: false, PRIVACY: false });

  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly fields = signal<Record<string, string>>({});

  protected readonly strength = computed(() => {
    const p = this.password();
    const rules = [
      { label: '12 caractères ou plus', ok: p.length >= 12 },
      { label: 'Une majuscule', ok: /[A-ZÀ-Ý]/.test(p) },
      { label: 'Un chiffre', ok: /\d/.test(p) },
      { label: 'Un espace ou un symbole', ok: /[^A-Za-z0-9À-ÿ]/.test(p) },
    ];
    const score = rules.filter((r) => r.ok).length;
    const words = ['Trop court', 'Fragile', 'Correct', 'Solide', 'Excellent'];
    const colors = ['var(--ink-tertiary)', '#e5485d', '#e0942a', '#7E57C2', '#239e6b'];
    return { rules, score, word: p ? words[score] : 'À choisir', color: colors[score] };
  });

  protected readonly age = computed(() => {
    const v = this.dateOfBirth();
    if (!v) return null;
    const dob = new Date(v);
    const now = new Date();
    let a = now.getFullYear() - dob.getFullYear();
    if (now.getMonth() < dob.getMonth() || (now.getMonth() === dob.getMonth() && now.getDate() < dob.getDate())) a--;
    return a >= 0 && a < 130 ? a : null;
  });

  protected readonly allAccepted = computed(() => Object.values(this.accepted()).every(Boolean));

  protected err(name: string): string {
    return this.fields()[name] ?? '';
  }

  protected clear(name: string): void {
    if (this.fields()[name]) this.fields.update((f) => ({ ...f, [name]: '' }));
  }

  protected canNext(): boolean {
    return this.step() !== 0 || this.role() !== null;
  }

  protected toggleConsent(key: string): void {
    this.accepted.update((a) => ({ ...a, [key]: !a[key] }));
  }

  protected back(): void {
    this.step.update((s) => (s - 1) as Step);
  }

  protected next(): void {
    const errors: Record<string, string> = {};
    if (this.step() === 1) {
      if (!/.+@.+\..+/.test(this.email.trim())) errors['email'] = 'Indiquez une adresse complète, par exemple prenom@exemple.tn.';
      if (this.password().length < 12) errors['password'] = `Encore ${12 - this.password().length} caractère(s) : 12 au minimum.`;
    }
    if (this.step() === 2) {
      if (this.age() === null) errors['dateOfBirth'] = 'Indiquez votre date de naissance.';
      else if (this.age()! < 18) errors['dateOfBirth'] = 'Il faut avoir 18 ans pour créer un compte.';
    }
    this.fields.set(errors);
    if (Object.keys(errors).length) return;
    this.step.update((s) => (s + 1) as Step);
  }

  protected submit(): void {
    if (this.busy() || !this.allAccepted() || !this.role()) return;
    this.busy.set(true);
    this.error.set('');
    this.auth
      .register({
        email: this.email.trim(),
        password: this.password(),
        role: this.role()!,
        locale: 'fr',
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Africa/Tunis',
        country: this.country,
        dateOfBirth: this.dateOfBirth(),
        acceptedConsents: ['TERMS', 'PRIVACY'],
      })
      .subscribe({
        next: () => {
          this.busy.set(false);
          void this.router.navigateByUrl(this.role() === 'PATIENT' ? '/app/onboarding' : '/therapist/profile');
        },
        error: (e) => {
          this.busy.set(false);
          if (e instanceof ApiError) {
            this.fields.set(e.fieldErrors);
            if (e.fieldErrors['email']) this.step.set(1);
          }
          this.error.set(describe(e));
        },
      });
  }
}
