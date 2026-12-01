import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, describe } from '../../core/api';
import { date, isoDayOffset } from '../../core/format';
import { Toasts } from '../../core/toast';
import { Button } from '../../ui/button';
import { ChartPoint, LineChart } from '../../ui/line-chart';
import { Card, CardHead, Empty, Skeleton } from '../../ui/surfaces';

export interface Metric {
  name: string;
  value: number | null;
  suppressed: boolean;
}

export interface DayMetrics {
  date: string;
  metrics: Metric[];
  averageSessionMinutes?: number | null;
}

interface RetentionCell {
  cohortWeek: string;
  weeksSince: number;
  cohortSize: number | null;
  activeUsers: number | null;
  suppressed: boolean;
}

export const METRIC_LABELS: Record<string, string> = {
  totalUsers: 'Accounts',
  totalPatients: 'Patients',
  totalTherapists: 'Therapists',
  newUsers: 'New accounts',
  activeUsers: 'Active people',
  activeCareRelationships: 'Active care relationships',
  appointmentsBooked: 'Sessions booked',
  appointmentsCompleted: 'Sessions held',
  appointmentsCancelled: 'Sessions cancelled',
  appointmentsNoShow: 'Missed sessions',
  messagesSent: 'Messages sent',
  conversationsActive: 'Active conversations',
  journalEntriesWritten: 'Journal entries',
  checkInsRecorded: 'Check-ins',
  safetyIncidentsOpened: 'Safety incidents opened',
  moderationCasesOpened: 'Moderation cases opened',
};

export function metricValue(day: DayMetrics, name: string): number | null {
  return day.metrics.find((m) => m.name === name)?.value ?? null;
}

const SHORT = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });

/**
 * Platform analytics, aggregate-only (N9).
 *
 * <p>Every number arrives already filtered by the server's k-threshold. A withheld count is a gap
 * in the chart and the word "withheld" in a cell — never a zero, which would be a different and
 * false statement. Retention cohorts below the threshold are withheld whole, size included.
 */
@Component({
  selector: 'app-analytics',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, Button, Card, CardHead, Empty, Skeleton, LineChart],
  template: `
    <div class="page">
      <div class="page-head">
        <div>
          <h1>Analytics</h1>
          <p>Aggregate counts only. Anything below the privacy threshold is withheld.</p>
        </div>
      </div>

      <div class="stack-lg">
        <app-card>
          <div class="toolbar">
            <h3>{{ labels[metric()] }}, daily</h3>
            <div class="row">
              <select
                class="input-sm"
                [ngModel]="metric()"
                (ngModelChange)="metric.set($event)"
                aria-label="Metric"
              >
                @for (name of names; track name) {
                  <option [value]="name">{{ labels[name] }}</option>
                }
              </select>
              <div class="segmented">
                @for (d of ranges; track d) {
                  <button [class.on]="days() === d" (click)="setRange(d)">{{ d }} days</button>
                }
              </div>
            </div>
          </div>
          @if (loading()) {
            <app-skeleton [height]="200" />
          } @else if (!series().length) {
            <app-empty
              icon="ChartLine"
              title="No snapshots in this range"
              hint="The nightly job fills this in. You can compute a day below."
            />
          } @else {
            <app-line-chart
              [points]="chart()"
              [label]="labels[metric()] + ' per day'"
              [decimals]="0"
              emptyWord="Withheld"
            />
            <div class="row wrap" style="margin-top: var(--s-3); gap: var(--s-6)">
              <div>
                <p class="stat">{{ latest() ?? 'Withheld' }}</p>
                <p class="caption">Latest day</p>
              </div>
              <div>
                <p class="stat">{{ withheld() }}</p>
                <p class="caption">Days withheld in range</p>
              </div>
              @if (avgSession() !== null) {
                <div>
                  <p class="stat">{{ avgSession() }} min</p>
                  <p class="caption">Average session, latest day</p>
                </div>
              }
            </div>
          }
        </app-card>

        <app-card [pad]="false">
          <div style="padding: var(--s-5) var(--s-5) 0">
            <app-card-head
              title="Weekly retention"
              icon="Grid3x3"
              subtitle="Share of each signup week still active N weeks later."
            />
          </div>
          @if (!cohorts().length) {
            <p class="muted small" style="padding: 0 var(--s-5) var(--s-5)">No cohorts yet.</p>
          } @else {
            <div class="table-scroll">
              <table class="data-table retention">
                <thead>
                  <tr>
                    <th>Signup week</th>
                    <th class="num">People</th>
                    @for (w of weeks(); track w) {
                      <th class="num">W{{ w }}</th>
                    }
                  </tr>
                </thead>
                <tbody>
                  @for (row of cohorts(); track row.week) {
                    <tr>
                      <td>{{ date(row.week) }}</td>
                      <td class="num">{{ row.size ?? 'Withheld' }}</td>
                      @for (w of weeks(); track w) {
                        @if (row.cells[w]; as cell) {
                          @if (cell.suppressed || cell.activeUsers === null || !cell.cohortSize) {
                            <td class="num dim">—</td>
                          } @else {
                            <td
                              class="num cell"
                              [style.background]="shade(cell.activeUsers / cell.cohortSize)"
                              [attr.title]="cell.activeUsers + ' of ' + cell.cohortSize"
                            >
                              {{ pct(cell.activeUsers / cell.cohortSize) }}
                            </td>
                          }
                        } @else {
                          <td></td>
                        }
                      }
                    </tr>
                  }
                </tbody>
              </table>
            </div>
            <p class="caption" style="padding: var(--s-3) var(--s-5) var(--s-5)">
              — means withheld: the cohort or count is below the threshold.
            </p>
          }
        </app-card>

        <app-card>
          <app-card-head
            title="Recompute a day"
            icon="RefreshCw"
            subtitle="For backfilling. The nightly job recomputes the last two days on its own."
          />
          <div class="row wrap">
            <input
              class="input-sm"
              type="date"
              [(ngModel)]="snapshotDate"
              name="snapshotDate"
              [max]="today"
            />
            <app-button
              variant="secondary"
              [busy]="computing()"
              [disabled]="!snapshotDate"
              (click)="snapshot()"
              >Recompute</app-button
            >
          </div>
        </app-card>
      </div>
    </div>
  `,
  styles: `
    .retention .cell {
      color: var(--ink);
    }
  `,
})
export class Analytics {
  private readonly api = inject(Api);
  private readonly toasts = inject(Toasts);

  protected readonly date = date;
  protected readonly labels = METRIC_LABELS;
  protected readonly names = Object.keys(METRIC_LABELS);
  protected readonly ranges = [30, 90];
  protected readonly today = isoDayOffset(0);

  protected readonly metric = signal('activeUsers');
  protected readonly days = signal(30);
  protected readonly series = signal<DayMetrics[]>([]);
  protected readonly loading = signal(true);
  protected readonly retention = signal<RetentionCell[]>([]);
  protected readonly computing = signal(false);
  protected snapshotDate = isoDayOffset(-1);

  /** One point per calendar day, so a missing snapshot is a gap and not a jump. */
  protected readonly chart = computed<ChartPoint[]>(() => {
    const byDay = new Map(this.series().map((d) => [d.date, d]));
    const points: ChartPoint[] = [];
    for (let offset = -this.days() + 1; offset <= 0; offset++) {
      const key = isoDayOffset(offset);
      const day = byDay.get(key);
      const m = day?.metrics.find((x) => x.name === this.metric());
      points.push({
        label: SHORT.format(new Date(`${key}T12:00:00`)),
        value: m?.value ?? null,
        note: !day ? 'No snapshot' : m?.suppressed ? 'Below the privacy threshold' : undefined,
      });
    }
    return points;
  });

  protected readonly latest = computed(() => {
    const last = this.series()[this.series().length - 1];
    return last ? metricValue(last, this.metric()) : null;
  });

  protected readonly withheld = computed(
    () =>
      this.series().filter((d) => d.metrics.find((m) => m.name === this.metric())?.suppressed)
        .length,
  );

  protected readonly avgSession = computed(() => {
    const last = this.series()[this.series().length - 1];
    const v = last?.averageSessionMinutes;
    return v === null || v === undefined ? null : Math.round(v);
  });

  protected readonly weeks = computed(() => {
    const max = Math.max(0, ...this.retention().map((c) => c.weeksSince));
    return Array.from({ length: Math.min(max, 12) + 1 }, (_, i) => i);
  });

  protected readonly cohorts = computed(() => {
    const rows = new Map<
      string,
      { week: string; size: number | null; cells: Record<number, RetentionCell> }
    >();
    for (const cell of this.retention()) {
      const row = rows.get(cell.cohortWeek) ?? { week: cell.cohortWeek, size: null, cells: {} };
      row.cells[cell.weeksSince] = cell;
      if (!cell.suppressed && cell.cohortSize !== null) row.size = cell.cohortSize;
      rows.set(cell.cohortWeek, row);
    }
    return [...rows.values()].sort((a, b) => b.week.localeCompare(a.week)).slice(0, 16);
  });

  constructor() {
    this.load();
    this.api.get<RetentionCell[]>('/admin/analytics/retention').subscribe({
      next: (cells) => this.retention.set(cells),
      error: () => {},
    });
  }

  protected setRange(days: number): void {
    this.days.set(days);
    this.load();
  }

  private load(): void {
    this.loading.set(true);
    this.api
      .get<DayMetrics[]>('/admin/analytics/timeseries', {
        from: isoDayOffset(-this.days() + 1),
        to: isoDayOffset(0),
      })
      .subscribe({
        next: (list) => {
          this.series.set(list);
          this.loading.set(false);
        },
        error: () => this.loading.set(false),
      });
  }

  /** One hue, light to dark, for a rate between 0 and 1. */
  protected shade(rate: number): string {
    const alpha = 0.06 + Math.max(0, Math.min(1, rate)) * 0.5;
    return `rgba(123, 110, 240, ${alpha.toFixed(2)})`;
  }

  protected pct(rate: number): string {
    return `${Math.round(rate * 100)}%`;
  }

  protected snapshot(): void {
    this.computing.set(true);
    this.api
      .post<DayMetrics>('/admin/analytics/snapshot', undefined, { date: this.snapshotDate })
      .subscribe({
        next: () => {
          this.computing.set(false);
          this.toasts.success(`Recomputed ${date(this.snapshotDate)}.`);
          this.load();
        },
        error: (e) => {
          this.computing.set(false);
          this.toasts.error(describe(e));
        },
      });
  }
}
