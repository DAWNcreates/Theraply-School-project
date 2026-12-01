import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, describe } from '../../core/api';
import { ago, dateTime, humanise, shortRef } from '../../core/format';
import { Toasts } from '../../core/toast';
import { Button } from '../../ui/button';
import { Dialog } from '../../ui/dialog';
import { Field } from '../../ui/field';
import { Badge, Card, Empty, Skeleton } from '../../ui/surfaces';
import { Icon } from '../../ui/icon';

interface Incident {
  incidentId: string;
  patientId: string;
  kind: 'RISK' | 'SAFETY_DEGRADED';
  level: string;
  urgent: boolean;
  status: 'OPEN' | 'ACKNOWLEDGED' | 'IN_REVIEW' | 'RESOLVED';
  source: string;
  sourceRef?: string;
  openedAt: string;
  acknowledgedAt?: string;
  reviewStartedAt?: string;
  resolvedAt?: string;
  resolutionCode?: string;
}

const FILTERS: { label: string; statuses: string[] }[] = [
  { label: 'Needs a person', statuses: ['OPEN', 'ACKNOWLEDGED', 'IN_REVIEW'] },
  { label: 'Open', statuses: ['OPEN'] },
  { label: 'Resolved', statuses: ['RESOLVED'] },
];

const RESOLUTIONS = [
  { value: 'THERAPIST_CONTACTED_PATIENT', label: 'Therapist contacted the patient' },
  { value: 'EMERGENCY_SERVICES_INVOLVED', label: 'Emergency services involved' },
  { value: 'RESOURCES_PROVIDED', label: 'Crisis resources provided' },
  { value: 'FALSE_POSITIVE', label: 'Not a risk on review' },
  { value: 'CLASSIFIER_RESTORED', label: 'Classifier restored (degraded mode)' },
  { value: 'OTHER', label: 'Other' },
];

const SOURCE_WORDS: Record<string, string> = {
  MESSAGE: 'A message to their therapist',
  JOURNAL: 'A journal entry',
  AI_INPUT: 'What they typed to an AI feature',
  AI_OUTPUT: 'What an AI feature was about to say',
};

/**
 * The safety review queue.
 *
 * <p>Urgent first, then oldest first — the server's order, kept. Incidents carry no text by
 * design: the queue says what kind of thing was flagged, where, and how serious, and the person
 * reviewing it acts through the patient's therapist and the crisis procedure, not by reading their
 * words here. Resolution is a code, never a narrative.
 */
@Component({
  selector: 'app-safety-queue',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, Button, Field, Card, Badge, Empty, Skeleton, Icon, Dialog],
  template: `
    <div class="page">
      <div class="page-head">
        <div>
          <h1>Safety queue</h1>
          <p>Flags that need a person. Urgent first, then oldest.</p>
        </div>
        <app-button size="sm" variant="quiet" icon="RefreshCw" (click)="load()">Refresh</app-button>
      </div>

      <div class="toolbar">
        <div class="segmented">
          @for (f of filters; track f.label; let i = $index) {
            <button [class.on]="filter() === i" (click)="setFilter(i)">{{ f.label }}</button>
          }
        </div>
        <span class="caption">{{ total() }} incident(s)</span>
      </div>

      @if (loading()) {
        <div class="stack">
          <app-skeleton [height]="84" />
          <app-skeleton [height]="84" />
        </div>
      } @else if (!incidents().length) {
        <app-card>
          <app-empty
            icon="ShieldCheck"
            title="Nothing here"
            hint="New flags appear at the top of this queue."
          />
        </app-card>
      } @else {
        <div class="stack">
          @for (i of incidents(); track i.incidentId) {
            <app-card [class.urgent]="i.urgent && i.status !== 'RESOLVED'">
              <div class="incident">
                <span class="glyph" [class]="'glyph lv-' + i.level">
                  <app-icon
                    [name]="i.kind === 'RISK' ? 'ShieldAlert' : 'ServerCrash'"
                    [size]="18"
                  />
                </span>
                <div class="grow">
                  <div class="row wrap" style="gap: var(--s-2)">
                    <p class="strong">
                      {{
                        i.kind === 'RISK' ? humanise(i.level) + ' risk' : 'Safety check unavailable'
                      }}
                    </p>
                    @if (i.urgent) {
                      <app-badge tone="critical">Urgent</app-badge>
                    }
                    <app-badge [tone]="statusTone(i.status)">{{ humanise(i.status) }}</app-badge>
                  </div>
                  <p class="small muted">
                    {{ sourceWords(i.source) }} · patient
                    <span class="mono">{{ shortRef(i.patientId) }}</span>
                  </p>
                  <p class="caption">
                    Opened {{ ago(i.openedAt) }} ({{ dateTime(i.openedAt) }})
                    @if (i.acknowledgedAt) {
                      · acknowledged {{ ago(i.acknowledgedAt) }}
                    }
                    @if (i.resolvedAt) {
                      · resolved {{ ago(i.resolvedAt) }} as {{ humanise(i.resolutionCode) }}
                    }
                  </p>
                </div>
                <div class="actions">
                  @if (i.status === 'OPEN') {
                    <app-button
                      size="sm"
                      variant="primary"
                      [busy]="busyId() === i.incidentId"
                      (click)="step(i, 'acknowledge')"
                      >Acknowledge</app-button
                    >
                  }
                  @if (i.status === 'OPEN' || i.status === 'ACKNOWLEDGED') {
                    <app-button
                      size="sm"
                      variant="secondary"
                      [disabled]="busyId() === i.incidentId"
                      (click)="step(i, 'review')"
                      >Start review</app-button
                    >
                  }
                  @if (i.status !== 'RESOLVED') {
                    <app-button size="sm" variant="tinted" (click)="resolving.set(i)"
                      >Resolve</app-button
                    >
                  }
                </div>
              </div>
            </app-card>
          }
        </div>
      }

      @if (resolving(); as i) {
        <app-dialog
          title="Resolve incident"
          subtitle="Recorded as a code. There is no free-text field, on purpose."
          (dismissed)="resolving.set(null)"
        >
          <app-field label="Outcome">
            <select [(ngModel)]="resolution" name="resolution">
              @for (r of resolutions; track r.value) {
                <option [value]="r.value">{{ r.label }}</option>
              }
            </select>
          </app-field>
          <div footer>
            <app-button variant="quiet" (click)="resolving.set(null)">Cancel</app-button>
            <app-button variant="primary" [busy]="busyId() === i.incidentId" (click)="resolve(i)"
              >Resolve</app-button
            >
          </div>
        </app-dialog>
      }
    </div>
  `,
  styles: `
    app-card.urgent {
      border-color: #f4c8c6;
      box-shadow: inset 3px 0 0 var(--critical);
    }
    .incident {
      display: flex;
      align-items: flex-start;
      gap: var(--s-4);
      flex-wrap: wrap;
    }
    .glyph {
      width: 40px;
      height: 40px;
      border-radius: var(--r-sm);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      background: var(--surface-sunken);
      color: var(--ink-secondary);
      flex: none;
    }
    .glyph.lv-HIGH,
    .glyph.lv-IMMINENT {
      background: var(--critical-tint);
      color: var(--critical-ink);
    }
    .glyph.lv-ELEVATED {
      background: var(--caution-tint);
      color: var(--caution);
    }
    .actions {
      display: flex;
      gap: var(--s-2);
      flex-wrap: wrap;
    }
  `,
})
export class SafetyQueue {
  private readonly api = inject(Api);
  private readonly toasts = inject(Toasts);

  protected readonly ago = ago;
  protected readonly dateTime = dateTime;
  protected readonly humanise = humanise;
  protected readonly shortRef = shortRef;
  protected readonly filters = FILTERS;
  protected readonly resolutions = RESOLUTIONS;

  protected readonly filter = signal(0);
  protected readonly incidents = signal<Incident[]>([]);
  protected readonly total = signal(0);
  protected readonly loading = signal(true);
  protected readonly busyId = signal<string | null>(null);
  protected readonly resolving = signal<Incident | null>(null);
  protected resolution = 'THERAPIST_CONTACTED_PATIENT';

  constructor() {
    this.load();
  }

  protected setFilter(index: number): void {
    this.filter.set(index);
    this.load();
  }

  protected load(): void {
    this.loading.set(true);
    this.api
      .get<{ content: Incident[]; totalElements: number }>('/admin/safety/incidents', {
        status: FILTERS[this.filter()].statuses,
        size: 100,
      })
      .subscribe({
        next: (page) => {
          this.incidents.set(page.content);
          this.total.set(page.totalElements);
          this.loading.set(false);
        },
        error: (e) => {
          this.loading.set(false);
          this.toasts.error(describe(e));
        },
      });
  }

  protected sourceWords(source: string): string {
    return SOURCE_WORDS[source] ?? humanise(source);
  }

  protected statusTone(status: string): 'critical' | 'caution' | 'accent' | 'positive' {
    return status === 'OPEN'
      ? 'critical'
      : status === 'ACKNOWLEDGED'
        ? 'caution'
        : status === 'IN_REVIEW'
          ? 'accent'
          : 'positive';
  }

  protected step(i: Incident, action: 'acknowledge' | 'review'): void {
    this.call(
      i,
      this.api.post<Incident>(`/admin/safety/incidents/${i.incidentId}/${action}`),
      action === 'acknowledge' ? 'Acknowledged.' : 'Review started.',
    );
  }

  protected resolve(i: Incident): void {
    this.call(
      i,
      this.api.post<Incident>(`/admin/safety/incidents/${i.incidentId}/resolve`, {
        resolutionCode: this.resolution,
      }),
      'Resolved.',
      () => this.resolving.set(null),
    );
  }

  private call(
    i: Incident,
    request: ReturnType<Api['post']>,
    message: string,
    after?: () => void,
  ): void {
    this.busyId.set(i.incidentId);
    request.subscribe({
      next: (updated) => {
        this.busyId.set(null);
        const incident = updated as Incident;
        const keep = FILTERS[this.filter()].statuses.includes(incident.status);
        this.incidents.update((list) =>
          keep
            ? list.map((x) => (x.incidentId === incident.incidentId ? incident : x))
            : list.filter((x) => x.incidentId !== incident.incidentId),
        );
        if (!keep) this.total.update((n) => n - 1);
        after?.();
        this.toasts.success(message);
      },
      error: (e) => {
        this.busyId.set(null);
        this.toasts.error(describe(e));
      },
    });
  }
}
