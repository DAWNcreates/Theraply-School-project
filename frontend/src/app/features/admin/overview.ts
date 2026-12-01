import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api } from '../../core/api';
import { date } from '../../core/format';
import { Card, CardHead, Skeleton } from '../../ui/surfaces';
import { Icon } from '../../ui/icon';
import { DayMetrics, METRIC_LABELS, metricValue } from './analytics';

interface Queue {
  label: string;
  hint: string;
  icon: string;
  link: string;
  count: number | null;
  urgent?: boolean;
}

/**
 * The console's front page: what is waiting on a person, then how the platform is doing.
 *
 * <p>Queues first, because they are work; numbers second, because they are context. Every number
 * here is an aggregate that has already passed the privacy threshold on the server — a withheld
 * value is shown as withheld, never as zero.
 */
@Component({
  selector: 'app-admin-overview',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, Card, CardHead, Skeleton, Icon],
  template: `
    <div class="page">
      <div class="page-head">
        <div>
          <h1>Overview</h1>
          <p>What is waiting on the team, and how the platform is doing.</p>
        </div>
      </div>

      <div class="queues">
        @for (q of queues(); track q.link) {
          <a class="queue" [routerLink]="q.link" [class.urgent]="q.urgent && (q.count ?? 0) > 0">
            <span class="glyph"><app-icon [name]="q.icon" [size]="18" /></span>
            <span class="stat">{{ q.count ?? '–' }}</span>
            <span class="strong small">{{ q.label }}</span>
            <span class="caption">{{ q.hint }}</span>
          </a>
        }
      </div>

      <app-card style="margin-top: var(--s-6)">
        <app-card-head
          title="Platform today"
          icon="Activity"
          [subtitle]="day() ? 'Snapshot of ' + date(day()!.date) : 'No snapshot yet'"
        >
          <a class="small" routerLink="/admin/analytics">Analytics</a>
        </app-card-head>
        @if (loading()) {
          <app-skeleton [height]="120" />
        } @else if (!day()) {
          <p class="muted small">
            The nightly job has not produced a snapshot yet. Run one from Analytics.
          </p>
        } @else {
          <div class="metrics">
            @for (name of headline; track name) {
              <div>
                <p class="figure">{{ metricValue(day()!, name) ?? 'Withheld' }}</p>
                <p class="caption">{{ labels[name] }}</p>
              </div>
            }
          </div>
          <p class="caption" style="margin-top: var(--s-4)">
            Counts below the privacy threshold are withheld rather than shown, so a small number
            cannot point to a person.
          </p>
        }
      </app-card>
    </div>
  `,
  styles: `
    .queues {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
      gap: var(--s-4);
    }
    .queue {
      display: flex;
      flex-direction: column;
      gap: 2px;
      padding: var(--s-5);
      background: var(--surface);
      border: 1px solid var(--line);
      border-radius: var(--r-lg);
      color: inherit;
      transition:
        border-color var(--fast) var(--ease),
        box-shadow var(--fast) var(--ease);
    }
    .queue:hover {
      text-decoration: none;
      border-color: var(--line-strong);
      box-shadow: var(--shadow-sm);
    }
    .queue.urgent {
      border-color: #f4c8c6;
      background: var(--critical-tint);
    }
    .queue.urgent .glyph {
      background: #fff;
      color: var(--critical-ink);
    }
    .glyph {
      width: 34px;
      height: 34px;
      border-radius: var(--r-sm);
      background: var(--accent-tint);
      color: var(--accent-ink);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      margin-bottom: var(--s-3);
    }
    .metrics {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
      gap: var(--s-5);
    }
    .figure {
      font-size: var(--t-title);
      font-weight: 600;
      font-variant-numeric: tabular-nums;
    }
  `,
})
export class AdminOverview {
  private readonly api = inject(Api);

  protected readonly date = date;
  protected readonly labels = METRIC_LABELS;
  protected readonly metricValue = metricValue;
  protected readonly headline = [
    'activeUsers',
    'newUsers',
    'totalPatients',
    'totalTherapists',
    'activeCareRelationships',
    'appointmentsBooked',
    'appointmentsCompleted',
    'messagesSent',
  ];

  protected readonly day = signal<DayMetrics | null>(null);
  protected readonly loading = signal(true);
  protected readonly queues = signal<Queue[]>([
    {
      label: 'Safety incidents',
      hint: 'Open, not yet acknowledged',
      icon: 'ShieldAlert',
      link: '/admin/safety',
      count: null,
      urgent: true,
    },
    {
      label: 'Therapists to verify',
      hint: 'Pending licence checks',
      icon: 'BadgeCheck',
      link: '/admin/verification',
      count: null,
    },
    {
      label: 'Moderation cases',
      hint: 'Reports waiting for a decision',
      icon: 'Flag',
      link: '/admin/moderation',
      count: null,
    },
  ]);

  constructor() {
    this.api.get<DayMetrics>('/admin/analytics/overview').subscribe({
      next: (d) => {
        this.day.set(d);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
    this.count(0, '/admin/safety/incidents', { status: 'OPEN', size: 1 });
    this.count(1, '/admin/therapists/verification', { status: 'PENDING', size: 1 });
    this.count(2, '/admin/moderation/cases', { status: 'OPEN', size: 1 });
  }

  private count(index: number, path: string, query: Record<string, string | number>): void {
    this.api.get<{ totalElements: number }>(path, query).subscribe({
      next: (page) =>
        this.queues.update((list) =>
          list.map((q, i) => (i === index ? { ...q, count: page.totalElements } : q)),
        ),
      error: () => {},
    });
  }
}
