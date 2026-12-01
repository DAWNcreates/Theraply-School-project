import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, ApiError, describe } from '../../core/api';
import { Auth } from '../../core/auth';
import { humanise, money } from '../../core/format';
import type { Credential, SessionType, TherapistProfile } from '../../core/models';
import { Toasts } from '../../core/toast';
import { APPROACHES, CONCERNS, GENDERS, LANGUAGES } from '../../core/vocab';
import { Avatar } from '../../ui/avatar';
import { Button } from '../../ui/button';
import { Chips, Field, Toggle } from '../../ui/field';
import { Icon } from '../../ui/icon';
import { Reveal } from '../../ui/motion';
import { Card, CardHead, Skeleton } from '../../ui/surfaces';
import { Ring } from '../../ui/visuals';

interface OwnProfile {
  profile: TherapistProfile;
  licenseNumber?: string;
  licenseAuthority?: string;
  licenseExpiresAt?: string;
  verificationStatus: string;
  maxActivePatients?: number;
}

type Section = 'presentation' | 'types' | 'accepting' | 'credentials';

const STAGES = [
  { key: 'PENDING', label: 'À compléter' },
  { key: 'IN_REVIEW', label: 'En revue' },
  { key: 'VERIFIED', label: 'Vérifié' },
];
const STATUS_TEXT: Record<string, string> = {
  PENDING: 'Les patients ne peuvent pas encore vous trouver : renseignez votre numéro d’inscription et vos diplômes ci-dessous.',
  IN_REVIEW: 'L’équipe vérifie vos justificatifs. Vous recevrez une notification dès que c’est fait.',
  VERIFIED: 'Vérifié. Les patients peuvent vous trouver et vous choisir.',
  REJECTED: 'Non approuvé. Corrigez vos informations d’inscription pour un nouvel examen.',
  EXPIRED: 'Votre inscription a expiré. Mettez sa date à jour pour être réexaminé.',
};

/**
 * Le profil public du thérapeute, et sa vérification.
 *
 * <p>Maquette : à gauche, l'aperçu exact de ce que verra un patient, mis à jour à chaque frappe —
 * on écrit pour un lecteur que l'on voit. Un anneau de complétude dit ce qui manque, et la
 * vérification est une frise en trois étapes plutôt qu'un statut technique (PENDING, IN_REVIEW).
 */
@Component({
  selector: 'app-therapist-profile',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, Avatar, Button, Chips, Field, Toggle, Icon, Reveal, Card, CardHead, Skeleton, Ring],
  template: `
    <div class="page wide">
      <header class="page-head" appReveal>
        <div><span class="eyebrow-row">Cabinet</span><h1>Mon profil</h1><p>Ce que les patients lisent avant de vous choisir — et la vérification de vos titres.</p></div>
      </header>

      @if (loading()) {
        <app-skeleton [height]="560" />
      } @else {
        <section class="verify" [attr.data-status]="status()" appReveal="1" data-note="profile.verify">
          <ol class="stages">
            @for (s of stages; track s.key; let i = $index) {
              <li [class.done]="i < stageIndex()" [class.on]="i === stageIndex()"><span class="dot">@if (i < stageIndex() || status() === 'VERIFIED') { <app-icon name="Check" [size]="14" /> } @else { {{ i + 1 }} }</span>{{ s.label }}</li>
            }
          </ol>
          <p class="small">{{ statusText() }}</p>
        </section>

        <div class="layout">
          <aside class="preview" data-note="profile.preview">
            <p class="eyebrow">Aperçu — vu par un patient</p>
            <article class="card">
              <div class="c-head">
                <app-avatar [who]="meId" [size]="72" />
                <div class="grow"><h3>{{ displayName || 'Votre nom' }}</h3><p class="caption">{{ years() }} · {{ languageList().map(h).join(', ') || 'Langues' }}</p></div>
                @if (status() === 'VERIFIED') { <span class="seal" title="Vérifié"><app-icon name="BadgeCheck" [size]="20" /></span> }
              </div>
              <p class="bio" [class.empty]="!bio">{{ bio || 'Votre présentation apparaîtra ici. Deux ou trois phrases suffisent : qui vous accompagnez, et comment.' }}</p>
              <div class="chips">@for (s of specializations(); track s) { <span class="chip-soft">{{ h(s) }}</span> }</div>
              <div class="chips">@for (a of approachList(); track a) { <span class="tag">{{ h(a) }}</span> }</div>
              <div class="types">@for (t of sessionTypes(); track $index) { <span><app-icon [name]="t.format === 'VIDEO' ? 'Video' : t.format === 'AUDIO' ? 'Phone' : 'MessageSquareText'" [size]="13" /> {{ money(t.priceMinor, t.currency) }}</span> }</div>
              <p class="accepting" [class.no]="!accepting()"><span class="live-dot"></span> {{ accepting() ? 'Accepte de nouveaux patients' : 'Ne prend pas de nouveaux patients' }}</p>
            </article>
            <div class="complete">
              <app-ring [value]="completeness().score" [max]="100" [size]="64" [stroke]="7" />
              <div><p class="strong">Profil complet à {{ completeness().score }} %</p>
                @for (m of completeness().missing.slice(0, 3); track m) { <p class="caption">· {{ m }}</p> }</div>
            </div>
          </aside>

          <div class="stack-lg">
            <app-card appReveal="2">
              <app-card-head title="Présentation" icon="UserRound" />
              <div class="grid2">
                <app-field label="Nom affiché" [error]="err('displayName')"><input [(ngModel)]="displayName" /></app-field>
                <app-field label="Années d’expérience"><input type="number" min="0" max="60" [(ngModel)]="yearsExperience" /></app-field>
              </div>
              <app-field label="Présentation" [hint]="bio.length + ' / 600 caractères — écrivez pour le patient, pas pour un jury.'">
                <textarea rows="4" maxlength="600" [(ngModel)]="bio"></textarea>
              </app-field>
              <p class="lbl">J’accompagne</p>
              <app-chips [options]="concerns" [selected]="specializations()" [changed]="setSpecializations" />
              <p class="lbl">Approches</p>
              <app-chips [options]="approaches" [selected]="approachList()" [changed]="setApproaches" />
              <p class="lbl">Langues</p>
              <app-chips [options]="languages" [selected]="languageList()" [changed]="setLanguages" />
              <div class="grid2 mt">
                <app-field label="Genre" [optional]="true"><select [(ngModel)]="gender"><option [ngValue]="null">Ne pas préciser</option>@for (g of genders; track g.value) { <option [ngValue]="g.value">{{ g.label }}</option> }</select></app-field>
                <app-field label="Publics" hint="Séparés par des virgules" [optional]="true"><input [(ngModel)]="populations" placeholder="Étudiants, jeunes adultes" /></app-field>
              </div>
              <div class="row end"><app-button variant="primary" icon="Check" [busy]="saving() === 'presentation'" (click)="savePresentation()">Enregistrer la présentation</app-button></div>
            </app-card>

            <app-card appReveal="3">
              <app-card-head title="Séances et tarifs" icon="Wallet" subtitle="Le prix affiché est celui que le patient paie, sans frais cachés." />
              <div class="trows">
                @for (t of sessionTypes(); track $index; let i = $index) {
                  <div class="trow">
                    <select [ngModel]="t.format" (ngModelChange)="patchType(i, { format: $event })" aria-label="Format"><option value="VIDEO">Vidéo</option><option value="AUDIO">Audio</option><option value="TEXT">Écrit</option></select>
                    <label class="num"><input type="number" min="20" max="120" step="5" [ngModel]="t.durationMinutes" (ngModelChange)="patchType(i, { durationMinutes: +$event })" aria-label="Durée" /> min</label>
                    <label class="num"><input type="number" min="0" step="5" [ngModel]="t.priceMinor / 100" (ngModelChange)="patchType(i, { priceMinor: toMinor($event) })" aria-label="Prix" /> DT</label>
                    <button type="button" class="rm" (click)="removeType(i)" aria-label="Retirer"><app-icon name="X" [size]="14" /></button>
                  </div>
                }
              </div>
              <div class="row-between mt"><app-button size="sm" variant="quiet" icon="Plus" (click)="addType()">Ajouter un format</app-button><app-button variant="secondary" icon="Check" [busy]="saving() === 'types'" (click)="saveTypes()">Enregistrer les tarifs</app-button></div>
            </app-card>

            <app-card appReveal="4">
              <app-card-head title="Nouveaux patients" icon="UserPlus" />
              <label class="accept"><span class="grow"><b>J’accepte de nouveaux patients</b><span class="caption block">Désactivé, vous n’apparaissez plus dans les propositions ; vos patients actuels ne voient aucune différence.</span></span><app-toggle [checked]="accepting()" label="Accepter de nouveaux patients" [changed]="setAccepting" /></label>
              <div class="row-between mt"><app-field label="Patients suivis au maximum" [optional]="true"><input type="number" min="1" max="80" [(ngModel)]="maxActive" class="short" /></app-field><app-button variant="secondary" icon="Check" [busy]="saving() === 'accepting'" (click)="saveAccepting()">Enregistrer</app-button></div>
            </app-card>

            <app-card appReveal="5" data-note="profile.credentials">
              <app-card-head title="Inscription et diplômes" icon="GraduationCap" subtitle="Vérifiés par l’équipe avant que les patients puissent vous trouver." />
              <div class="grid3">
                <app-field label="Numéro d’inscription" [error]="err('licenseNumber')"><input [(ngModel)]="licenseNumber" placeholder="PSY-TN-…" /></app-field>
                <app-field label="Autorité"><input [(ngModel)]="licenseAuthority" placeholder="Ordre des psychologues" /></app-field>
                <app-field label="Valable jusqu’au"><input type="date" [(ngModel)]="licenseExpiresAt" /></app-field>
              </div>
              <p class="lbl">Diplômes</p>
              <div class="creds">
                @for (c of credentials(); track $index; let i = $index) {
                  <div class="cred">
                    <app-icon name="GraduationCap" [size]="18" />
                    <input class="wide" [ngModel]="c.title" (ngModelChange)="patchCredential(i, { title: $event })" placeholder="Intitulé du diplôme" aria-label="Diplôme" />
                    <input [ngModel]="c.institution" (ngModelChange)="patchCredential(i, { institution: $event })" placeholder="Établissement" aria-label="Établissement" />
                    <input class="year" type="number" [ngModel]="c.year" (ngModelChange)="patchCredential(i, { year: +$event })" placeholder="Année" aria-label="Année" />
                    <button type="button" class="rm" (click)="removeCredential(i)" aria-label="Retirer"><app-icon name="X" [size]="14" /></button>
                  </div>
                }
              </div>
              <div class="row-between mt"><app-button size="sm" variant="quiet" icon="Plus" (click)="addCredential()">Ajouter un diplôme</app-button><app-button variant="primary" icon="Send" [busy]="saving() === 'credentials'" (click)="saveCredentials()">{{ status() === 'VERIFIED' ? 'Mettre à jour' : 'Envoyer pour vérification' }}</app-button></div>
            </app-card>
          </div>
        </div>
      }
    </div>
  `,
  styles: `
    .wide { max-width: 1280px; }
    .verify { display: grid; grid-template-columns: auto 1fr; gap: var(--s-6); align-items: center; padding: var(--s-5) var(--s-6); border-radius: 22px; margin-bottom: var(--s-6); background: var(--caution-tint); border: 1px solid #f0dcb4; }
    .verify[data-status='IN_REVIEW'] { background: var(--accent-wash); border-color: var(--accent-line); }
    .verify[data-status='VERIFIED'] { background: var(--positive-tint); border-color: color-mix(in srgb, var(--positive) 30%, transparent); }
    .stages { display: flex; gap: 6px; align-items: center; }
    .stages li { display: flex; align-items: center; gap: 8px; font-weight: 650; font-size: 13px; color: var(--ink-tertiary); }
    .stages li + li::before { content: ''; width: 34px; height: 3px; border-radius: 3px; background: var(--line-strong); margin-right: 2px; }
    .stages li.done + li::before, .stages li.on::before { background: var(--grad); }
    .dot { width: 28px; height: 28px; border-radius: 50%; display: grid; place-items: center; background: var(--surface); border: 2px solid var(--line-strong); font-size: 12px; }
    .on { color: var(--ink) !important; }
    .on .dot { border-color: var(--accent); box-shadow: 0 0 0 5px color-mix(in srgb, var(--accent) 16%, transparent); animation: breathe 2.4s infinite; }
    .done .dot, [data-status='VERIFIED'] .on .dot { background: var(--positive); border-color: var(--positive); color: #fff; animation: none; }
    .layout { display: grid; grid-template-columns: 360px minmax(0, 1fr); gap: var(--s-6); align-items: start; }
    .preview { position: sticky; top: 92px; display: grid; gap: var(--s-4); }
    .card { display: grid; gap: 12px; padding: var(--s-6); border-radius: 26px; background: var(--surface); border: 2px solid var(--accent); box-shadow: var(--shadow-lg); }
    .c-head { display: flex; gap: 14px; align-items: center; }
    .c-head h3 { font-size: 19px; }
    .seal { color: var(--positive); animation: pop .5s var(--ease-spring); }
    @keyframes pop { from { transform: scale(0); } }
    .bio { font-size: 14px; line-height: 1.6; color: var(--ink-secondary); }
    .bio.empty { font-style: italic; color: var(--ink-tertiary); }
    .chips { display: flex; flex-wrap: wrap; gap: 6px; }
    .chips:empty { display: none; }
    .tag { font-size: 12px; font-weight: 600; padding: 3px 9px; border-radius: 999px; background: var(--surface-sunken); }
    .types { display: flex; gap: 6px; flex-wrap: wrap; }
    .types span { display: inline-flex; align-items: center; gap: 5px; font-size: 12.5px; font-weight: 700; padding: 5px 10px; border-radius: 10px; background: var(--accent-wash); color: var(--accent-ink); }
    .accepting { display: flex; align-items: center; gap: 8px; font-size: 13px; font-weight: 650; color: var(--positive); }
    .accepting.no { color: var(--ink-tertiary); }
    .accepting.no .live-dot { background: var(--ink-tertiary); animation: none; }
    .complete { display: flex; gap: 14px; align-items: center; padding: var(--s-4); border-radius: 20px; background: var(--surface); border: 1px solid var(--line); }
    .grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 12px; }
    .grid3 { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 12px; }
    .lbl { font-weight: 650; font-size: 13.5px; margin: 14px 0 8px; }
    .mt { margin-top: 14px; }
    .end { justify-content: flex-end; margin-top: 16px; }
    .trows { display: grid; gap: 8px; }
    .trow, .cred { display: flex; gap: 8px; align-items: center; padding: 8px; border-radius: 14px; background: var(--bg-sunken); }
    .trow select, .trow input, .cred input { height: 40px; border: 1.5px solid var(--line-strong); border-radius: 11px; padding: 0 10px; background: var(--surface); }
    .num { display: inline-flex; align-items: center; gap: 6px; font-size: 13px; color: var(--ink-secondary); }
    .num input { width: 84px; }
    .cred .wide { flex: 1; }
    .cred .year { width: 90px; }
    .creds { display: grid; gap: 8px; }
    .rm { width: 30px; height: 30px; border-radius: 50%; border: 0; background: var(--surface); cursor: pointer; display: grid; place-items: center; color: var(--ink-tertiary); margin-left: auto; }
    .rm:hover { background: var(--critical-tint); color: var(--critical-ink); }
    .accept { display: flex; gap: 12px; align-items: center; padding: 12px; border-radius: 14px; background: var(--bg-sunken); cursor: pointer; }
    .block { display: block; }
    .short { width: 120px !important; }
    @media (max-width: 1100px) { .layout { grid-template-columns: 1fr; } .preview { position: static; } .verify { grid-template-columns: 1fr; } .grid3 { grid-template-columns: 1fr; } }
  `,
})
export class TherapistProfilePage {
  private readonly api = inject(Api);
  private readonly toasts = inject(Toasts);
  protected readonly meId = inject(Auth).me()?.id ?? 'neutral';

  protected readonly money = money;
  protected readonly concerns = CONCERNS;
  protected readonly approaches = APPROACHES;
  protected readonly languages = LANGUAGES;
  protected readonly genders = GENDERS;
  protected readonly stages = STAGES;

  protected readonly own = signal<OwnProfile | null>(null);
  protected readonly loading = signal(true);
  protected readonly saving = signal<Section | null>(null);
  protected readonly errors = signal<Record<string, string>>({});

  protected displayName = '';
  protected bio = '';
  protected yearsExperience: number | null = null;
  protected gender: string | null = null;
  protected populations = '';
  protected readonly specializations = signal<string[]>([]);
  protected readonly approachList = signal<string[]>([]);
  protected readonly languageList = signal<string[]>([]);
  protected readonly sessionTypes = signal<SessionType[]>([]);
  protected readonly accepting = signal(true);
  protected maxActive: number | null = null;
  protected licenseNumber = '';
  protected licenseAuthority = '';
  protected licenseExpiresAt = '';
  protected readonly credentials = signal<Credential[]>([]);

  protected readonly setSpecializations = (v: string[]) => this.specializations.set(v);
  protected readonly setApproaches = (v: string[]) => this.approachList.set(v);
  protected readonly setLanguages = (v: string[]) => this.languageList.set(v);
  protected readonly setAccepting = (v: boolean) => this.accepting.set(v);

  protected readonly status = computed(() => this.own()?.verificationStatus ?? 'PENDING');
  protected readonly stageIndex = computed(() => ({ PENDING: 0, REJECTED: 0, EXPIRED: 0, IN_REVIEW: 1, VERIFIED: 2 } as Record<string, number>)[this.status()] ?? 0);
  protected readonly statusText = computed(() => STATUS_TEXT[this.status()] ?? humanise(this.status()));
  private readonly tick = signal(0);

  /** What is still missing, in the order a patient would notice it. */
  protected readonly completeness = computed(() => {
    this.tick();
    const checks: [boolean, string][] = [
      [this.bio.trim().length >= 80, 'Une présentation d’au moins deux phrases'],
      [this.specializations().length > 0, 'Les situations que vous accompagnez'],
      [this.approachList().length > 0, 'Vos approches'],
      [this.sessionTypes().length > 0, 'Au moins un format de séance et son prix'],
      [this.credentials().some((c) => c.title?.trim()), 'Un diplôme'],
      [!!this.licenseNumber.trim(), 'Votre numéro d’inscription'],
      [(this.yearsExperience ?? 0) >= 0 && this.yearsExperience !== null, 'Vos années d’expérience'],
    ];
    const done = checks.filter(([ok]) => ok).length;
    return { score: Math.round((done / checks.length) * 100), missing: checks.filter(([ok]) => !ok).map(([, label]) => label) };
  });

  constructor() {
    this.load();
    // The template edits plain fields too; a light tick keeps the preview's completeness honest.
    const timer = setInterval(() => this.tick.update((t) => t + 1), 800);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }

  private load(): void {
    this.api.get<OwnProfile>('/therapists/me/profile').subscribe({
      next: (o) => {
        this.fill(o);
        this.loading.set(false);
      },
      error: (e) => {
        this.loading.set(false);
        this.toasts.error(describe(e));
      },
    });
  }

  private fill(o: OwnProfile): void {
    const p = o.profile;
    this.own.set(o);
    this.displayName = p.displayName ?? '';
    this.bio = p.bio ?? '';
    this.yearsExperience = p.yearsExperience ?? null;
    this.gender = p.gender ?? null;
    this.populations = (p.clientPopulations ?? []).join(', ');
    this.specializations.set(p.specializations ?? []);
    this.approachList.set(p.approaches ?? []);
    this.languageList.set(p.languages ?? []);
    this.sessionTypes.set((p.sessionTypes ?? []).map((t) => ({ ...t })));
    this.accepting.set(p.acceptingNewPatients ?? true);
    this.maxActive = o.maxActivePatients ?? null;
    this.licenseNumber = o.licenseNumber ?? '';
    this.licenseAuthority = o.licenseAuthority ?? '';
    this.licenseExpiresAt = o.licenseExpiresAt ?? '';
    this.credentials.set((p.credentials ?? []).map((c) => ({ ...c })));
  }

  protected h(code: string): string {
    return [...CONCERNS, ...APPROACHES, ...LANGUAGES].find((o) => o.value === code)?.label ?? humanise(code);
  }

  protected years(): string {
    const y = Number(this.yearsExperience ?? 0);
    return y < 1 ? 'Moins d’un an d’expérience' : `${y} an${y > 1 ? 's' : ''} d’expérience`;
  }

  protected err(name: string): string {
    return this.errors()[name] ?? '';
  }

  protected toMinor(value: string | number): number {
    return Math.round(Number(value || 0) * 100);
  }

  protected patchType(index: number, change: Partial<SessionType>): void {
    this.sessionTypes.update((list) => list.map((t, i) => (i === index ? { ...t, ...change } : t)));
  }

  protected addType(): void {
    this.sessionTypes.update((list) => [...list, { format: 'VIDEO', durationMinutes: 50, priceMinor: 6000, currency: 'TND' }]);
  }

  protected removeType(index: number): void {
    this.sessionTypes.update((list) => list.filter((_, i) => i !== index));
  }

  protected patchCredential(index: number, change: Partial<Credential>): void {
    this.credentials.update((list) => list.map((c, i) => (i === index ? { ...c, ...change } : c)));
  }

  protected addCredential(): void {
    this.credentials.update((list) => [...list, { title: '' }]);
  }

  protected removeCredential(index: number): void {
    this.credentials.update((list) => list.filter((_, i) => i !== index));
  }

  protected savePresentation(): void {
    if (!this.displayName.trim()) {
      this.errors.set({ displayName: 'Le nom affiché est nécessaire : c’est ce que le patient lit en premier.' });
      return;
    }
    this.save('presentation', '/therapists/me/profile', {
      displayName: this.displayName.trim(),
      bio: this.bio.trim() || null,
      yearsExperience: this.yearsExperience === null ? null : Number(this.yearsExperience),
      gender: this.gender,
      specializations: this.specializations(),
      approaches: this.approachList(),
      languages: this.languageList(),
      clientPopulations: this.populations.split(',').map((s) => s.trim()).filter(Boolean),
    }, 'Présentation enregistrée.');
  }

  protected saveTypes(): void {
    this.save('types', '/therapists/me/session-types', { sessionTypes: this.sessionTypes() }, 'Tarifs enregistrés.');
  }

  protected saveAccepting(): void {
    this.save('accepting', '/therapists/me/accepting-patients', { acceptingNewPatients: this.accepting(), maxActivePatients: this.maxActive === null ? null : Number(this.maxActive) }, 'Enregistré.');
  }

  protected saveCredentials(): void {
    if (!this.licenseNumber.trim()) {
      this.errors.set({ licenseNumber: 'Le numéro d’inscription est nécessaire pour la vérification.' });
      return;
    }
    this.save('credentials', '/therapists/me/credentials', {
      licenseNumber: this.licenseNumber.trim(),
      licenseAuthority: this.licenseAuthority.trim() || null,
      licenseExpiresAt: this.licenseExpiresAt || null,
      credentials: this.credentials().filter((c) => c.title?.trim()).map((c) => ({ title: c.title.trim(), institution: c.institution?.trim() || null, year: c.year ?? null })),
    }, this.status() === 'VERIFIED' ? 'Informations mises à jour.' : 'Envoyé. La vérification prend quelques instants dans la maquette.');
    if (this.status() !== 'VERIFIED') setTimeout(() => this.load(), 8600);
  }

  private save(kind: Section, path: string, body: unknown, message: string): void {
    this.saving.set(kind);
    this.errors.set({});
    this.api.put<OwnProfile>(path, body).subscribe({
      next: (o) => {
        this.saving.set(null);
        this.fill(o);
        this.toasts.success(message);
      },
      error: (e) => {
        this.saving.set(null);
        if (e instanceof ApiError) this.errors.set(e.fieldErrors);
        this.toasts.error(describe(e));
      },
    });
  }
}
