import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, describe } from '../../core/api';
import { Toasts } from '../../core/toast';
import { Button } from '../../ui/button';
import { Field } from '../../ui/field';
import { Card, CardHead, Skeleton } from '../../ui/surfaces';
import { Icon } from '../../ui/icon';

interface IndexStatus {
  embeddingModel: string;
  dimension: number;
  staleChunks: number;
}

interface Report {
  patientsProcessed: number;
  sourcesIndexed: number;
  staleRemaining: number;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The personal-retrieval index, operationally.
 *
 * <p>An administrator sees counts and model names — never an excerpt. Stale excerpts were embedded
 * by a model other than the current one; retrieval ignores them until they are re-indexed, so a
 * stale count above zero means some patients get poorer answers, not wrong ones.
 */
@Component({
  selector: 'app-admin-ai',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, Button, Field, Card, CardHead, Skeleton, Icon],
  template: `
    <div class="page">
      <div class="page-head">
        <div>
          <h1>AI index</h1>
          <p>
            The embeddings behind each patient's personal search. Counts only — no content is shown
            here.
          </p>
        </div>
        <app-button size="sm" variant="quiet" icon="RefreshCw" (click)="load()">Refresh</app-button>
      </div>

      @if (loading()) {
        <app-skeleton [height]="140" />
      } @else if (status(); as s) {
        <div class="grid grid-3">
          <app-card>
            <p class="caption">Current model</p>
            <p class="strong mono model">{{ s.embeddingModel }}</p>
          </app-card>
          <app-card>
            <p class="caption">Dimensions</p>
            <p class="stat">{{ s.dimension }}</p>
          </app-card>
          <app-card [accent]="s.staleChunks > 0">
            <p class="caption">Stale excerpts</p>
            <p class="stat">{{ s.staleChunks.toLocaleString('en-GB') }}</p>
          </app-card>
        </div>

        <div class="grid grid-2" style="margin-top: var(--s-5)">
          <app-card>
            <app-card-head
              title="Re-index stale patients"
              icon="RefreshCw"
              subtitle="Runs in batches. Each run reports what is left."
            />
            <div class="stack">
              <app-field label="Patients per batch">
                <input type="number" min="1" max="500" [(ngModel)]="limit" name="limit" />
              </app-field>
              <div class="row" style="justify-content: flex-end">
                <app-button
                  variant="primary"
                  [busy]="running() === 'stale'"
                  [disabled]="s.staleChunks === 0"
                  (click)="reindexStale()"
                >
                  Run a batch
                </app-button>
              </div>
            </div>
          </app-card>

          <app-card>
            <app-card-head
              title="Re-index one patient"
              icon="UserRound"
              subtitle="Only sources the patient has consented to are indexed."
            />
            <div class="stack">
              <app-field
                label="Patient id"
                [error]="patientId && !validId() ? 'Not a valid id.' : ''"
              >
                <input
                  [(ngModel)]="patientId"
                  name="patientId"
                  class="mono"
                  placeholder="00000000-0000-0000-0000-000000000000"
                />
              </app-field>
              <div class="row" style="justify-content: flex-end">
                <app-button
                  variant="secondary"
                  [busy]="running() === 'one'"
                  [disabled]="!validId()"
                  (click)="reindexOne()"
                  >Re-index</app-button
                >
              </div>
            </div>
          </app-card>
        </div>

        @if (report(); as r) {
          <div class="notice notice-accent" style="margin-top: var(--s-5)">
            <app-icon name="CircleCheck" [size]="16" />
            <span>
              {{ r.patientsProcessed }} patient(s) processed, {{ r.sourcesIndexed }} source(s)
              indexed, {{ r.staleRemaining.toLocaleString('en-GB') }} stale excerpt(s) remaining.
            </span>
          </div>
        }
      }
    </div>
  `,
  styles: `
    .model {
      margin-top: var(--s-2);
      overflow-wrap: anywhere;
    }
  `,
})
export class AdminAi {
  private readonly api = inject(Api);
  private readonly toasts = inject(Toasts);

  protected readonly status = signal<IndexStatus | null>(null);
  protected readonly report = signal<Report | null>(null);
  protected readonly loading = signal(true);
  protected readonly running = signal<'stale' | 'one' | null>(null);
  protected limit = 50;
  protected patientId = '';

  constructor() {
    this.load();
  }

  protected validId(): boolean {
    return UUID.test(this.patientId.trim());
  }

  protected load(): void {
    this.api.get<IndexStatus>('/admin/ai/index').subscribe({
      next: (s) => {
        this.status.set(s);
        this.loading.set(false);
      },
      error: (e) => {
        this.loading.set(false);
        this.toasts.error(describe(e));
      },
    });
  }

  protected reindexStale(): void {
    this.run(
      'stale',
      this.api.post<Report>('/admin/ai/index/reindex', undefined, { limit: this.limit }),
    );
  }

  protected reindexOne(): void {
    this.run(
      'one',
      this.api.post<Report>(`/admin/ai/index/patients/${this.patientId.trim()}/reindex`),
    );
  }

  private run(kind: 'stale' | 'one', request: ReturnType<Api['post']>): void {
    this.running.set(kind);
    request.subscribe({
      next: (r) => {
        this.running.set(null);
        const report = r as Report;
        this.report.set(report);
        this.status.update((s) => (s ? { ...s, staleChunks: report.staleRemaining } : s));
      },
      error: (e) => {
        this.running.set(null);
        this.toasts.error(describe(e));
      },
    });
  }
}
