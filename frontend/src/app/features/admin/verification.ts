import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, describe } from '../../core/api';
import { date, dateTime, humanise, shortRef } from '../../core/format';
import type { Page } from '../../core/models';
import { Toasts } from '../../core/toast';
import { Button } from '../../ui/button';
import { Field } from '../../ui/field';
import { Badge, Card, Empty, Skeleton } from '../../ui/surfaces';
import { Icon } from '../../ui/icon';

interface Document {
  id: string;
  kind: string;
  mimeType: string;
  sizeBytes: number;
  scanStatus: string;
  uploadedAt: string;
}

interface Case {
  id: string;
  therapistId: string;
  status: string;
  licenseExpiresAt?: string;
  reviewerId?: string;
  reasonCode?: string;
  notes?: string;
  documents: Document[];
  submittedAt: string;
  decidedAt?: string;
}

const STATUSES = ['PENDING', 'IN_REVIEW', 'VERIFIED', 'REJECTED', 'EXPIRED', 'SUSPENDED'];

const REJECT_REASONS = [
  { value: 'LICENCE_UNVERIFIABLE', label: 'Licence could not be verified' },
  { value: 'LICENCE_EXPIRED', label: 'Licence expired' },
  { value: 'DOCUMENTS_MISSING', label: 'Documents missing' },
  { value: 'DETAILS_MISMATCH', label: 'Details do not match the register' },
  { value: 'OTHER', label: 'Other (explain in the notes)' },
];

const SUSPEND_REASONS = [
  { value: 'COMPLAINT_UNDER_INVESTIGATION', label: 'Complaint under investigation' },
  { value: 'LICENCE_REVOKED', label: 'Licence revoked or restricted' },
  { value: 'CONDUCT', label: 'Conduct on the platform' },
  { value: 'OTHER', label: 'Other' },
];

/**
 * Checking therapists' licences before patients can find them.
 *
 * <p>A case moves PENDING → IN_REVIEW → VERIFIED or REJECTED, and the buttons offered are the
 * transitions the backend allows from the current state — nothing that can only fail. The server
 * refuses to approve a licence with no expiry date or one that has already expired; the page
 * warns before that refusal rather than after it.
 */
@Component({
  selector: 'app-verification',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, Button, Field, Card, Badge, Empty, Skeleton, Icon],
  template: `
    <div class="page">
      <div class="page-head">
        <div>
          <h1>Verification</h1>
          <p>Licence checks. Patients only see therapists who have passed one.</p>
        </div>
      </div>

      <div class="toolbar">
        <div class="segmented">
          @for (s of statuses; track s) {
            <button [class.on]="status() === s" (click)="setStatus(s)">{{ humanise(s) }}</button>
          }
        </div>
      </div>

      <div class="layout">
        <app-card [pad]="false">
          @if (loading()) {
            <div style="padding: var(--s-5)"><app-skeleton [height]="160" /></div>
          } @else if (!page()?.content?.length) {
            <app-empty
              icon="BadgeCheck"
              [title]="'No ' + humanise(status()).toLowerCase() + ' cases'"
            />
          } @else {
            <div class="table-scroll">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>Therapist</th>
                    <th>Submitted</th>
                    <th>Licence until</th>
                    <th>Documents</th>
                  </tr>
                </thead>
                <tbody>
                  @for (c of page()!.content; track c.id) {
                    <tr
                      class="clickable"
                      [class.selected]="selected()?.id === c.id"
                      (click)="select(c)"
                    >
                      <td class="mono">{{ shortRef(c.therapistId) }}</td>
                      <td>{{ date(c.submittedAt) }}</td>
                      <td>
                        {{ c.licenseExpiresAt ? date(c.licenseExpiresAt) : '—' }}
                        @if (licenceProblem(c)) {
                          <app-icon
                            name="TriangleAlert"
                            [size]="13"
                            style="color: var(--caution)"
                          />
                        }
                      </td>
                      <td>{{ c.documents.length }}</td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
            <div class="pager">
              <span>{{ page()!.totalElements }} case(s)</span>
              <div class="row">
                <app-button
                  size="sm"
                  variant="quiet"
                  icon="ChevronLeft"
                  [disabled]="pageIndex() === 0"
                  (click)="go(-1)"
                />
                <span>{{ pageIndex() + 1 }} / {{ page()!.totalPages || 1 }}</span>
                <app-button
                  size="sm"
                  variant="quiet"
                  icon="ChevronRight"
                  [disabled]="pageIndex() + 1 >= page()!.totalPages"
                  (click)="go(1)"
                />
              </div>
            </div>
          }
        </app-card>

        <app-card>
          @if (selected(); as c) {
            <div class="stack">
              <div class="row-between">
                <div>
                  <p class="eyebrow">Therapist</p>
                  <p class="mono">{{ c.therapistId }}</p>
                </div>
                <app-badge [tone]="tone(c.status)">{{ humanise(c.status) }}</app-badge>
              </div>

              <dl class="facts">
                <dt>Submitted</dt>
                <dd>{{ dateTime(c.submittedAt) }}</dd>
                <dt>Licence valid until</dt>
                <dd>{{ c.licenseExpiresAt ? date(c.licenseExpiresAt) : 'Not given' }}</dd>
                @if (c.decidedAt) {
                  <dt>Decided</dt>
                  <dd>{{ dateTime(c.decidedAt) }}</dd>
                }
                @if (c.reasonCode) {
                  <dt>Reason</dt>
                  <dd>{{ humanise(c.reasonCode) }}</dd>
                }
              </dl>

              @if (licenceProblem(c); as problem) {
                <div class="notice notice-caution">
                  <app-icon name="TriangleAlert" [size]="16" />
                  <span
                    >{{ problem }} Approval will be refused until the therapist updates it.</span
                  >
                </div>
              }

              <div>
                <p class="eyebrow" style="margin-bottom: var(--s-2)">Documents</p>
                @for (d of c.documents; track d.id) {
                  <div class="doc">
                    <app-icon name="FileText" [size]="16" />
                    <div class="grow">
                      <p class="small">{{ humanise(d.kind) }}</p>
                      <p class="caption">
                        {{ d.mimeType }} · {{ size(d.sizeBytes) }} · {{ date(d.uploadedAt) }}
                      </p>
                    </div>
                    <app-badge
                      [tone]="
                        d.scanStatus === 'CLEAN'
                          ? 'positive'
                          : d.scanStatus === 'INFECTED'
                            ? 'critical'
                            : 'neutral'
                      "
                    >
                      {{ humanise(d.scanStatus) }}
                    </app-badge>
                  </div>
                } @empty {
                  <p class="small muted">No documents uploaded.</p>
                }
              </div>

              @if (c.notes) {
                <div>
                  <p class="eyebrow">Reviewer notes</p>
                  <p class="small body">{{ c.notes }}</p>
                </div>
              }

              <hr class="divider" style="margin: 0" />

              @switch (c.status) {
                @case ('PENDING') {
                  <app-button variant="primary" [busy]="busy()" (click)="act(c, 'start-review')"
                    >Take this case</app-button
                  >
                }
                @case ('IN_REVIEW') {
                  <app-field label="Notes" optional hint="Internal to administrators.">
                    <textarea [(ngModel)]="notes" name="notes" rows="3" maxlength="2000"></textarea>
                  </app-field>
                  <app-field label="If rejecting, why">
                    <select [(ngModel)]="reason" name="reason">
                      @for (r of rejectReasons; track r.value) {
                        <option [value]="r.value">{{ r.label }}</option>
                      }
                    </select>
                  </app-field>
                  <div class="row" style="justify-content: flex-end">
                    <app-button
                      variant="danger-quiet"
                      [disabled]="busy()"
                      (click)="act(c, 'reject')"
                      >Reject</app-button
                    >
                    <app-button
                      variant="primary"
                      [busy]="busy()"
                      [disabled]="!!licenceProblem(c)"
                      (click)="act(c, 'approve')"
                      >Approve</app-button
                    >
                  </div>
                }
                @case ('VERIFIED') {
                  <app-field label="Suspend because">
                    <select [(ngModel)]="suspendReason" name="suspendReason">
                      @for (r of suspendReasons; track r.value) {
                        <option [value]="r.value">{{ r.label }}</option>
                      }
                    </select>
                  </app-field>
                  <div class="row" style="justify-content: flex-end">
                    <app-button variant="danger" [busy]="busy()" (click)="act(c, 'suspend')"
                      >Suspend</app-button
                    >
                  </div>
                  <p class="caption">
                    A suspended therapist disappears from search. Their current patients are
                    notified by the care module.
                  </p>
                }
                @default {
                  <p class="small muted">
                    No action available. The therapist can correct their details, which reopens the
                    case.
                  </p>
                }
              }
            </div>
          } @else {
            <app-empty
              icon="MousePointerClick"
              title="Choose a case"
              hint="Details and actions appear here."
            />
          }
        </app-card>
      </div>
    </div>
  `,
  styles: `
    .layout {
      display: grid;
      grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr);
      gap: var(--s-4);
      align-items: start;
    }
    @media (max-width: 960px) {
      .layout {
        grid-template-columns: minmax(0, 1fr);
      }
    }
    .facts {
      display: grid;
      grid-template-columns: auto 1fr;
      gap: var(--s-1) var(--s-4);
      margin: 0;
      font-size: var(--t-small);
    }
    .facts dt {
      color: var(--ink-tertiary);
    }
    .facts dd {
      margin: 0;
    }
    .doc {
      display: flex;
      align-items: center;
      gap: var(--s-3);
      padding: var(--s-2) 0;
      color: var(--ink-secondary);
    }
    .body {
      white-space: pre-wrap;
    }
  `,
})
export class Verification {
  private readonly api = inject(Api);
  private readonly toasts = inject(Toasts);

  protected readonly date = date;
  protected readonly dateTime = dateTime;
  protected readonly humanise = humanise;
  protected readonly shortRef = shortRef;
  protected readonly statuses = STATUSES;
  protected readonly rejectReasons = REJECT_REASONS;
  protected readonly suspendReasons = SUSPEND_REASONS;

  protected readonly status = signal('PENDING');
  protected readonly pageIndex = signal(0);
  protected readonly page = signal<Page<Case> | null>(null);
  protected readonly loading = signal(true);
  protected readonly selected = signal<Case | null>(null);
  protected readonly busy = signal(false);
  protected notes = '';
  protected reason = 'LICENCE_UNVERIFIABLE';
  protected suspendReason = 'COMPLAINT_UNDER_INVESTIGATION';

  constructor() {
    this.load();
  }

  protected setStatus(status: string): void {
    this.status.set(status);
    this.pageIndex.set(0);
    this.selected.set(null);
    this.load();
  }

  protected go(delta: number): void {
    this.pageIndex.update((p) => p + delta);
    this.load();
  }

  private load(): void {
    this.loading.set(true);
    this.api
      .get<Page<Case>>('/admin/therapists/verification', {
        status: this.status(),
        page: this.pageIndex(),
        size: 20,
      })
      .subscribe({
        next: (page) => {
          this.page.set(page);
          this.loading.set(false);
        },
        error: (e) => {
          this.loading.set(false);
          this.toasts.error(describe(e));
        },
      });
  }

  protected select(c: Case): void {
    this.selected.set(c);
    this.notes = '';
  }

  protected tone(status: string): 'positive' | 'caution' | 'critical' | 'accent' | 'neutral' {
    switch (status) {
      case 'VERIFIED':
        return 'positive';
      case 'IN_REVIEW':
        return 'accent';
      case 'PENDING':
        return 'caution';
      case 'REJECTED':
      case 'EXPIRED':
      case 'SUSPENDED':
        return 'critical';
      default:
        return 'neutral';
    }
  }

  protected licenceProblem(c: Case): string {
    if (!c.licenseExpiresAt) return 'No licence expiry date.';
    if (new Date(`${c.licenseExpiresAt}T23:59:59`).getTime() < Date.now())
      return 'The licence has expired.';
    return '';
  }

  protected size(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
    return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  }

  protected act(c: Case, action: 'start-review' | 'approve' | 'reject' | 'suspend'): void {
    const body =
      action === 'approve'
        ? { notes: this.notes.trim() || null }
        : action === 'reject'
          ? { reasonCode: this.reason, notes: this.notes.trim() || null }
          : action === 'suspend'
            ? { reasonCode: this.suspendReason }
            : undefined;
    this.busy.set(true);
    this.api.post<Case>(`/admin/therapists/verification/${c.id}/${action}`, body).subscribe({
      next: (updated) => {
        this.busy.set(false);
        this.selected.set(updated);
        this.page.update((p) =>
          p ? { ...p, content: p.content.map((x) => (x.id === updated.id ? updated : x)) } : p,
        );
        this.toasts.success(
          {
            'start-review': 'Case taken.',
            approve: 'Approved. The therapist is now listed.',
            reject: 'Rejected.',
            suspend: 'Suspended.',
          }[action],
        );
      },
      error: (e) => {
        this.busy.set(false);
        this.toasts.error(describe(e));
      },
    });
  }
}
