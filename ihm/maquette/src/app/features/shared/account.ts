import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, describe } from '../../core/api';
import { Auth } from '../../core/auth';
import { date, humanise } from '../../core/format';
import { NAMES } from '../../core/mock/data';
import { Prefs } from '../../core/prefs';
import { Toasts } from '../../core/toast';
import { Avatar } from '../../ui/avatar';
import { Button } from '../../ui/button';
import { Confirm, Dialog } from '../../ui/dialog';
import { Field, Toggle } from '../../ui/field';
import { Icon } from '../../ui/icon';
import { Reveal } from '../../ui/motion';
import { Badge, Card, CardHead } from '../../ui/surfaces';

interface Consent {
  type: string;
  version?: string;
  grantedAt?: string;
  withdrawnAt?: string;
  active: boolean;
}

interface Preference {
  type: string;
  channel: 'IN_APP' | 'EMAIL' | 'SMS' | 'PUSH';
  enabled: boolean;
}

interface ExportPayload {
  generatedAt: string;
  sections: Record<string, Record<string, unknown>[]>;
  notIncluded: string[];
}

const OPTIONAL_CONSENTS = [
  { type: 'THERAPIST_DATA_ACCESS', icon: 'Eye', title: 'Mon thérapeute voit ce que je partage', explains: 'Il ou elle lit ce qui entre dans les accès que vous accordez (bilans, objectifs, fiches). Sans cet accord, la messagerie et les rendez-vous fonctionnent, mais rien d’autre n’est visible.', withdraw: 'Votre thérapeute ne verra plus aucune de vos données. La messagerie reste ouverte.' },
  { type: 'AI_PROCESSING', icon: 'Sparkles', title: 'Fonctions d’IA', explains: 'L’assistant lit vos propres entrées pour répondre à vos questions, et le journal intelligent les étiquette. Rien n’est utilisé pour entraîner un modèle.', withdraw: 'L’index de vos écrits et toutes les analyses tirées de votre journal seront effacés immédiatement.' },
  { type: 'JOURNAL_SHARING', icon: 'Share2', title: 'Partage d’entrées du journal', explains: 'Vous permet de partager une entrée précise avec votre thérapeute. Rien n’est partagé automatiquement.', withdraw: 'Toutes les entrées partagées redeviennent privées.' },
];

const PREF_LABEL: Record<string, string> = {
  APPOINTMENT_REMINDER: 'Rappels de séance',
  NEW_MESSAGE: 'Nouveaux messages',
  WORKSHEET_ASSIGNED: 'Fiches confiées',
  SESSION_SUMMARY_SHARED: 'Résumés de séance',
};
const CHANNEL_LABEL: Record<string, string> = { IN_APP: 'Dans l’app', EMAIL: 'E-mail', SMS: 'SMS' };

/**
 * Mon compte : identité, sécurité, consentements, notifications et données.
 *
 * <p>Le consentement est présenté pour ce qu'il est : une décision, avec sa conséquence écrite avant
 * le clic — retirer l'accord IA efface réellement l'index et les analyses (N4). L'export se télécharge
 * dans le navigateur, sans jamais être écrit sur un serveur. Maquette : un sommaire fixe, un code à
 * six cases qui avance tout seul, une matrice de notifications lisible d'un coup d'œil, et une zone
 * de suppression qui demande de taper un mot plutôt que de cliquer deux fois.
 */
@Component({
  selector: 'app-account',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, Avatar, Button, Confirm, Dialog, Field, Toggle, Icon, Reveal, Badge, Card, CardHead],
  template: `
    <div class="page">
      <header class="page-head" appReveal>
        <div class="row who">
          <app-avatar [who]="auth.me()?.id" [size]="72" />
          <div>
            <span class="eyebrow-row">Mon compte</span>
            <h1>{{ name() }}</h1>
            <p class="small muted">{{ auth.me()?.email }} · {{ auth.role() === 'THERAPIST' ? 'Espace thérapeute' : 'Espace patient' }}</p>
          </div>
        </div>
      </header>

      <div class="layout">
        <nav class="toc" aria-label="Sections" data-note="account.toc">
          @for (s of sections; track s.id) {
            <button type="button" [class.on]="current() === s.id" (click)="goTo(s.id)"><app-icon [name]="s.icon" [size]="17" />{{ s.label }}</button>
          }
        </nav>

        <div class="stack-lg">
          <!-- ============================================================ profile -->
          <app-card id="profil" appReveal="1">
            <app-card-head title="Profil" icon="UserRound" subtitle="Le fuseau horaire sert à afficher les heures de séance au bon moment." />
            <div class="grid-2 grid">
              <app-field label="Fuseau horaire"><select name="tz" [(ngModel)]="timeZone"><option value="Africa/Tunis">Tunis (UTC+1)</option><option value="Europe/Paris">Paris (UTC+1/+2)</option><option value="Africa/Casablanca">Casablanca</option><option value="America/Montreal">Montréal</option></select></app-field>
              <app-field label="Pays"><select name="country" [(ngModel)]="country"><option value="TN">Tunisie</option><option value="FR">France</option><option value="MA">Maroc</option><option value="CA">Canada</option></select></app-field>
            </div>
            <div class="row end"><app-button variant="primary" icon="Check" [busy]="savingProfile()" (click)="saveProfile()">Enregistrer</app-button></div>
          </app-card>

          <!-- ============================================================ security -->
          <app-card id="securite" appReveal="2" data-note="account.otp">
            <app-card-head title="Téléphone et sécurité" icon="ShieldCheck" subtitle="Un numéro vérifié permet de recevoir les rappels par SMS et de récupérer le compte.">
              @if (auth.me()?.phoneVerified) { <app-badge tone="positive">Vérifié</app-badge> } @else { <app-badge tone="caution">À vérifier</app-badge> }
            </app-card-head>
            <div class="phone">
              <app-field label="Numéro de téléphone"><input name="phone" [(ngModel)]="phoneNumber" placeholder="+216 …" /></app-field>
              <app-button variant="secondary" icon="Send" (click)="requestOtp()">{{ otpSent() ? 'Renvoyer le code' : 'Recevoir un code' }}</app-button>
            </div>
            @if (otpSent()) {
              <div class="otp-wrap rise">
                <p class="small muted">Saisissez le code à six chiffres reçu par SMS. <span class="caption">(Maquette : n’importe quels six chiffres.)</span></p>
                <div class="otp" (paste)="pasteOtp($event)">
                  @for (i of [0, 1, 2, 3, 4, 5]; track i) {
                    <input class="digit" inputmode="numeric" maxlength="1" [attr.aria-label]="'Chiffre ' + (i + 1)" [value]="digits()[i]" [class.filled]="!!digits()[i]" [class.bad]="otpError()"
                      (input)="typeDigit(i, $event)" (keydown.backspace)="backDigit(i, $event)" />
                  }
                </div>
                @if (otpError()) { <p class="err small"><app-icon name="CircleAlert" [size]="14" /> {{ otpError() }}</p> }
              </div>
            }
          </app-card>

          <!-- ============================================================ consents -->
          <app-card id="accords" appReveal="3" data-note="account.consents">
            <app-card-head title="Consentements" icon="FileCheck" subtitle="Chaque accord se donne et se retire séparément. La version acceptée est enregistrée." />
            <ul class="consents">
              @for (c of requiredConsents(); track c.type) {
                <li class="consent req">
                  <span class="ci"><app-icon name="Lock" [size]="17" /></span>
                  <div class="grow"><p class="strong small">{{ c.type === 'TERMS' ? 'Conditions d’utilisation' : 'Politique de confidentialité' }}</p><p class="caption">Version {{ c.version }} · acceptée le {{ date(c.grantedAt) }} · nécessaire au compte</p></div>
                  <app-badge tone="positive">Accepté</app-badge>
                </li>
              }
              @for (c of optional; track c.type) {
                <li class="consent" [class.on]="granted(c.type)">
                  <span class="ci"><app-icon [name]="c.icon" [size]="17" /></span>
                  <div class="grow"><p class="strong small">{{ c.title }}</p><p class="caption">{{ c.explains }}</p>@if (granted(c.type)) { <p class="caption on-since">Accordé le {{ date(grantedAt(c.type)) }}</p> }</div>
                  <app-toggle [checked]="granted(c.type)" [label]="c.title" [changed]="consentChanged(c.type)" />
                </li>
              }
            </ul>
          </app-card>

          <!-- ============================================================ notifications -->
          <app-card id="notifs" appReveal="4" data-note="account.prefs">
            <app-card-head title="Notifications" icon="Bell" subtitle="Quoi, et par où. Une notification ne contient jamais le texte d’un message." />
            <div class="matrix" role="table" aria-label="Préférences de notification">
              <div class="m-row head" role="row"><span role="columnheader"></span>@for (ch of channels; track ch) { <span role="columnheader">{{ CHANNEL_LABEL[ch] }}</span> }</div>
              @for (t of preferenceTypes(); track t) {
                <div class="m-row" role="row">
                  <span role="rowheader" class="small strong">{{ PREF_LABEL[t] ?? humanise(t) }}</span>
                  @for (ch of channels; track ch) { <span role="cell"><app-toggle [checked]="enabled(t, ch)" [label]="(PREF_LABEL[t] ?? t) + ' — ' + CHANNEL_LABEL[ch]" [changed]="preferenceChanged(t, ch)" /></span> }
                </div>
              }
            </div>
          </app-card>

          <!-- ============================================================ data -->
          <app-card id="donnees" appReveal="5" data-note="account.data">
            <app-card-head title="Mes données" icon="Database" subtitle="Les récupérer, ou tout effacer. Deux droits, deux boutons." />
            <div class="data">
              <div class="export">
                <span class="di"><app-icon name="Download" [size]="22" /></span>
                <div class="grow">
                  <p class="strong">Télécharger mes données</p>
                  <p class="small muted">Un fichier JSON avec votre compte, votre journal, vos bilans et vos objectifs. Préparé dans votre navigateur.</p>
                  @if (exported(); as x) {
                    <div class="ready rise">
                      <div class="chips">@for (k of sectionKeys(x); track k) { <span class="chip-soft">{{ x.sections[k].length }} · {{ k }}</span> }</div>
                      @if (x.notIncluded.length) { <p class="caption">Non inclus : {{ x.notIncluded.join(', ') }}.</p> }
                      <app-button size="sm" variant="primary" icon="Download" (click)="download(x)">Télécharger le fichier</app-button>
                    </div>
                  } @else {
                    <app-button size="sm" variant="secondary" icon="PackageOpen" [busy]="exporting()" (click)="exportData()">Préparer l’export</app-button>
                  }
                </div>
              </div>
              <div class="danger">
                <span class="di red"><app-icon name="Trash2" [size]="22" /></span>
                <div class="grow">
                  <p class="strong">Effacer mon compte</p>
                  <p class="small muted">Tout est supprimé, sauf ce que la loi oblige à garder (factures, journal d’audit), et cela vous est dit précisément.</p>
                  <app-button size="sm" variant="danger-quiet" icon="Trash2" (click)="confirmErase.set(true)">Effacer mon compte…</app-button>
                </div>
              </div>
            </div>
          </app-card>

          <div class="comfort" appReveal>
            <app-icon name="ALargeSmall" [size]="18" />
            <span class="grow small">Taille du texte, thème et animations se règlent depuis le bouton <b>Aa</b> de l’en-tête — ou ici : <button type="button" class="link" (click)="prefs.textSize.set(prefs.textSize() === 'normal' ? 'large' : 'normal')">{{ prefs.textSize() === 'normal' ? 'agrandir le texte' : 'texte normal' }}</button>.</span>
          </div>
        </div>
      </div>
    </div>

    @if (withdrawing(); as c) {
      <app-confirm [title]="'Retirer : ' + c.title + ' ?'" message="Vous pourrez redonner cet accord plus tard." [consequence]="c.withdraw" confirmLabel="Retirer l’accord"
        (confirmed)="withdraw(c.type)" (cancelled)="withdrawing.set(null)" />
    }

    @if (confirmErase()) {
      <app-dialog title="Effacer votre compte ?" subtitle="C’est définitif. Pensez à télécharger vos données avant." (dismissed)="confirmErase.set(false)">
        <div class="stack">
          <div class="notice notice-critical"><app-icon name="TriangleAlert" [size]="16" /><span>Journal, bilans, objectifs, messages et accès de votre thérapeute seront supprimés. Les séances à venir seront annulées.</span></div>
          <app-field label="Pour confirmer, tapez EFFACER">
            <input name="erase" [ngModel]="eraseWord()" (ngModelChange)="eraseWord.set($event)" autocomplete="off" placeholder="EFFACER" />
          </app-field>
        </div>
        <div footer>
          <app-button variant="quiet" (click)="confirmErase.set(false)">Annuler</app-button>
          <app-button variant="danger" icon="Trash2" [busy]="erasing()" [disabled]="eraseWord().trim().toUpperCase() !== 'EFFACER'" (click)="erase()">Effacer définitivement</app-button>
        </div>
      </app-dialog>
    }

    @if (erasureResult(); as r) {
      <app-dialog title="Votre compte est effacé." subtitle="Vous allez être déconnecté·e dans quelques secondes." (dismissed)="auth.logout()">
        <p>Seules ces données sont conservées, pour des raisons légales :</p>
        <ul class="kept">@for (k of r.retained; track k) { <li>{{ k }}</li> }</ul>
      </app-dialog>
    }
  `,
  styles: `
    .who { gap: var(--s-4); }
    .who h1 { font-size: 32px; }
    .layout { display: grid; grid-template-columns: 220px minmax(0, 1fr); gap: var(--s-8); align-items: start; }
    .toc { position: sticky; top: 92px; display: grid; gap: 4px; }
    .toc button { display: flex; align-items: center; gap: 10px; padding: 10px 14px; border-radius: 12px; border: 0; background: none; text-align: left; font-weight: 600; color: var(--ink-secondary); cursor: pointer; transition: all .25s var(--ease); }
    .toc button:hover { background: var(--surface-hover); color: var(--ink); }
    .toc button.on { background: var(--surface); color: var(--accent-ink); box-shadow: var(--shadow-sm); }
    .end { justify-content: flex-end; margin-top: var(--s-4); }
    .phone { display: grid; grid-template-columns: 1fr auto; gap: var(--s-3); align-items: end; }
    .otp-wrap { margin-top: var(--s-5); padding: var(--s-4); border-radius: 18px; background: var(--bg-sunken); display: grid; gap: var(--s-3); }
    .otp { display: flex; gap: 10px; }
    .digit { width: 54px; height: 64px; text-align: center; font-size: 28px; font-weight: 700; border-radius: 14px; border: 2px solid var(--line-strong); background: var(--surface); transition: border-color .2s, transform .3s var(--ease-spring), box-shadow .2s; }
    .digit:focus { outline: none; border-color: var(--accent); box-shadow: 0 0 0 5px color-mix(in srgb, var(--accent) 16%, transparent); transform: translateY(-2px); }
    .digit.filled { border-color: var(--accent); background: var(--accent-wash); animation: pop .3s var(--ease-spring); }
    .digit.bad { border-color: var(--critical); animation: shake .4s; }
    @keyframes pop { 50% { transform: scale(1.12); } }
    @keyframes shake { 25% { transform: translateX(-5px); } 75% { transform: translateX(5px); } }
    .err { display: flex; gap: 6px; align-items: center; color: var(--critical-ink); }
    .consents { display: grid; gap: 8px; }
    .consent { display: flex; gap: var(--s-3); align-items: flex-start; padding: 14px; border-radius: 16px; border: 1px solid var(--line); transition: background .4s, border-color .4s; }
    .consent.on { background: var(--accent-wash); border-color: var(--accent-line); }
    .consent.req { background: var(--bg-sunken); }
    .ci { width: 38px; height: 38px; border-radius: 12px; display: grid; place-items: center; background: var(--surface-sunken); color: var(--ink-tertiary); flex: none; transition: all .4s; }
    .consent.on .ci { background: var(--grad); color: #fff; }
    .on-since { color: var(--positive); margin-top: 2px; }
    .matrix { display: grid; gap: 2px; }
    .m-row { display: grid; grid-template-columns: minmax(0, 1fr) repeat(3, 100px); align-items: center; padding: 10px 12px; border-radius: 12px; }
    .m-row:not(.head):hover { background: var(--surface-hover); }
    .m-row.head span { font-size: 12px; font-weight: 700; color: var(--ink-tertiary); text-transform: uppercase; letter-spacing: .05em; text-align: center; }
    .m-row span[role='cell'] { display: flex; justify-content: center; }
    .data { display: grid; gap: var(--s-4); }
    .export, .danger { display: flex; gap: var(--s-4); padding: var(--s-4); border-radius: 18px; border: 1px solid var(--line); }
    .danger { border-color: #ffd0d8; background: linear-gradient(120deg, #fff7f8, var(--surface)); }
    :host-context([data-theme='dark']) .danger { background: var(--critical-tint); border-color: #5a2a36; }
    .export .grow, .danger .grow { display: grid; gap: 6px; justify-items: start; }
    .di { width: 46px; height: 46px; border-radius: 14px; display: grid; place-items: center; background: var(--accent-tint); color: var(--accent-ink); flex: none; }
    .di.red { background: var(--critical-tint); color: var(--critical-ink); }
    .ready { display: grid; gap: 8px; justify-items: start; padding: 12px; border-radius: 14px; background: var(--positive-tint); width: 100%; }
    .chips { display: flex; flex-wrap: wrap; gap: 6px; }
    .comfort { display: flex; gap: 10px; align-items: center; padding: 14px 18px; border-radius: 16px; background: var(--surface); border: 1px dashed var(--line-strong); color: var(--ink-secondary); }
    .link { border: 0; background: none; color: var(--accent-ink); font-weight: 650; cursor: pointer; padding: 0; text-decoration: underline; text-underline-offset: 3px; }
    .kept { list-style: disc; padding-left: 20px; margin-top: 8px; }
    @media (max-width: 960px) { .layout { grid-template-columns: 1fr; } .toc { position: static; grid-auto-flow: column; overflow-x: auto; } .m-row { grid-template-columns: minmax(0, 1fr) repeat(3, 64px); } .digit { width: 44px; height: 54px; } }
  `,
})
export class Account {
  private readonly api = inject(Api);
  private readonly toasts = inject(Toasts);
  private readonly host = inject(ElementRef).nativeElement as HTMLElement;
  protected readonly auth = inject(Auth);
  protected readonly prefs = inject(Prefs);

  protected readonly humanise = humanise;
  protected readonly date = date;
  protected readonly optional = OPTIONAL_CONSENTS;
  protected readonly PREF_LABEL = PREF_LABEL;
  protected readonly CHANNEL_LABEL = CHANNEL_LABEL;
  protected readonly channels: Preference['channel'][] = ['IN_APP', 'EMAIL', 'SMS'];
  protected readonly sections = [
    { id: 'profil', label: 'Profil', icon: 'UserRound' },
    { id: 'securite', label: 'Sécurité', icon: 'ShieldCheck' },
    { id: 'accords', label: 'Consentements', icon: 'FileCheck' },
    { id: 'notifs', label: 'Notifications', icon: 'Bell' },
    { id: 'donnees', label: 'Mes données', icon: 'Database' },
  ];

  protected timeZone = '';
  protected country = '';
  protected phoneNumber = '';

  protected readonly current = signal('profil');
  protected readonly consents = signal<Consent[]>([]);
  protected readonly preferences = signal<Preference[]>([]);
  protected readonly savingProfile = signal(false);
  protected readonly otpSent = signal(false);
  protected readonly digits = signal<string[]>(['', '', '', '', '', '']);
  protected readonly otpError = signal('');
  protected readonly exporting = signal(false);
  protected readonly exported = signal<ExportPayload | null>(null);
  protected readonly withdrawing = signal<(typeof OPTIONAL_CONSENTS)[number] | null>(null);
  protected readonly confirmErase = signal(false);
  protected readonly eraseWord = signal('');
  protected readonly erasing = signal(false);
  protected readonly erasureResult = signal<{ retained: string[] } | null>(null);

  protected readonly name = computed(() => NAMES[this.auth.me()?.id ?? ''] ?? this.auth.me()?.email ?? 'Mon compte');
  protected readonly requiredConsents = computed(() => this.consents().filter((c) => (c.type === 'TERMS' || c.type === 'PRIVACY') && c.active));
  protected readonly preferenceTypes = computed(() => [...new Set(this.preferences().map((p) => p.type))]);

  constructor() {
    const me = this.auth.me();
    this.timeZone = me?.timeZone ?? 'Africa/Tunis';
    this.country = me?.country ?? 'TN';
    this.phoneNumber = me?.phoneNumber ?? '';
    this.loadConsents();
    this.api.get<Preference[]>('/me/preferences').subscribe({ next: (list) => this.preferences.set(list), error: () => {} });
  }

  protected goTo(idv: string): void {
    this.current.set(idv);
    this.host.querySelector(`#${idv}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  private loadConsents(): void {
    this.api.get<Consent[]>('/me/consents').subscribe({ next: (list) => this.consents.set(list), error: () => {} });
  }

  protected granted(type: string): boolean {
    return this.consents().some((c) => c.type === type && c.active);
  }

  protected grantedAt(type: string): string | undefined {
    return this.consents().find((c) => c.type === type && c.active)?.grantedAt;
  }

  /** Granting is one click; withdrawing states its consequence first, because it deletes things. */
  protected consentChanged(type: string): (value: boolean) => void {
    return (value) => {
      if (!value) {
        this.withdrawing.set(OPTIONAL_CONSENTS.find((c) => c.type === type) ?? null);
        return;
      }
      this.api.post('/me/consents', { type }).subscribe({
        next: () => {
          this.loadConsents();
          this.toasts.success('Accord enregistré.');
        },
        error: (e) => this.toasts.error(describe(e)),
      });
    };
  }

  protected withdraw(type: string): void {
    this.withdrawing.set(null);
    this.api.delete(`/me/consents/${type}`).subscribe({
      next: () => {
        this.loadConsents();
        this.toasts.success('Accord retiré. Les données qui en dépendaient sont effacées.');
      },
      error: (e) => this.toasts.error(describe(e)),
    });
  }

  protected enabled(type: string, channel: string): boolean {
    return this.preferences().find((p) => p.type === type && p.channel === channel)?.enabled ?? false;
  }

  protected preferenceChanged(type: string, channel: string): (value: boolean) => void {
    return (value) => {
      const updated = this.preferences().map((p) => (p.type === type && p.channel === channel ? { ...p, enabled: value } : p));
      this.preferences.set(updated);
      this.api.put<Preference[]>('/me/preferences', { preferences: updated }).subscribe({
        next: (list) => this.preferences.set(list),
        error: (e) => this.toasts.error(describe(e)),
      });
    };
  }

  protected saveProfile(): void {
    this.savingProfile.set(true);
    this.api.patch('/me', { timeZone: this.timeZone, country: this.country, phoneNumber: this.phoneNumber || undefined }).subscribe({
      next: () => {
        this.savingProfile.set(false);
        this.toasts.success('Profil enregistré.');
        this.auth.restore().subscribe();
      },
      error: (e) => {
        this.savingProfile.set(false);
        this.toasts.error(describe(e));
      },
    });
  }

  protected requestOtp(): void {
    this.api.post('/me/phone/otp/request').subscribe({
      next: () => {
        this.otpSent.set(true);
        this.otpError.set('');
        this.digits.set(['', '', '', '', '', '']);
        this.toasts.info('Code envoyé.');
        setTimeout(() => (this.host.querySelector('.digit') as HTMLInputElement | null)?.focus(), 80);
      },
      error: (e) => this.toasts.error(describe(e)),
    });
  }

  protected typeDigit(i: number, event: Event): void {
    const input = event.target as HTMLInputElement;
    const v = input.value.replace(/\D/g, '').slice(-1);
    input.value = v;
    this.otpError.set('');
    this.digits.update((d) => d.map((x, j) => (j === i ? v : x)));
    if (v) (this.host.querySelectorAll('.digit')[i + 1] as HTMLInputElement | undefined)?.focus();
    if (this.digits().every(Boolean)) this.verifyOtp();
  }

  protected backDigit(i: number, event: Event): void {
    if (!this.digits()[i] && i > 0) {
      event.preventDefault();
      this.digits.update((d) => d.map((x, j) => (j === i - 1 ? '' : x)));
      (this.host.querySelectorAll('.digit')[i - 1] as HTMLInputElement | undefined)?.focus();
    }
  }

  protected pasteOtp(event: ClipboardEvent): void {
    const code = (event.clipboardData?.getData('text') ?? '').replace(/\D/g, '').slice(0, 6);
    if (code.length < 2) return;
    event.preventDefault();
    this.digits.set([...code.padEnd(6, ' ')].map((c) => c.trim()));
    if (code.length === 6) this.verifyOtp();
  }

  private verifyOtp(): void {
    this.api.post('/me/phone/otp/verify', { code: this.digits().join('') }).subscribe({
      next: () => {
        this.otpSent.set(false);
        this.toasts.success('Numéro vérifié.');
        this.auth.restore().subscribe();
      },
      error: (e) => this.otpError.set(describe(e)),
    });
  }

  protected exportData(): void {
    this.exporting.set(true);
    this.api.get<ExportPayload>('/me/export').subscribe({
      next: (payload) => {
        this.exported.set(payload);
        this.exporting.set(false);
      },
      error: (e) => {
        this.exporting.set(false);
        this.toasts.error(describe(e));
      },
    });
  }

  protected sectionKeys(x: ExportPayload): string[] {
    return Object.keys(x.sections ?? {});
  }

  /** Handing the file over in the browser: the export is never written to a server. */
  protected download(payload: ExportPayload): void {
    const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }));
    const link = Object.assign(document.createElement('a'), { href: url, download: `theraply-export-${payload.generatedAt.slice(0, 10)}.json` });
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  protected erase(): void {
    this.erasing.set(true);
    this.api.delete<{ retained: string[] }>('/me/account', { confirmation: 'ERASE MY ACCOUNT' }).subscribe({
      next: (result) => {
        this.erasing.set(false);
        this.confirmErase.set(false);
        this.erasureResult.set(result);
        setTimeout(() => this.auth.logout(), 6000);
      },
      error: (e) => {
        this.erasing.set(false);
        this.confirmErase.set(false);
        this.toasts.error(describe(e));
      },
    });
  }
}
