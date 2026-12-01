import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, ApiError, describe } from '../../core/api';
import { date, humanise } from '../../core/format';
import type { ContentItem } from '../../core/models';
import { LANGUAGES } from '../../core/vocab';
import { Toasts } from '../../core/toast';
import { Button } from '../../ui/button';
import { Confirm, Dialog } from '../../ui/dialog';
import { Field } from '../../ui/field';
import { Badge, Card, CardHead, Empty, Skeleton } from '../../ui/surfaces';

const TYPES = ['ARTICLE', 'VIDEO', 'COURSE', 'WEBINAR', 'GUIDED_EXERCISE'];
const DRAFTS_KEY = 'theraply.admin.drafts';

interface Draft {
  itemId: string;
  title: string;
  type: string;
  language: string;
  createdAt: string;
}

/**
 * The self-help library.
 *
 * <p>Items start as drafts and are invisible to everyone until published. The API has no way to
 * list drafts, so the drafts made here are remembered in this browser until they are published —
 * the page says so rather than letting a draft silently vanish on another machine.
 */
@Component({
  selector: 'app-admin-content',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, Button, Field, Card, CardHead, Badge, Empty, Skeleton, Dialog, Confirm],
  template: `
    <div class="page">
      <div class="page-head">
        <div>
          <h1>Library</h1>
          <p>Articles, videos and exercises patients can read. Bilingual: English and French.</p>
        </div>
        <app-button variant="primary" icon="Plus" (click)="openEditor()">New item</app-button>
      </div>

      @if (drafts().length) {
        <app-card accent style="margin-bottom: var(--s-5)">
          <app-card-head
            title="Drafts"
            icon="FilePen"
            subtitle="Not visible to anyone. Remembered in this browser until published."
          />
          <ul class="list plain">
            @for (d of drafts(); track d.itemId) {
              <li>
                <div class="grow">
                  <p class="small strong">{{ d.title }}</p>
                  <p class="caption">
                    {{ humanise(d.type) }} · {{ d.language.toUpperCase() }} · created
                    {{ date(d.createdAt) }}
                  </p>
                </div>
                <app-button size="sm" variant="quiet" (click)="forget(d)">Forget</app-button>
                <app-button
                  size="sm"
                  variant="primary"
                  [busy]="busyId() === d.itemId"
                  (click)="publish(d)"
                  >Publish</app-button
                >
              </li>
            }
          </ul>
        </app-card>
      }

      <form class="toolbar" (submit)="$event.preventDefault(); load()">
        <div class="row wrap">
          <input
            class="input-sm"
            type="search"
            [(ngModel)]="q"
            name="q"
            placeholder="Search titles and text"
            aria-label="Search"
            style="width: 240px"
          />
          <select
            class="input-sm"
            [(ngModel)]="type"
            name="type"
            aria-label="Type"
            (ngModelChange)="load()"
          >
            <option value="">Any type</option>
            @for (t of types; track t) {
              <option [value]="t">{{ humanise(t) }}</option>
            }
          </select>
          <select
            class="input-sm"
            [(ngModel)]="language"
            name="language"
            aria-label="Language"
            (ngModelChange)="load()"
          >
            <option value="">Any language</option>
            @for (l of languages; track l.value) {
              <option [value]="l.value">{{ l.label }}</option>
            }
          </select>
          <app-button type="submit" size="sm" icon="Search">Search</app-button>
        </div>
        <span class="caption">{{ items().length }} published</span>
      </form>

      <app-card [pad]="false">
        @if (loading()) {
          <div style="padding: var(--s-5)"><app-skeleton [height]="200" /></div>
        } @else if (!items().length) {
          <app-empty icon="Library" title="Nothing published matches" />
        } @else {
          <div class="table-scroll">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Title</th>
                  <th>Type</th>
                  <th>Language</th>
                  <th>Topics</th>
                  <th>Access</th>
                  <th>Published</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                @for (item of items(); track item.itemId) {
                  <tr>
                    <td>
                      <p class="strong">{{ item.title }}</p>
                      @if (item.summary) {
                        <p class="caption summary">{{ item.summary }}</p>
                      }
                    </td>
                    <td>{{ humanise(item.type) }}</td>
                    <td>{{ item.language.toUpperCase() }}</td>
                    <td class="topics">{{ (item.topics ?? []).join(', ') || '—' }}</td>
                    <td>
                      @if (item.requiresFeature) {
                        <app-badge tone="accent">{{ humanise(item.requiresFeature) }}</app-badge>
                      } @else {
                        <app-badge>Free</app-badge>
                      }
                    </td>
                    <td>{{ date(item.publishedAt) }}</td>
                    <td class="num">
                      <app-button size="sm" variant="danger-quiet" (click)="archiving.set(item)"
                        >Archive</app-button
                      >
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }
      </app-card>

      @if (editing()) {
        <app-dialog
          title="New library item"
          subtitle="Saved as a draft. Publish it when it is ready."
          (dismissed)="editing.set(false)"
        >
          <div class="stack">
            <div class="grid grid-2" style="gap: var(--s-3)">
              <app-field label="Type">
                <select [(ngModel)]="draft.type" name="dtype">
                  @for (t of types; track t) {
                    <option [value]="t">{{ humanise(t) }}</option>
                  }
                </select>
              </app-field>
              <app-field label="Language">
                <select [(ngModel)]="draft.language" name="dlang">
                  @for (l of languages; track l.value) {
                    <option [value]="l.value">{{ l.label }}</option>
                  }
                </select>
              </app-field>
            </div>
            <app-field label="Title" [error]="errors()['title'] ?? ''">
              <input [(ngModel)]="draft.title" name="dtitle" maxlength="300" />
            </app-field>
            <app-field
              label="Summary"
              optional
              hint="Shown in lists, and to people without access to the full item."
            >
              <textarea
                [(ngModel)]="draft.summary"
                name="dsummary"
                rows="2"
                maxlength="1000"
              ></textarea>
            </app-field>
            <app-field
              label="Body"
              optional
              hint="Plain text. For videos and webinars, a link instead."
            >
              <textarea [(ngModel)]="draft.body" name="dbody" rows="6"></textarea>
            </app-field>
            <app-field label="Link" optional [error]="errors()['url'] ?? ''">
              <input
                type="url"
                [(ngModel)]="draft.url"
                name="durl"
                maxlength="2000"
                placeholder="https://"
              />
            </app-field>
            <div class="grid grid-2" style="gap: var(--s-3)">
              <app-field label="Topics" optional hint="Comma separated, e.g. anxiety, sleep">
                <input [(ngModel)]="draft.topics" name="dtopics" />
              </app-field>
              <app-field label="Minutes" optional>
                <input type="number" min="1" [(ngModel)]="draft.durationMinutes" name="dmins" />
              </app-field>
            </div>
            <app-field
              label="Requires a paid feature"
              optional
              hint="A feature code from the billing plans. Empty means free for everyone."
            >
              <input [(ngModel)]="draft.requiresFeature" name="dfeature" maxlength="40" />
            </app-field>
          </div>
          <div footer>
            <app-button variant="quiet" (click)="editing.set(false)">Cancel</app-button>
            <app-button
              variant="primary"
              [busy]="saving()"
              [disabled]="!draft.title.trim()"
              (click)="create()"
              >Save draft</app-button
            >
          </div>
        </app-dialog>
      }

      @if (archiving(); as item) {
        <app-confirm
          title="Archive this item?"
          [message]="
            '“' +
            item.title +
            '” will disappear from the library. Patients who saved their progress keep it.'
          "
          confirmLabel="Archive"
          [busy]="busyId() === item.itemId"
          (confirmed)="archive(item)"
          (cancelled)="archiving.set(null)"
        />
      }
    </div>
  `,
  styles: `
    .list li {
      display: flex;
      align-items: center;
      gap: var(--s-3);
      padding: var(--s-2) 0;
    }
    .list li + li {
      border-top: 1px solid var(--accent-line);
    }
    .summary {
      max-width: 380px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .topics {
      max-width: 180px;
      color: var(--ink-secondary);
    }
  `,
})
export class AdminContent {
  private readonly api = inject(Api);
  private readonly toasts = inject(Toasts);

  protected readonly date = date;
  protected readonly humanise = humanise;
  protected readonly types = TYPES;
  protected readonly languages = LANGUAGES;

  protected readonly items = signal<ContentItem[]>([]);
  protected readonly drafts = signal<Draft[]>(readDrafts());
  protected readonly loading = signal(true);
  protected readonly saving = signal(false);
  protected readonly editing = signal(false);
  protected readonly archiving = signal<ContentItem | null>(null);
  protected readonly busyId = signal<string | null>(null);
  protected readonly errors = signal<Record<string, string>>({});

  protected q = '';
  protected type = '';
  protected language = '';
  protected draft = blank();

  constructor() {
    this.load();
  }

  protected load(): void {
    this.loading.set(true);
    this.api
      .get<ContentItem[]>('/content', {
        q: this.q.trim(),
        type: this.type,
        language: this.language,
        limit: 200,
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

  protected openEditor(): void {
    this.draft = blank();
    this.errors.set({});
    this.editing.set(true);
  }

  protected create(): void {
    this.saving.set(true);
    this.errors.set({});
    const d = this.draft;
    this.api
      .post<ContentItem>('/content/admin/items', {
        type: d.type,
        title: d.title.trim(),
        summary: d.summary.trim() || null,
        body: d.body.trim() || null,
        url: d.url.trim() || null,
        language: d.language,
        topics: d.topics
          .split(',')
          .map((t) => t.trim().toLowerCase())
          .filter(Boolean),
        durationMinutes: d.durationMinutes ? Number(d.durationMinutes) : null,
        requiresFeature: d.requiresFeature.trim() || null,
      })
      .subscribe({
        next: (item) => {
          this.saving.set(false);
          this.editing.set(false);
          this.remember([
            {
              itemId: item.itemId,
              title: item.title,
              type: item.type,
              language: item.language,
              createdAt: new Date().toISOString(),
            },
            ...this.drafts(),
          ]);
          this.toasts.success('Draft saved.');
        },
        error: (e) => {
          this.saving.set(false);
          if (e instanceof ApiError) this.errors.set(e.fieldErrors);
          this.toasts.error(describe(e));
        },
      });
  }

  protected publish(d: Draft): void {
    this.busyId.set(d.itemId);
    this.api.post<ContentItem>(`/content/admin/items/${d.itemId}/publish`).subscribe({
      next: (item) => {
        this.busyId.set(null);
        this.forget(d);
        this.items.update((list) => [item, ...list.filter((x) => x.itemId !== item.itemId)]);
        this.toasts.success('Published.');
      },
      error: (e) => {
        this.busyId.set(null);
        this.toasts.error(describe(e));
      },
    });
  }

  protected forget(d: Draft): void {
    this.remember(this.drafts().filter((x) => x.itemId !== d.itemId));
  }

  protected archive(item: ContentItem): void {
    this.busyId.set(item.itemId);
    this.api.post<ContentItem>(`/content/admin/items/${item.itemId}/archive`).subscribe({
      next: () => {
        this.busyId.set(null);
        this.archiving.set(null);
        this.items.update((list) => list.filter((x) => x.itemId !== item.itemId));
        this.toasts.success('Archived.');
      },
      error: (e) => {
        this.busyId.set(null);
        this.toasts.error(describe(e));
      },
    });
  }

  private remember(drafts: Draft[]): void {
    this.drafts.set(drafts);
    try {
      localStorage.setItem(DRAFTS_KEY, JSON.stringify(drafts));
    } catch {
      // Storage unavailable: the drafts still show for this visit.
    }
  }
}

function blank() {
  return {
    type: 'ARTICLE',
    language: 'en',
    title: '',
    summary: '',
    body: '',
    url: '',
    topics: '',
    durationMinutes: null as number | null,
    requiresFeature: '',
  };
}

function readDrafts(): Draft[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(DRAFTS_KEY) ?? '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}
