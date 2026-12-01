import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, describe } from '../../core/api';
import { dateTime, friendlyDay } from '../../core/format';
import { Toasts } from '../../core/toast';
import type { JournalEntry, MyCare } from '../../core/models';
import { Button } from '../../ui/button';
import { Confirm, Dialog } from '../../ui/dialog';
import { Field } from '../../ui/field';
import { Badge, Card, Empty } from '../../ui/surfaces';
import { Icon } from '../../ui/icon';

/**
 * The journal.
 *
 * <p>Private by default, and the interface says so where it matters rather than in a policy page
 * nobody reads: the composer states it, and sharing is per entry, from that entry, with the
 * therapist named. There is no "share my journal" switch, because there is no such thing in the
 * backend either — that is the point of the design.
 */
@Component({
  selector: 'app-journal',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, Button, Field, Card, Badge, Empty, Icon, Dialog, Confirm],
  template: `
    <div class="page">
      <div class="page-head">
        <div>
          <h1>Journal</h1>
          <p>Private to you. Nobody sees an entry unless you share that specific entry.</p>
        </div>
        <app-button variant="primary" icon="Plus" (click)="compose()">New entry</app-button>
      </div>

      @if (loading()) {
        <p class="muted">Loading…</p>
      } @else if (!entries().length) {
        <app-card>
          <app-empty
            icon="NotebookPen"
            title="Nothing here yet"
            hint="Writing things down is often the first useful thing. Nobody else can read this."
          >
            <app-button variant="primary" (click)="compose()">Write your first entry</app-button>
          </app-empty>
        </app-card>
      } @else {
        <div class="stack">
          @for (entry of entries(); track entry.entryId) {
            <app-card>
              <div class="row-between" style="align-items: flex-start">
                <div class="grow">
                  <div class="row" style="gap: var(--s-2)">
                    <p class="strong">{{ entry.title || 'Untitled' }}</p>
                    @if (sharedWith(entry.entryId)) {
                      <app-badge tone="accent">
                        <app-icon name="Eye" [size]="12" />
                        Shared
                      </app-badge>
                    }
                    @if (entry.mood) {
                      <app-badge tone="neutral">Mood {{ entry.mood }}/10</app-badge>
                    }
                  </div>
                  <p class="caption">{{ dateTime(entry.createdAt) }}</p>
                </div>
                <div class="row" style="gap: var(--s-1)">
                  <app-button
                    size="sm"
                    variant="quiet"
                    icon="Share2"
                    (click)="openShare(entry)"
                  ></app-button>
                  <app-button
                    size="sm"
                    variant="quiet"
                    icon="Pencil"
                    (click)="compose(entry)"
                  ></app-button>
                  <app-button
                    size="sm"
                    variant="quiet"
                    icon="Trash2"
                    (click)="toDelete.set(entry)"
                  ></app-button>
                </div>
              </div>
              <p class="body">{{ entry.body }}</p>
              @if (entry.tags?.length) {
                <div class="row wrap" style="margin-top: var(--s-3)">
                  @for (tag of entry.tags; track tag) {
                    <app-badge tone="neutral">{{ tag }}</app-badge>
                  }
                </div>
              }
            </app-card>
          }
        </div>
      }
    </div>

    @if (editing()) {
      <app-dialog
        [title]="draftId() ? 'Edit entry' : 'New entry'"
        subtitle="Only you can read this."
        (dismissed)="editing.set(false)"
      >
        <div class="stack">
          <app-field label="Title" optional>
            <input [(ngModel)]="draftTitle" name="title" placeholder="A word for today" />
          </app-field>
          <app-field label="What's on your mind?">
            <textarea
              [(ngModel)]="draftBody"
              name="body"
              rows="9"
              placeholder="However it comes out is fine."
            ></textarea>
          </app-field>
          <app-field label="Mood" optional hint="1 is the worst it gets, 10 the best.">
            <input type="range" min="1" max="10" [(ngModel)]="draftMood" name="mood" />
          </app-field>
          <p class="caption">Mood: {{ draftMood }}/10</p>
          <app-field label="Tags" optional hint="Comma separated.">
            <input [(ngModel)]="draftTags" name="tags" placeholder="sleep, work" />
          </app-field>
        </div>
        <div footer>
          <app-button variant="quiet" (click)="editing.set(false)">Cancel</app-button>
          <app-button variant="primary" [busy]="saving()" (click)="save()">Save entry</app-button>
        </div>
      </app-dialog>
    }

    @if (sharing(); as entry) {
      <app-dialog
        title="Share this entry"
        subtitle="Only this entry, and only with your therapist."
        (dismissed)="sharing.set(null)"
      >
        @if (therapistId()) {
          <p class="muted">
            Your therapist will be able to read this one entry. Nothing else in your journal becomes
            visible, and you can stop sharing it at any time.
          </p>
          <div class="row" style="margin-top: var(--s-5)">
            @if (sharedWith(entry.entryId)) {
              <app-button variant="danger-quiet" icon="EyeOff" (click)="unshare(entry)">
                Stop sharing
              </app-button>
            } @else {
              <app-button variant="primary" icon="Share2" (click)="share(entry)">
                Share with my therapist
              </app-button>
            }
          </div>
        } @else {
          <div class="notice">
            You do not have a therapist yet, so there is nobody to share with.
          </div>
        }
      </app-dialog>
    }

    @if (toDelete(); as entry) {
      <app-confirm
        title="Delete this entry?"
        message="The entry and anything derived from it — including AI insights and search data — are removed."
        consequence="This cannot be undone."
        confirmLabel="Delete"
        (confirmed)="remove(entry)"
        (cancelled)="toDelete.set(null)"
      />
    }
  `,
  styles: `
    .body {
      margin-top: var(--s-3);
      white-space: pre-wrap;
      line-height: 1.65;
      color: var(--ink-secondary);
    }
  `,
})
export class Journal {
  private readonly api = inject(Api);
  private readonly toasts = inject(Toasts);

  protected readonly dateTime = dateTime;
  protected readonly friendlyDay = friendlyDay;

  protected readonly entries = signal<JournalEntry[]>([]);
  protected readonly loading = signal(true);
  protected readonly editing = signal(false);
  protected readonly saving = signal(false);
  protected readonly sharing = signal<JournalEntry | null>(null);
  protected readonly toDelete = signal<JournalEntry | null>(null);
  protected readonly shared = signal<Set<string>>(new Set());
  protected readonly therapistId = signal<string | null>(null);

  protected readonly draftId = signal<string | null>(null);
  protected draftTitle = '';
  protected draftBody = '';
  protected draftMood = 5;
  protected draftTags = '';

  constructor() {
    this.load();
    this.api.get<MyCare>('/care/relationships/me').subscribe({
      next: (care) => {
        const id = care.active?.therapistId ?? null;
        this.therapistId.set(id);
        if (id) {
          this.loadShared();
        }
      },
      error: () => {},
    });
  }

  private load(): void {
    this.api.get<JournalEntry[]>('/journal/entries').subscribe({
      next: (list) => {
        this.entries.set(list);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }

  /**
   * Which entries the current therapist can see, read back from the source of truth. A share with
   * a therapist the patient has since left grants nothing, so only the current one counts.
   */
  private loadShared(): void {
    this.api.get<{ entryId: string; therapistId: string }[]>('/journal/shares').subscribe({
      next: (list) => {
        const current = this.therapistId();
        this.shared.set(
          new Set(list.filter((s) => !current || s.therapistId === current).map((s) => s.entryId)),
        );
      },
      error: () => {},
    });
  }

  protected sharedWith(entryId: string): boolean {
    return this.shared().has(entryId);
  }

  protected compose(entry?: JournalEntry): void {
    this.draftId.set(entry?.entryId ?? null);
    this.draftTitle = entry?.title ?? '';
    this.draftBody = entry?.body ?? '';
    this.draftMood = entry?.mood ?? 5;
    this.draftTags = (entry?.tags ?? []).join(', ');
    this.editing.set(true);
  }

  protected save(): void {
    if (!this.draftBody.trim()) {
      this.toasts.error('An entry needs something in it.');
      return;
    }
    this.saving.set(true);
    const body = {
      title: this.draftTitle.trim() || undefined,
      body: this.draftBody,
      mood: Number(this.draftMood),
      tags: this.draftTags
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean),
    };
    const id = this.draftId();
    const call = id
      ? this.api.put<JournalEntry>(`/journal/entries/${id}`, body)
      : this.api.post<JournalEntry>('/journal/entries', body);

    call.subscribe({
      next: () => {
        this.saving.set(false);
        this.editing.set(false);
        this.load();
        this.toasts.success('Saved.');
      },
      error: (e) => {
        this.saving.set(false);
        this.toasts.error(describe(e));
      },
    });
  }

  protected openShare(entry: JournalEntry): void {
    this.sharing.set(entry);
  }

  protected share(entry: JournalEntry): void {
    const therapistId = this.therapistId();
    if (!therapistId) {
      return;
    }
    this.api.post(`/journal/entries/${entry.entryId}/share`, { therapistId }).subscribe({
      next: () => {
        this.shared.update((set) => new Set(set).add(entry.entryId));
        this.sharing.set(null);
        this.toasts.success('Shared with your therapist.');
      },
      error: (e) => this.toasts.error(describe(e)),
    });
  }

  protected unshare(entry: JournalEntry): void {
    const therapistId = this.therapistId();
    if (!therapistId) {
      return;
    }
    this.api.delete(`/journal/entries/${entry.entryId}/share/${therapistId}`).subscribe({
      next: () => {
        this.shared.update((set) => {
          const next = new Set(set);
          next.delete(entry.entryId);
          return next;
        });
        this.sharing.set(null);
        this.toasts.success('No longer shared.');
      },
      error: (e) => this.toasts.error(describe(e)),
    });
  }

  protected remove(entry: JournalEntry): void {
    this.api.delete(`/journal/entries/${entry.entryId}`).subscribe({
      next: () => {
        this.toDelete.set(null);
        this.load();
        this.toasts.success('Entry deleted.');
      },
      error: (e) => {
        this.toDelete.set(null);
        this.toasts.error(describe(e));
      },
    });
  }
}
