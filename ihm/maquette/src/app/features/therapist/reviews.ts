import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, describe } from '../../core/api';
import { Auth } from '../../core/auth';
import { ago, date } from '../../core/format';
import { Toasts } from '../../core/toast';
import { Button } from '../../ui/button';
import { Dialog } from '../../ui/dialog';
import { Field } from '../../ui/field';
import { Icon } from '../../ui/icon';
import { CountUp, Reveal } from '../../ui/motion';
import { Empty, Skeleton } from '../../ui/surfaces';

interface Review {
  reviewId: string;
  rating: number;
  comment?: string;
  createdAt: string;
  updatedAt?: string;
}

const REPORT_REASONS = [
  { value: 'FALSE_CLAIM', label: 'Décrit quelque chose qui n’a pas eu lieu' },
  { value: 'PERSONAL_INFORMATION', label: 'Révèle des informations personnelles' },
  { value: 'ABUSIVE', label: 'Insultant ou menaçant' },
  { value: 'NOT_A_PATIENT', label: 'N’a pas été écrit par un de mes patients' },
  { value: 'OTHER', label: 'Autre chose' },
];

/**
 * Ce que disent les patients, tel que les autres patients le voient.
 *
 * <p>Les avis sont anonymes et le thérapeute ne peut ni les modifier ni y répondre publiquement :
 * il peut seulement les signaler à la modération, avec un motif. La page le dit, pour que la
 * frustration d'un avis injuste trouve une issue prévue. Maquette : la note moyenne remplit ses
 * étoiles au dixième près, et la répartition se dessine barre par barre.
 */
@Component({
  selector: 'app-reviews',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, Button, Dialog, Field, Icon, CountUp, Reveal, Empty, Skeleton],
  template: `
    <div class="page">
      <header class="page-head" appReveal>
        <div><span class="eyebrow-row">Cabinet</span><h1>Avis</h1><p>Ce que les patients écrivent, tel que les autres patients le lisent. Anonyme, et sans droit de réponse publique — par choix.</p></div>
      </header>

      @if (loading()) {
        <app-skeleton [height]="220" />
      } @else if (!reviews().length) {
        <app-empty icon="Star" title="Pas encore d’avis" hint="Un patient peut laisser un avis après sa deuxième séance terminée." />
      } @else {
        <section class="summary hero" appReveal="1" data-note="reviews.summary">
          <div class="avg">
            <b [appCountUp]="average()" [decimals]="1"></b>
            <div class="stars" [attr.aria-label]="'Moyenne ' + average().toFixed(1) + ' sur 5'">
              @for (s of [1, 2, 3, 4, 5]; track s) {
                <span class="star"><app-icon name="Star" [size]="26" /><span class="fill" [style.width.%]="fillOf(s)" [style.--i]="s"><app-icon name="Star" [size]="26" /></span></span>
              }
            </div>
            <p class="caption">{{ reviews().length }} avis</p>
          </div>
          <div class="dist">
            @for (s of [5, 4, 3, 2, 1]; track s; let i = $index) {
              <div class="bar-row">
                <span class="small strong">{{ s }} <app-icon name="Star" [size]="12" /></span>
                <span class="bar"><i [style.width.%]="share(s)" [style.--i]="i"></i></span>
                <span class="caption n">{{ count(s) }}</span>
              </div>
            }
          </div>
        </section>

        <div class="list">
          @for (r of reviews(); track r.reviewId; let i = $index) {
            <article class="review" [appReveal]="i % 6">
              <div class="r-head">
                <span class="mini">@for (s of [1, 2, 3, 4, 5]; track s) { <app-icon name="Star" [size]="14" [class.on]="s <= r.rating" /> }</span>
                <span class="caption">{{ ago(r.createdAt) }}</span>
              </div>
              @if (r.comment) { <p class="quote">« {{ r.comment }} »</p> } @else { <p class="caption none">Note sans commentaire.</p> }
              <button type="button" class="flag" (click)="reporting.set(r)" data-note="reviews.report"><app-icon name="Flag" [size]="13" /> Signaler</button>
            </article>
          }
        </div>
      }
    </div>

    @if (reporting(); as r) {
      <app-dialog title="Signaler cet avis" subtitle="La modération l’examine. Il reste visible pendant l’examen ; vous serez informé de la décision." (dismissed)="reporting.set(null)">
        <div class="stack">
          <blockquote class="q">{{ r.comment || 'Note de ' + r.rating + ' sur 5 sans commentaire.' }}</blockquote>
          <div class="reasons" role="radiogroup" aria-label="Motif">
            @for (x of reasons; track x.value) { <label [class.on]="reason === x.value"><input type="radio" name="reason" [value]="x.value" [(ngModel)]="reason" /> {{ x.label }}</label> }
          </div>
          <app-field label="Précisions" [optional]="true" hint="Lues uniquement par l’équipe de modération."><textarea rows="3" [(ngModel)]="details"></textarea></app-field>
        </div>
        <div footer>
          <app-button variant="quiet" (click)="reporting.set(null)">Annuler</app-button>
          <app-button variant="primary" icon="Flag" [busy]="sending()" (click)="report(r)">Envoyer le signalement</app-button>
        </div>
      </app-dialog>
    }
  `,
  styles: `
    .summary { display: grid; grid-template-columns: auto 1fr; gap: var(--s-10); align-items: center; padding: var(--s-8) var(--s-10); margin-bottom: var(--s-6); }
    .avg { display: grid; justify-items: center; gap: 6px; }
    .avg b { font-size: 64px; letter-spacing: -0.05em; line-height: 1; font-family: var(--font-display); }
    .stars { display: flex; gap: 4px; }
    .star { position: relative; display: inline-flex; color: var(--line-strong); }
    .fill { position: absolute; inset: 0 auto 0 0; overflow: hidden; color: #f5b42a; animation: grow-x .7s var(--ease-out) calc(var(--i) * 120ms) both; transform-origin: left; }
    .fill ::ng-deep svg { fill: currentColor; }
    @keyframes grow-x { from { clip-path: inset(0 100% 0 0); } to { clip-path: inset(0 0 0 0); } }
    .dist { display: grid; gap: 8px; }
    .bar-row { display: grid; grid-template-columns: 44px 1fr 30px; gap: 10px; align-items: center; }
    .bar-row .strong { display: inline-flex; gap: 3px; align-items: center; }
    .bar { height: 12px; border-radius: 999px; background: var(--glass); overflow: hidden; }
    .bar i { display: block; height: 100%; border-radius: 999px; background: linear-gradient(90deg, #ffcf5a, #ff9a5a); transform-origin: left; animation: scale-x .9s var(--ease-out) calc(.3s + var(--i) * 90ms) both; }
    @keyframes scale-x { from { transform: scaleX(0); } }
    .n { text-align: right; }
    .list { display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: var(--s-4); }
    .review { display: grid; gap: 10px; align-content: start; padding: var(--s-5); border-radius: 22px; background: var(--surface); border: 1px solid var(--line); box-shadow: var(--shadow-sm); position: relative; }
    .r-head { display: flex; justify-content: space-between; align-items: center; }
    .mini { display: inline-flex; gap: 2px; color: var(--line-strong); }
    .mini .on { color: #f5b42a; }
    .mini .on ::ng-deep svg { fill: currentColor; }
    .quote { font-size: 15px; line-height: 1.6; font-style: italic; }
    .none { font-style: italic; }
    .flag { justify-self: end; display: inline-flex; align-items: center; gap: 5px; border: 0; background: none; color: var(--ink-tertiary); font-size: 12.5px; cursor: pointer; opacity: 0; transition: opacity .2s; }
    .review:hover .flag, .flag:focus-visible { opacity: 1; }
    .flag:hover { color: var(--critical-ink); }
    .q { margin: 0; padding: 12px 14px; border-left: 3px solid var(--accent); background: var(--bg-sunken); border-radius: 0 12px 12px 0; font-style: italic; }
    .reasons { display: grid; gap: 6px; }
    .reasons label { display: flex; gap: 10px; align-items: center; padding: 10px 12px; border-radius: 12px; border: 1.5px solid var(--line); cursor: pointer; }
    .reasons label.on { border-color: var(--accent); background: var(--accent-wash); }
    .reasons input { accent-color: var(--accent); }
    @media (max-width: 760px) { .summary { grid-template-columns: 1fr; } }
  `,
})
export class Reviews {
  private readonly api = inject(Api);
  private readonly toasts = inject(Toasts);

  protected readonly date = date;
  protected readonly ago = ago;
  protected readonly reasons = REPORT_REASONS;
  protected readonly reviews = signal<Review[]>([]);
  protected readonly loading = signal(true);
  protected readonly reporting = signal<Review | null>(null);
  protected readonly sending = signal(false);
  protected reason = 'FALSE_CLAIM';
  protected details = '';

  protected readonly average = computed(() => {
    const list = this.reviews();
    return list.length ? list.reduce((sum, r) => sum + r.rating, 0) / list.length : 0;
  });

  constructor() {
    const me = inject(Auth).me()?.id;
    this.api.get<Review[]>(`/therapists/${me}/reviews`).subscribe({
      next: (list) => {
        this.reviews.set([...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }

  /** How much of the n-th star is gold: 4.6 fills four stars and 60 % of the fifth. */
  protected fillOf(n: number): number {
    return Math.max(0, Math.min(1, this.average() - (n - 1))) * 100;
  }

  protected count(stars: number): number {
    return this.reviews().filter((r) => r.rating === stars).length;
  }

  protected share(stars: number): number {
    return this.reviews().length ? (this.count(stars) / this.reviews().length) * 100 : 0;
  }

  protected report(r: Review): void {
    this.sending.set(true);
    this.api.post('/reports', { targetType: 'REVIEW', targetId: r.reviewId, reasonCode: this.reason, details: this.details.trim() || null }).subscribe({
      next: () => {
        this.sending.set(false);
        this.reporting.set(null);
        this.details = '';
        this.toasts.success('Signalement envoyé. La modération va l’examiner.');
      },
      error: (e) => {
        this.sending.set(false);
        this.toasts.error(describe(e));
      },
    });
  }
}
