import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, describe } from '../../core/api';
import { Auth } from '../../core/auth';
import { ago, dateTime, humanise, shortRef } from '../../core/format';
import { Toasts } from '../../core/toast';
import { Button } from '../../ui/button';
import { Field } from '../../ui/field';
import { Badge, Card, Empty, Skeleton } from '../../ui/surfaces';
import { Icon } from '../../ui/icon';

interface Case {
  caseId: string;
  targetType: 'USER' | 'MESSAGE' | 'REVIEW' | 'CONTENT';
  targetId: string;
  reasonCode: string;
  subjectUserId?: string;
  assigneeId?: string;
  status: 'OPEN' | 'RESOLVED';
  action?: 'DISMISS' | 'WARN' | 'HIDE' | 'SUSPEND';
  hasContentSnapshot: boolean;
  incidentId?: string;
  createdAt: string;
  resolvedAt?: string;
}

interface TimelineEntry {
  actorId?: string;
  kind: string;
  at: string;
}

const ACTIONS: {
  value: Case['action'];
  label: string;
  hint: string;
  targets?: Case['targetType'][];
}[] = [
  { value: 'DISMISS', label: 'Dismiss', hint: 'Nothing wrong found.' },
  {
    value: 'WARN',
    label: 'Warn',
    hint: 'The person is told their behaviour was reported and reviewed.',
  },
  {
    value: 'HIDE',
    label: 'Hide',
    hint: 'Take the review or content item down.',
    targets: ['REVIEW', 'CONTENT'],
  },
  {
    value: 'SUSPEND',
    label: 'Suspend account',
    hint: 'The person cannot sign in until reactivated.',
  },
];

/**
 * Reports from users, and what was done about them.
 *
 * <p>The queue shows no content. Reading what was reported is a separate, deliberate step that
 * asks for a reason, and that reason goes on the case timeline and into the audit log — it is
 * the only way an administrator ever reads what one person wrote to another. A message is never
 * taken down: HIDE applies to reviews and library items only, and the page only offers it there.
 */
@Component({
  selector: 'app-moderation',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, Button, Field, Card, Badge, Empty, Skeleton, Icon],
  template: `
    <div class="page">
      <div class="page-head">
        <div>
          <h1>Moderation</h1>
          <p>Reports from users, oldest first.</p>
        </div>
      </div>

      <div class="toolbar">
        <div class="segmented">
          <button [class.on]="status() === 'OPEN'" (click)="setStatus('OPEN')">Open</button>
          <button [class.on]="status() === 'RESOLVED'" (click)="setStatus('RESOLVED')">
            Resolved
          </button>
        </div>
        <span class="caption">{{ total() }} case(s)</span>
      </div>

      <div class="layout">
        <app-card [pad]="false">
          @if (loading()) {
            <div style="padding: var(--s-5)"><app-skeleton [height]="160" /></div>
          } @else if (!cases().length) {
            <app-empty
              icon="Flag"
              [title]="status() === 'OPEN' ? 'No open reports' : 'Nothing resolved yet'"
            />
          } @else {
            <div class="table-scroll">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>Reported</th>
                    <th>Reason</th>
                    <th>When</th>
                    <th>Owner</th>
                  </tr>
                </thead>
                <tbody>
                  @for (c of cases(); track c.caseId) {
                    <tr
                      class="clickable"
                      [class.selected]="selected()?.caseId === c.caseId"
                      (click)="select(c)"
                    >
                      <td>
                        <span class="row" style="gap: var(--s-2)">
                          <app-icon [name]="icons[c.targetType]" [size]="15" />
                          {{ humanise(c.targetType) }}
                        </span>
                      </td>
                      <td>{{ humanise(c.reasonCode) }}</td>
                      <td>{{ ago(c.createdAt) }}</td>
                      <td>
                        @if (c.status === 'RESOLVED') {
                          <app-badge>{{ humanise(c.action) }}</app-badge>
                        } @else if (c.assigneeId === me) {
                          <app-badge tone="accent">You</app-badge>
                        } @else if (c.assigneeId) {
                          <span class="mono">{{ shortRef(c.assigneeId) }}</span>
                        } @else {
                          <span class="dim">Unassigned</span>
                        }
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          }
        </app-card>

        <app-card>
          @if (selected(); as c) {
            <div class="stack">
              <div class="row-between">
                <div>
                  <p class="eyebrow">{{ humanise(c.targetType) }} reported</p>
                  <p class="strong">{{ humanise(c.reasonCode) }}</p>
                </div>
                <app-badge [tone]="c.status === 'OPEN' ? 'caution' : 'positive'">{{
                  humanise(c.status)
                }}</app-badge>
              </div>
              <dl class="facts">
                <dt>Target</dt>
                <dd class="mono">{{ c.targetId }}</dd>
                @if (c.subjectUserId) {
                  <dt>Person</dt>
                  <dd class="mono">{{ c.subjectUserId }}</dd>
                }
                <dt>Opened</dt>
                <dd>{{ dateTime(c.createdAt) }}</dd>
                @if (c.incidentId) {
                  <dt>Safety incident</dt>
                  <dd class="mono">{{ shortRef(c.incidentId) }}</dd>
                }
              </dl>

              @if (content(); as seen) {
                <div class="content">
                  <p class="eyebrow">Reported content</p>
                  <p class="small body">{{ seen.snapshot || 'No snapshot was captured.' }}</p>
                  @if (seen.reportDetails) {
                    <p class="eyebrow" style="margin-top: var(--s-3)">What the reporter said</p>
                    <p class="small body">{{ seen.reportDetails }}</p>
                  }
                </div>
              } @else if (c.hasContentSnapshot || c.status === 'OPEN') {
                <div class="gate">
                  <div class="row" style="gap: var(--s-2)">
                    <app-icon name="EyeOff" [size]="16" />
                    <p class="small strong">Content is hidden until you need it</p>
                  </div>
                  <app-field
                    label="Why you need to read it"
                    hint="At least 10 characters. Recorded on the case and in the audit log."
                  >
                    <input [(ngModel)]="viewReason" name="viewReason" maxlength="500" />
                  </app-field>
                  <div class="row" style="justify-content: flex-end">
                    <app-button
                      size="sm"
                      variant="secondary"
                      icon="Eye"
                      [busy]="busy() === 'content'"
                      [disabled]="viewReason.trim().length < 10"
                      (click)="readContent(c)"
                    >
                      Read content
                    </app-button>
                  </div>
                </div>
              }

              @if (c.status === 'OPEN') {
                @if (c.assigneeId !== me) {
                  <app-button variant="secondary" [busy]="busy() === 'assign'" (click)="assign(c)">
                    {{ c.assigneeId ? 'Take over this case' : 'Take this case' }}
                  </app-button>
                }
                <div>
                  <p class="eyebrow" style="margin-bottom: var(--s-2)">Decision</p>
                  <div class="actions">
                    @for (a of actionsFor(c); track a.value) {
                      <button
                        type="button"
                        class="action"
                        [class.on]="action === a.value"
                        (click)="action = a.value"
                      >
                        <span class="small strong">{{ a.label }}</span>
                        <span class="caption">{{ a.hint }}</span>
                      </button>
                    }
                  </div>
                </div>
                <app-field label="Note" optional hint="Internal.">
                  <textarea [(ngModel)]="note" name="note" rows="2" maxlength="2000"></textarea>
                </app-field>
                <div class="row" style="justify-content: flex-end">
                  <app-button
                    [variant]="action === 'SUSPEND' ? 'danger' : 'primary'"
                    [busy]="busy() === 'resolve'"
                    [disabled]="!action"
                    (click)="resolve(c)"
                  >
                    Resolve
                  </app-button>
                </div>
              }

              <div>
                <p class="eyebrow" style="margin-bottom: var(--s-2)">Timeline</p>
                <ol class="timeline">
                  @for (t of timeline(); track $index) {
                    <li>
                      <span class="small">{{ humanise(t.kind) }}</span>
                      <span class="caption">
                        {{
                          t.actorId === me ? 'you' : t.actorId ? shortRef(t.actorId) : 'system'
                        }}
                        · {{ dateTime(t.at) }}
                      </span>
                    </li>
                  } @empty {
                    <li class="caption">Nothing yet.</li>
                  }
                </ol>
              </div>
            </div>
          } @else {
            <app-empty icon="MousePointerClick" title="Choose a case" />
          }
        </app-card>
      </div>
    </div>
  `,
  styles: `
    .layout {
      display: grid;
      grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr);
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
      overflow-wrap: anywhere;
    }
    .gate {
      border: 1px dashed var(--line-strong);
      border-radius: var(--r-md);
      padding: var(--s-4);
      display: flex;
      flex-direction: column;
      gap: var(--s-3);
      color: var(--ink-secondary);
    }
    .content {
      background: var(--caution-tint);
      border-radius: var(--r-md);
      padding: var(--s-4);
    }
    .body {
      white-space: pre-wrap;
      margin-top: var(--s-1);
    }
    .actions {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: var(--s-2);
    }
    .action {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 2px;
      text-align: left;
      padding: var(--s-3);
      border: 1px solid var(--line-strong);
      border-radius: var(--r-md);
      background: var(--surface);
      cursor: pointer;
    }
    .action.on {
      border-color: var(--accent);
      background: var(--accent-wash);
      box-shadow: var(--ring);
    }
    .timeline li {
      display: flex;
      flex-direction: column;
      padding: var(--s-1) 0 var(--s-1) var(--s-3);
      border-left: 2px solid var(--line);
    }
  `,
})
export class Moderation {
  private readonly api = inject(Api);
  private readonly toasts = inject(Toasts);

  protected readonly me = inject(Auth).me()?.id;
  protected readonly ago = ago;
  protected readonly dateTime = dateTime;
  protected readonly humanise = humanise;
  protected readonly shortRef = shortRef;
  protected readonly icons: Record<string, string> = {
    USER: 'User',
    MESSAGE: 'MessageSquare',
    REVIEW: 'Star',
    CONTENT: 'BookOpen',
  };

  protected readonly status = signal<'OPEN' | 'RESOLVED'>('OPEN');
  protected readonly cases = signal<Case[]>([]);
  protected readonly total = signal(0);
  protected readonly loading = signal(true);
  protected readonly selected = signal<Case | null>(null);
  protected readonly timeline = signal<TimelineEntry[]>([]);
  protected readonly content = signal<{ snapshot?: string; reportDetails?: string } | null>(null);
  protected readonly busy = signal<'assign' | 'content' | 'resolve' | null>(null);
  protected viewReason = '';
  protected action: Case['action'] | null = null;
  protected note = '';

  constructor() {
    this.load();
  }

  protected setStatus(status: 'OPEN' | 'RESOLVED'): void {
    this.status.set(status);
    this.selected.set(null);
    this.load();
  }

  private load(): void {
    this.loading.set(true);
    this.api
      .get<{ content: Case[]; totalElements: number }>('/admin/moderation/cases', {
        status: this.status(),
        size: 100,
      })
      .subscribe({
        next: (page) => {
          this.cases.set(page.content);
          this.total.set(page.totalElements);
          this.loading.set(false);
        },
        error: (e) => {
          this.loading.set(false);
          this.toasts.error(describe(e));
        },
      });
  }

  protected actionsFor(c: Case) {
    return ACTIONS.filter((a) => !a.targets || a.targets.includes(c.targetType));
  }

  protected select(c: Case): void {
    this.selected.set(c);
    this.content.set(null);
    this.viewReason = '';
    this.action = null;
    this.note = '';
    this.loadTimeline(c);
  }

  private loadTimeline(c: Case): void {
    this.api.get<TimelineEntry[]>(`/admin/moderation/cases/${c.caseId}/timeline`).subscribe({
      next: (list) => this.timeline.set(list),
      error: () => this.timeline.set([]),
    });
  }

  protected assign(c: Case): void {
    this.busy.set('assign');
    this.api.post<Case>(`/admin/moderation/cases/${c.caseId}/assign`).subscribe({
      next: (updated) => {
        this.busy.set(null);
        this.replace(updated);
        this.loadTimeline(updated);
      },
      error: (e) => {
        this.busy.set(null);
        this.toasts.error(describe(e));
      },
    });
  }

  protected readContent(c: Case): void {
    this.busy.set('content');
    this.api
      .post<{ snapshot?: string; reportDetails?: string }>(
        `/admin/moderation/cases/${c.caseId}/content`,
        {
          reason: this.viewReason.trim(),
        },
      )
      .subscribe({
        next: (content) => {
          this.busy.set(null);
          this.content.set(content);
          this.loadTimeline(c);
        },
        error: (e) => {
          this.busy.set(null);
          this.toasts.error(describe(e));
        },
      });
  }

  protected resolve(c: Case): void {
    this.busy.set('resolve');
    this.api
      .post<Case>(`/admin/moderation/cases/${c.caseId}/resolve`, {
        action: this.action,
        note: this.note.trim() || null,
        incidentId: c.incidentId ?? null,
      })
      .subscribe({
        next: (updated) => {
          this.busy.set(null);
          this.cases.update((list) => list.filter((x) => x.caseId !== updated.caseId));
          this.total.update((n) => n - 1);
          this.selected.set(null);
          this.toasts.success(`Resolved: ${humanise(updated.action)}.`);
        },
        error: (e) => {
          this.busy.set(null);
          this.toasts.error(describe(e));
        },
      });
  }

  private replace(updated: Case): void {
    this.selected.set(updated);
    this.cases.update((list) => list.map((x) => (x.caseId === updated.caseId ? updated : x)));
  }
}
