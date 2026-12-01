import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, describe } from '../../core/api';
import { Auth } from '../../core/auth';
import { date } from '../../core/format';
import { Toasts } from '../../core/toast';
import { Button } from '../../ui/button';
import { Dialog } from '../../ui/dialog';
import { Field } from '../../ui/field';
import { Card, Empty, Skeleton } from '../../ui/surfaces';
import { Icon } from '../../ui/icon';

interface Review {
  reviewId: string;
  rating: number;
  comment?: string;
  createdAt: string;
  updatedAt?: string;
}

const REPORT_REASONS = [
  { value: 'FALSE_CLAIM', label: 'States something that did not happen' },
  { value: 'PERSONAL_INFORMATION', label: 'Reveals personal information' },
  { value: 'ABUSIVE', label: 'Abusive or threatening' },
  { value: 'NOT_A_PATIENT', label: 'Not written by a patient of mine' },
  { value: 'OTHER', label: 'Something else' },
];

/**
 * What patients have said, as other patients see it.
 *
 * <p>Reviewers are anonymous to the therapist, by design, and a therapist cannot reply or remove a
 * review. They can report one: moderation decides, and the reason stays between them and the
 * platform.
 */
@Component({
  selector: 'app-reviews',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, Button, Card, Empty, Skeleton, Icon, Dialog, Field],
  template: `
    <div class="page">
      <div class="page-head">
        <div>
          <h1>Reviews</h1>
          <p>Published reviews, exactly as patients see them. Reviewers stay anonymous.</p>
        </div>
      </div>

      @if (loading()) {
        <app-skeleton [height]="200" />
      } @else if (!reviews().length) {
        <app-card>
          <app-empty
            icon="Star"
            title="No reviews yet"
            hint="Patients can review you after a completed session."
          />
        </app-card>
      } @else {
        <div class="summary">
          <app-card>
            <p class="figure">{{ average().toFixed(1) }}</p>
            <div class="stars" [attr.aria-label]="average().toFixed(1) + ' out of 5'">
              @for (i of [1, 2, 3, 4, 5]; track i) {
                <app-icon name="Star" [size]="16" [class.on]="i <= round(average())" />
              }
            </div>
            <p class="caption">{{ reviews().length }} review(s)</p>
          </app-card>
          <app-card>
            @for (n of [5, 4, 3, 2, 1]; track n) {
              <div class="bar-row">
                <span class="caption">{{ n }}</span>
                <div class="track"><div class="fill" [style.width.%]="share(n)"></div></div>
                <span class="caption count">{{ count(n) }}</span>
              </div>
            }
          </app-card>
        </div>

        <div class="stack" style="margin-top: var(--s-5)">
          @for (r of reviews(); track r.reviewId) {
            <app-card>
              <div class="row-between">
                <div class="stars">
                  @for (i of [1, 2, 3, 4, 5]; track i) {
                    <app-icon name="Star" [size]="14" [class.on]="i <= r.rating" />
                  }
                </div>
                <div class="row">
                  <span class="caption">{{ date(r.updatedAt || r.createdAt) }}</span>
                  <app-button size="sm" variant="quiet" icon="Flag" (click)="reporting.set(r)"
                    >Report</app-button
                  >
                </div>
              </div>
              @if (r.comment) {
                <p class="body">{{ r.comment }}</p>
              }
            </app-card>
          }
        </div>
      }

      @if (reporting(); as r) {
        <app-dialog
          title="Report this review"
          subtitle="The platform team reviews it. The patient is not told who reported it."
          (dismissed)="reporting.set(null)"
        >
          <div class="stack">
            <app-field label="Why">
              <select [(ngModel)]="reason" name="reason">
                @for (option of reasons; track option.value) {
                  <option [value]="option.value">{{ option.label }}</option>
                }
              </select>
            </app-field>
            <app-field label="Anything else" optional>
              <textarea [(ngModel)]="details" name="details" rows="3" maxlength="2000"></textarea>
            </app-field>
          </div>
          <div footer>
            <app-button variant="quiet" (click)="reporting.set(null)">Cancel</app-button>
            <app-button variant="primary" [busy]="sending()" (click)="report(r)"
              >Send report</app-button
            >
          </div>
        </app-dialog>
      }
    </div>
  `,
  styles: `
    .summary {
      display: grid;
      grid-template-columns: 220px 1fr;
      gap: var(--s-4);
    }
    @media (max-width: 640px) {
      .summary {
        grid-template-columns: 1fr;
      }
    }
    .figure {
      font-size: 48px;
      font-weight: 600;
      letter-spacing: -0.03em;
      line-height: 1;
    }
    .stars {
      display: inline-flex;
      gap: 2px;
      color: var(--line-strong);
      margin: var(--s-2) 0;
    }
    .stars .on {
      color: var(--caution);
    }
    .bar-row {
      display: grid;
      grid-template-columns: 16px 1fr 32px;
      gap: var(--s-3);
      align-items: center;
      padding: 3px 0;
    }
    .track {
      height: 8px;
      background: var(--surface-sunken);
      border-radius: var(--r-pill);
      overflow: hidden;
    }
    .fill {
      height: 100%;
      background: var(--accent);
      border-radius: var(--r-pill);
    }
    .count {
      text-align: right;
      font-variant-numeric: tabular-nums;
    }
    .body {
      white-space: pre-wrap;
      margin-top: var(--s-3);
    }
  `,
})
export class Reviews {
  private readonly api = inject(Api);
  private readonly toasts = inject(Toasts);

  protected readonly date = date;
  protected readonly round = Math.round;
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

  protected count(stars: number): number {
    return this.reviews().filter((r) => r.rating === stars).length;
  }

  protected share(stars: number): number {
    return this.reviews().length ? (this.count(stars) / this.reviews().length) * 100 : 0;
  }

  protected report(review: Review): void {
    this.sending.set(true);
    this.api
      .post('/reports', {
        targetType: 'REVIEW',
        targetId: review.reviewId,
        reasonCode: this.reason,
        details: this.details.trim() || null,
      })
      .subscribe({
        next: () => {
          this.sending.set(false);
          this.reporting.set(null);
          this.details = '';
          this.toasts.success('Reported. The platform team will look at it.');
        },
        error: (e) => {
          this.sending.set(false);
          this.toasts.error(describe(e));
        },
      });
  }
}
