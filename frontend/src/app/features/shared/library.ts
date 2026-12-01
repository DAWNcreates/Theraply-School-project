import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, describe } from '../../core/api';
import { duration, humanise } from '../../core/format';
import { Toasts } from '../../core/toast';
import type { ContentItem } from '../../core/models';
import { Button } from '../../ui/button';
import { Dialog } from '../../ui/dialog';
import { Badge, Card, Empty } from '../../ui/surfaces';
import { Icon } from '../../ui/icon';

interface Suggestion {
  itemId: string;
  title: string;
  summary?: string;
  type: string;
  language: string;
  topics?: string[];
  requiresPlan?: boolean;
  similarity: number;
}

interface Progress {
  itemId: string;
  percent: number;
  completedAt?: string;
}

/**
 * The self-care library.
 *
 * <p>Premium items are listed rather than hidden, with the lock stated plainly — a library that
 * silently omits what someone cannot have leaves them wondering what they are missing, which is
 * worse than an honest label.
 *
 * <p>Two kinds of suggestion appear here and they are labelled differently: rule-based ones from
 * the reader's profile, and semantic ones computed from their own writing. Conflating them would
 * hide that the second kind reads their journal.
 */
@Component({
  selector: 'app-library',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, Button, Card, Badge, Empty, Icon, Dialog],
  template: `
    <div class="page">
      <div class="page-head">
        <div>
          <h1>Library</h1>
          <p>Articles and exercises you can work through on your own.</p>
        </div>
      </div>

      <div class="controls">
        <div class="search">
          <app-icon name="Search" [size]="16" />
          <input
            [(ngModel)]="query"
            name="q"
            placeholder="Search the library"
            (keyup.enter)="load()"
          />
        </div>
        <select [(ngModel)]="type" name="type" (change)="load()">
          <option value="">All kinds</option>
          @for (option of types; track option) {
            <option [value]="option">{{ humanise(option) }}</option>
          }
        </select>
      </div>

      @if (suggestions().length) {
        <section style="margin-bottom: var(--s-8)">
          <div class="row" style="margin-bottom: var(--s-3)">
            <p class="eyebrow">Because of what you have been writing</p>
            <app-icon name="Sparkles" [size]="14" />
          </div>
          <div class="grid grid-3">
            @for (item of suggestions(); track item.itemId) {
              <app-card interactive (click)="openSuggestion(item)">
                <p class="strong small">{{ item.title }}</p>
                <p class="caption truncate">{{ item.summary }}</p>
                <div class="row" style="margin-top: var(--s-3); gap: var(--s-2)">
                  <app-badge tone="accent">{{ humanise(item.type) }}</app-badge>
                  @if (item.requiresPlan) {
                    <app-badge tone="neutral">Plan</app-badge>
                  }
                </div>
              </app-card>
            }
          </div>
          <p class="caption" style="margin-top: var(--s-3)">
            These come from comparing your own entries with the library. Turn off the personal
            index in Reflect to stop it.
          </p>
        </section>
      }

      @if (loading()) {
        <p class="muted">Loading…</p>
      } @else if (!items().length) {
        <app-card>
          <app-empty icon="BookOpen" title="Nothing matches" hint="Try a different search or kind." />
        </app-card>
      } @else {
        <div class="grid grid-2">
          @for (item of items(); track item.itemId) {
            <app-card interactive (click)="open(item)">
              <div class="row-between" style="align-items: flex-start">
                <div class="grow">
                  <p class="strong">{{ item.title }}</p>
                  <p class="small muted">{{ item.summary }}</p>
                </div>
                @if (item.unlocked === false) {
                  <app-icon name="Lock" [size]="16" label="Requires a plan" />
                }
              </div>
              <div class="row wrap" style="margin-top: var(--s-4)">
                <app-badge tone="neutral">{{ humanise(item.type) }}</app-badge>
                @if (item.durationMinutes) {
                  <app-badge tone="neutral">{{ duration(item.durationMinutes) }}</app-badge>
                }
                @for (topic of item.topics ?? []; track topic) {
                  <app-badge tone="neutral">{{ humanise(topic) }}</app-badge>
                }
              </div>
              @if (progressFor(item.itemId); as percent) {
                <div class="progress">
                  <span class="bar"><span class="fill" [style.width.%]="percent"></span></span>
                  <span class="caption">{{ percent }}%</span>
                </div>
              }
            </app-card>
          }
        </div>
      }
    </div>

    @if (reading(); as item) {
      <app-dialog [title]="item.title" [subtitle]="item.summary ?? ''" (dismissed)="close()">
        @if (item.unlocked === false) {
          <div class="notice notice-caution">
            <app-icon name="Lock" [size]="18" />
            <div>
              <p class="strong">This one needs a plan.</p>
              <p>
                The summary above is the whole of what is available on your current plan. Nothing
                is hidden behind a teaser — the body simply is not sent.
              </p>
            </div>
          </div>
        } @else {
          @if (item.url) {
            <a [href]="item.url" target="_blank" rel="noopener" class="row" style="gap: var(--s-2)">
              <app-icon name="ExternalLink" [size]="15" />
              Open the original
            </a>
          }
          <p class="body">{{ item.body }}</p>
        }

        <div footer>
          @if (item.unlocked !== false) {
            <app-button variant="quiet" (click)="mark(item, 50)">Halfway</app-button>
            <app-button variant="primary" (click)="mark(item, 100)">Mark complete</app-button>
          } @else {
            <app-button variant="quiet" (click)="close()">Close</app-button>
          }
        </div>
      </app-dialog>
    }
  `,
  styles: `
    .controls {
      display: flex;
      gap: var(--s-3);
      margin-bottom: var(--s-6);
      flex-wrap: wrap;
    }
    .search {
      display: flex;
      align-items: center;
      gap: var(--s-2);
      padding: 0 var(--s-4);
      height: 40px;
      background: var(--surface);
      border: 1px solid var(--line-strong);
      border-radius: var(--r-pill);
      color: var(--ink-tertiary);
      flex: 1;
      min-width: 240px;
    }
    .search input {
      border: 0;
      outline: none;
      background: none;
      flex: 1;
      font-size: var(--t-body);
    }
    select {
      height: 40px;
      padding: 0 var(--s-4);
      border: 1px solid var(--line-strong);
      border-radius: var(--r-pill);
      background: var(--surface);
      cursor: pointer;
    }
    .body {
      white-space: pre-wrap;
      line-height: 1.7;
      margin-top: var(--s-3);
    }
    .progress {
      display: flex;
      align-items: center;
      gap: var(--s-3);
      margin-top: var(--s-4);
    }
    .bar {
      flex: 1;
      height: 6px;
      border-radius: var(--r-pill);
      background: var(--surface-sunken);
      overflow: hidden;
    }
    .fill {
      display: block;
      height: 100%;
      background: var(--accent);
    }
  `,
})
export class Library {
  private readonly api = inject(Api);
  private readonly toasts = inject(Toasts);

  protected readonly humanise = humanise;
  protected readonly duration = duration;
  protected readonly types = ['ARTICLE', 'VIDEO', 'COURSE', 'WEBINAR', 'GUIDED_EXERCISE'];

  protected readonly items = signal<ContentItem[]>([]);
  protected readonly suggestions = signal<Suggestion[]>([]);
  protected readonly progress = signal<Record<string, number>>({});
  protected readonly loading = signal(true);
  protected readonly reading = signal<ContentItem | null>(null);

  protected query = '';
  protected type = '';

  constructor() {
    this.load();

    this.api.get<Progress[]>('/content/progress').subscribe({
      next: (list) =>
        this.progress.set(Object.fromEntries(list.map((p) => [p.itemId, p.percent]))),
      error: () => {},
    });

    // Semantic suggestions are a patient-only feature and quietly absent for anyone else.
    this.api.get<Suggestion[]>('/ai/content/recommendations', { limit: 3 }).subscribe({
      next: (list) => this.suggestions.set(list),
      error: () => {},
    });
  }

  protected load(): void {
    this.loading.set(true);
    this.api
      .get<ContentItem[]>('/content', {
        q: this.query.trim() || undefined,
        type: this.type || undefined,
        limit: 60,
      })
      .subscribe({
        next: (list) => {
          this.items.set(list);
          this.loading.set(false);
        },
        error: (e) => {
          this.loading.set(false);
          this.toasts.error(describe(e));
        },
      });
  }

  protected progressFor(itemId: string): number | null {
    return this.progress()[itemId] ?? null;
  }

  protected open(item: ContentItem): void {
    // The list omits bodies; fetching one is what applies the entitlement check.
    this.api.get<ContentItem>(`/content/${item.itemId}`).subscribe({
      next: (full) => this.reading.set(full),
      error: (e) => this.toasts.error(describe(e)),
    });
  }

  protected openSuggestion(suggestion: Suggestion): void {
    this.open({ itemId: suggestion.itemId } as ContentItem);
  }

  protected close(): void {
    this.reading.set(null);
  }

  protected mark(item: ContentItem, percent: number): void {
    this.api.post<Progress>(`/content/${item.itemId}/progress`, { percent }).subscribe({
      next: (result) => {
        this.progress.update((map) => ({ ...map, [item.itemId]: result.percent }));
        this.reading.set(null);
        this.toasts.success(percent === 100 ? 'Marked complete.' : 'Progress saved.');
      },
      error: (e) => this.toasts.error(describe(e)),
    });
  }
}
