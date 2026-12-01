import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { Api, describe } from '../../core/api';
import { dateTime, patientLabel } from '../../core/format';
import { Toasts } from '../../core/toast';
import { Button } from '../../ui/button';
import { Dialog } from '../../ui/dialog';
import { Field } from '../../ui/field';
import { Card, Empty, Skeleton } from '../../ui/surfaces';
import { Icon } from '../../ui/icon';
import type { PatientSummary } from './workspace';

interface Note {
  noteId: string;
  patientId: string;
  sessionId?: string;
  content: string;
  revision: number;
  createdAt: string;
  updatedAt?: string;
}

interface Revision {
  revision: number;
  content: string;
  createdAt: string;
}

/**
 * Private notes.
 *
 * <p>The most restricted text in the product: readable by its author and nobody else — not the
 * patient, not another therapist, not an administrator. The page looks different from everything
 * patient-facing on purpose (a lock, a sunken surface) so the distinction is felt, not just read.
 *
 * <p>Nothing is overwritten. Revising a note keeps the previous text as a revision, and the history
 * is one click away.
 */
@Component({
  selector: 'app-notes',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, Button, Field, Card, Empty, Skeleton, Icon, Dialog],
  template: `
    <div class="page">
      <div class="page-head">
        <div>
          <h1>Private notes</h1>
          <p>Only you can read these. They are never shown to patients, searched, or exported.</p>
        </div>
      </div>

      <div class="layout">
        <aside>
          <p class="eyebrow">Patients</p>
          @if (!caseload().length) {
            <p class="small muted">No patients in your care.</p>
          }
          <ul class="people">
            @for (id of caseload(); track id) {
              <li>
                <button type="button" [class.on]="selected() === id" (click)="select(id)">
                  <app-icon name="LockKeyhole" [size]="14" />
                  {{ label(id) }}
                </button>
              </li>
            }
          </ul>
        </aside>

        <section>
          @if (!selected()) {
            <app-card>
              <app-empty
                icon="NotebookPen"
                title="Choose a patient"
                hint="Your notes about them appear here."
              />
            </app-card>
          } @else {
            <app-card class="vault">
              <app-field [label]="'New note about ' + label(selected())">
                <textarea [(ngModel)]="draft" name="draft" rows="5" maxlength="20000"></textarea>
              </app-field>
              <div class="row-between" style="margin-top: var(--s-3)">
                <span class="caption">{{ draft.length }} / 20,000</span>
                <app-button
                  variant="primary"
                  icon="LockKeyhole"
                  [busy]="saving()"
                  [disabled]="!draft.trim()"
                  (click)="write()"
                >
                  Save note
                </app-button>
              </div>
            </app-card>

            @if (loading()) {
              <div class="stack" style="margin-top: var(--s-4)">
                <app-skeleton [height]="100" />
              </div>
            } @else if (!notes().length) {
              <p class="muted small" style="margin-top: var(--s-5)">
                No notes about this patient yet.
              </p>
            } @else {
              <div class="stack" style="margin-top: var(--s-4)">
                @for (note of notes(); track note.noteId) {
                  <app-card>
                    <div class="row-between">
                      <p class="caption">
                        {{ dateTime(note.createdAt) }}
                        @if (note.sessionId) {
                          · after a session
                        }
                        @if (note.revision > 1) {
                          · revised {{ dateTime(note.updatedAt) }}
                        }
                      </p>
                      <div class="row">
                        @if (note.revision > 1) {
                          <app-button
                            size="sm"
                            variant="quiet"
                            icon="History"
                            (click)="showHistory(note)"
                          >
                            {{ note.revision - 1 }} earlier
                          </app-button>
                        }
                        @if (editing() !== note.noteId) {
                          <app-button size="sm" variant="quiet" icon="Pencil" (click)="edit(note)"
                            >Revise</app-button
                          >
                        }
                      </div>
                    </div>
                    @if (editing() === note.noteId) {
                      <app-field
                        label="Revised text"
                        hint="The current text is kept as a revision."
                      >
                        <textarea
                          [(ngModel)]="revision"
                          name="revision"
                          rows="6"
                          maxlength="20000"
                        ></textarea>
                      </app-field>
                      <div class="row" style="justify-content: flex-end; margin-top: var(--s-3)">
                        <app-button size="sm" variant="quiet" (click)="editing.set(null)"
                          >Cancel</app-button
                        >
                        <app-button
                          size="sm"
                          variant="primary"
                          [busy]="saving()"
                          [disabled]="!revision.trim()"
                          (click)="revise(note)"
                        >
                          Save revision
                        </app-button>
                      </div>
                    } @else {
                      <p class="body">{{ note.content }}</p>
                    }
                  </app-card>
                }
              </div>
            }
          }
        </section>
      </div>

      @if (history(); as h) {
        <app-dialog title="Earlier versions" (dismissed)="history.set(null)">
          <div class="stack">
            @for (r of h; track r.revision) {
              <div class="old">
                <p class="caption">Version {{ r.revision }} · {{ dateTime(r.createdAt) }}</p>
                <p class="body">{{ r.content }}</p>
              </div>
            }
          </div>
        </app-dialog>
      }
    </div>
  `,
  styles: `
    .layout {
      display: grid;
      grid-template-columns: 220px 1fr;
      gap: var(--s-6);
      align-items: start;
    }
    @media (max-width: 760px) {
      .layout {
        grid-template-columns: 1fr;
      }
    }
    .people {
      margin-top: var(--s-2);
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .people button {
      width: 100%;
      display: flex;
      align-items: center;
      gap: var(--s-2);
      padding: var(--s-2) var(--s-3);
      border: 0;
      border-radius: var(--r-sm);
      background: none;
      text-align: left;
      font-size: var(--t-small);
      color: var(--ink-secondary);
      cursor: pointer;
    }
    .people button:hover {
      background: var(--surface-sunken);
    }
    .people button.on {
      background: var(--accent-tint);
      color: var(--accent-ink);
      font-weight: 600;
    }
    .vault {
      background: var(--bg-sunken);
      border-style: dashed;
    }
    .body {
      white-space: pre-wrap;
      margin-top: var(--s-2);
    }
    .old {
      border-left: 2px solid var(--line-strong);
      padding-left: var(--s-3);
    }
  `,
})
export class Notes {
  private readonly api = inject(Api);
  private readonly toasts = inject(Toasts);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  protected readonly dateTime = dateTime;
  protected readonly label = patientLabel;

  private readonly patients = signal<string[]>([]);
  protected readonly selected = signal<string>('');
  protected readonly notes = signal<Note[]>([]);
  protected readonly loading = signal(false);
  protected readonly saving = signal(false);
  protected readonly editing = signal<string | null>(null);
  protected readonly history = signal<Revision[] | null>(null);
  protected draft = '';
  protected revision = '';

  /** The caseload, plus a patient named in the address if they are not on it any more. */
  protected readonly caseload = computed(() => {
    const list = this.patients();
    const chosen = this.selected();
    return chosen && !list.includes(chosen) ? [chosen, ...list] : list;
  });

  constructor() {
    this.api.get<PatientSummary[]>('/workspace/patients').subscribe({
      next: (list) => this.patients.set(list.map((p) => p.patientId)),
      error: () => {},
    });
    const wanted = this.route.snapshot.queryParamMap.get('patient');
    if (wanted) {
      this.select(wanted);
    }
  }

  protected select(patientId: string): void {
    this.selected.set(patientId);
    this.editing.set(null);
    this.draft = '';
    this.router.navigate([], { queryParams: { patient: patientId }, replaceUrl: true });
    this.loading.set(true);
    this.api.get<Note[]>(`/clinical/patients/${patientId}/notes`).subscribe({
      next: (list) => {
        this.notes.set([...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
        this.loading.set(false);
      },
      error: (e) => {
        this.notes.set([]);
        this.loading.set(false);
        this.toasts.error(describe(e));
      },
    });
  }

  protected write(): void {
    this.saving.set(true);
    this.api
      .post<Note>(`/clinical/patients/${this.selected()}/notes`, { content: this.draft.trim() })
      .subscribe({
        next: (note) => {
          this.saving.set(false);
          this.draft = '';
          this.notes.update((list) => [note, ...list]);
          this.toasts.success('Note saved.');
        },
        error: (e) => {
          this.saving.set(false);
          this.toasts.error(describe(e));
        },
      });
  }

  protected edit(note: Note): void {
    this.revision = note.content;
    this.editing.set(note.noteId);
  }

  protected revise(note: Note): void {
    this.saving.set(true);
    this.api
      .put<Note>(`/clinical/notes/${note.noteId}`, { content: this.revision.trim() })
      .subscribe({
        next: (updated) => {
          this.saving.set(false);
          this.editing.set(null);
          this.notes.update((list) => list.map((n) => (n.noteId === updated.noteId ? updated : n)));
          this.toasts.success('Revision saved.');
        },
        error: (e) => {
          this.saving.set(false);
          this.toasts.error(describe(e));
        },
      });
  }

  protected showHistory(note: Note): void {
    this.api.get<Revision[]>(`/clinical/notes/${note.noteId}/revisions`).subscribe({
      next: (list) =>
        this.history.set(
          [...list]
            .filter((r) => r.revision < note.revision)
            .sort((a, b) => b.revision - a.revision),
        ),
      error: (e) => this.toasts.error(describe(e)),
    });
  }
}
