import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api, describe } from '../../core/api';
import { date, humanise } from '../../core/format';
import { Toasts } from '../../core/toast';
import type { AiSettings, Dashboard, Insight } from '../../core/models';
import { Button } from '../../ui/button';
import { Toggle } from '../../ui/field';
import { Badge, Card, CardHead, Empty } from '../../ui/surfaces';

/**
 * Patterns across the journal.
 *
 * <p>The numbers here are counts, computed in SQL over labels from a controlled vocabulary — not a
 * model summarising someone's life back at them. The page says so, and describes "recurring" as
 * exactly what the backend means by it: seen in at least two different weeks. Presenting a count
 * as an insight is how a reflection tool starts sounding like a diagnosis.
 */
@Component({
  selector: 'app-insights',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, Button, Toggle, Card, CardHead, Badge, Empty],
  template: `
    <div class="page">
      <div class="page-head">
        <div>
          <h1>Patterns</h1>
          <p>What comes up across your entries, counted rather than interpreted.</p>
        </div>
      </div>

      @if (settings() && !settings()!.smartJournal) {
        <app-card accent>
          <app-empty
            icon="ChartLine"
            title="The smart journal is off"
            hint="When it is on, each entry you write is labelled with feelings and topics from a fixed vocabulary. Those labels are what this page counts."
          >
            <app-button variant="primary" [busy]="saving()" (click)="enable()">
              Turn it on
            </app-button>
          </app-empty>
          <p class="caption center" style="margin-top: var(--s-2)">
            It needs AI processing consent, which you can grant in Account.
          </p>
        </app-card>
      } @else if (loading()) {
        <p class="muted">Loading…</p>
      } @else if (!weeks().length) {
        <app-card>
          <app-empty
            icon="ChartLine"
            title="Nothing to show yet"
            hint="Write a few journal entries and they will be labelled automatically. Patterns need a couple of weeks before they mean anything."
          >
            <app-button variant="primary" routerLink="/app/journal">Write an entry</app-button>
          </app-empty>
        </app-card>
      } @else {
        <div class="layout">
          <div class="stack-lg">
            <app-card>
              <app-card-head
                title="Feelings by week"
                icon="Activity"
                subtitle="How often each one appeared, and how strongly."
              />
              <div class="weeks">
                @for (week of weeks(); track week.weekStart) {
                  <div class="week">
                    <div class="row-between">
                      <p class="small strong">Week of {{ date(week.weekStart) }}</p>
                      <span class="caption">{{ week.entriesAnalysed }} entries</span>
                    </div>
                    @if (week.emotions.length) {
                      <div class="bars">
                        @for (emotion of week.emotions; track emotion.emotion) {
                          <div class="bar-row">
                            <span class="name small">{{ humanise(emotion.emotion) }}</span>
                            <span class="meter">
                              <span
                                class="fill"
                                [style.width.%]="emotion.averageIntensity * 100"
                              ></span>
                            </span>
                            <span class="count caption">×{{ emotion.occurrences }}</span>
                          </div>
                        }
                      </div>
                    } @else {
                      <p class="caption">Nothing labelled this week.</p>
                    }
                    @if (week.themes.length) {
                      <div class="row wrap" style="margin-top: var(--s-3)">
                        @for (theme of week.themes; track theme.theme) {
                          <app-badge tone="neutral">
                            {{ humanise(theme.theme) }} ×{{ theme.occurrences }}
                          </app-badge>
                        }
                      </div>
                    }
                  </div>
                }
              </div>
            </app-card>
          </div>

          <div class="stack">
            <app-card>
              <p class="eyebrow">Recurring topics</p>
              @if (recurring().length) {
                <ul class="recurring">
                  @for (theme of recurring(); track theme.theme) {
                    <li>
                      <span class="strong small">{{ humanise(theme.theme) }}</span>
                      <span class="caption">
                        {{ theme.weeks }} different weeks · {{ theme.occurrences }} entries
                      </span>
                    </li>
                  }
                </ul>
              } @else {
                <p class="small muted" style="margin-top: var(--s-2)">
                  Nothing has come up in more than one week yet.
                </p>
              }
              <p class="caption" style="margin-top: var(--s-4)">
                "Recurring" means a topic appeared in at least two different weeks. It is a count,
                not a finding — what a repeated topic means is yours to decide, or to talk about.
              </p>
            </app-card>

            <app-card>
              <div class="row-between">
                <div class="grow">
                  <p class="strong small">Smart journal</p>
                  <p class="caption">Label new entries automatically.</p>
                </div>
                <app-toggle
                  [checked]="settings()?.smartJournal ?? false"
                  label="Smart journal"
                  [changed]="smartJournalChanged"
                />
              </div>
            </app-card>

            @if (failed().length) {
              <app-card>
                <p class="eyebrow">Not labelled</p>
                <p class="small muted" style="margin: var(--s-2) 0">
                  {{ failed().length }}
                  {{ failed().length === 1 ? 'entry' : 'entries' }} could not be labelled. Nothing
                  was invented for them, and the entries themselves are untouched.
                </p>
              </app-card>
            }
          </div>
        </div>

        <p class="caption center" style="margin-top: var(--s-8)">
          {{ disclaimer() }}
        </p>
      }
    </div>
  `,
  styles: `
    .layout {
      display: grid;
      grid-template-columns: 1fr 300px;
      gap: var(--s-5);
      align-items: start;
    }
    @media (max-width: 960px) {
      .layout {
        grid-template-columns: 1fr;
      }
    }
    .weeks {
      display: flex;
      flex-direction: column;
      gap: var(--s-5);
    }
    .week {
      padding-bottom: var(--s-5);
      border-bottom: 1px solid var(--line);
    }
    .week:last-child {
      border-bottom: 0;
      padding-bottom: 0;
    }
    .bars {
      display: flex;
      flex-direction: column;
      gap: var(--s-2);
      margin-top: var(--s-3);
    }
    .bar-row {
      display: grid;
      grid-template-columns: 110px 1fr 40px;
      align-items: center;
      gap: var(--s-3);
    }
    .meter {
      height: 8px;
      border-radius: var(--r-pill);
      background: var(--surface-sunken);
      overflow: hidden;
    }
    .fill {
      display: block;
      height: 100%;
      background: var(--accent);
      border-radius: var(--r-pill);
    }
    .count {
      text-align: right;
    }
    .recurring {
      display: flex;
      flex-direction: column;
      gap: var(--s-3);
      margin-top: var(--s-3);
    }
    .recurring li {
      display: flex;
      flex-direction: column;
    }
  `,
})
export class Insights {
  private readonly api = inject(Api);
  private readonly toasts = inject(Toasts);

  protected readonly date = date;
  protected readonly humanise = humanise;

  protected readonly loading = signal(true);
  protected readonly saving = signal(false);
  protected readonly dashboard = signal<Dashboard | null>(null);
  protected readonly insights = signal<Insight[]>([]);
  protected readonly settings = signal<AiSettings | null>(null);

  protected readonly weeks = computed(() => this.dashboard()?.weeks ?? []);
  protected readonly recurring = computed(() => this.dashboard()?.recurringThemes ?? []);
  protected readonly failed = computed(() => this.insights().filter((i) => i.status === 'FAILED'));
  protected readonly disclaimer = computed(
    () =>
      this.dashboard()?.disclaimer ||
      'For reflection and exploring patterns in your own writing. Not a diagnosis.',
  );

  protected readonly smartJournalChanged = (value: boolean) => this.update({ smartJournal: value });

  constructor() {
    this.api.get<AiSettings>('/ai/settings').subscribe({
      next: (settings) => this.settings.set(settings),
      error: () => {},
    });
    this.api.get<Dashboard>('/ai/journal/dashboard', { weeks: 8 }).subscribe({
      next: (dashboard) => {
        this.dashboard.set(dashboard);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
    this.api.get<Insight[]>('/ai/journal/insights').subscribe({
      next: (list) => this.insights.set(list),
      error: () => {},
    });
  }

  protected enable(): void {
    this.saving.set(true);
    this.update({ smartJournal: true });
  }

  private update(change: Partial<AiSettings>): void {
    this.api.put<AiSettings>('/ai/settings', change).subscribe({
      next: (settings) => {
        this.settings.set(settings);
        this.saving.set(false);
      },
      error: (e) => {
        this.saving.set(false);
        this.toasts.error(describe(e));
      },
    });
  }
}
