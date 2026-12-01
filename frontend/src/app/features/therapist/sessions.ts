import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Api, ApiError, describe } from '../../core/api';
import { dateTime, friendlyDay, humanise, patientLabel, time } from '../../core/format';
import type { TherapySession } from '../../core/models';
import { Toasts } from '../../core/toast';
import { Button } from '../../ui/button';
import { Confirm, Dialog } from '../../ui/dialog';
import { Field } from '../../ui/field';
import { Badge, Card, CardHead, Empty, Skeleton } from '../../ui/surfaces';
import { Icon } from '../../ui/icon';

type Step = 'SUMMARY' | 'PRIVATE_NOTE' | 'GOALS' | 'WORKSHEET' | 'NEXT_APPOINTMENT';

interface WrapUp {
  sessionId: string;
  summaryWritten: boolean;
  privateNoteWritten: boolean;
  goalsReviewed: boolean;
  worksheetAssigned: boolean;
  nextAppointmentSet: boolean;
  remainingSteps: Step[];
  completedAt?: string;
}

interface Join {
  sessionId: string;
  status: string;
  mode: string;
  roomRef: string;
  token: string;
  expiresInSeconds: number;
}

const STEPS: { step: Step; label: string; hint: string; done: (w: WrapUp) => boolean }[] = [
  {
    step: 'SUMMARY',
    label: 'Summary for the patient',
    hint: 'What they will read about this session.',
    done: (w) => w.summaryWritten,
  },
  {
    step: 'PRIVATE_NOTE',
    label: 'Private note',
    hint: 'Yours alone. Never shown to the patient.',
    done: (w) => w.privateNoteWritten,
  },
  {
    step: 'GOALS',
    label: 'Goals reviewed',
    hint: 'Looked at their goals, commented if useful.',
    done: (w) => w.goalsReviewed,
  },
  {
    step: 'WORKSHEET',
    label: 'Worksheet assigned',
    hint: 'Something to work on before next time.',
    done: (w) => w.worksheetAssigned,
  },
  {
    step: 'NEXT_APPOINTMENT',
    label: 'Next session set',
    hint: 'The patient books; you can confirm it is in the diary.',
    done: (w) => w.nextAppointmentSet,
  },
];

/** Sessions that are, or may soon be, live. */
const OPEN = new Set(['SCHEDULED', 'WAITING', 'IN_PROGRESS']);

/**
 * Sessions: entering the room, ending it, and wrapping up.
 *
 * <p>Media does not pass through this product — the room belongs to the video provider, and this
 * page hands over a short-lived ticket for it. What happens here is the bookkeeping around the
 * session: who joined, how the connection was, and the wrap-up afterwards.
 *
 * <p>The wrap-up puts the two kinds of writing side by side on purpose, with the difference
 * stated on each: the summary is for the patient, the private note is not. Nothing is mandatory.
 */
@Component({
  selector: 'app-sessions',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    RouterLink,
    Button,
    Card,
    CardHead,
    Badge,
    Empty,
    Skeleton,
    Icon,
    Dialog,
    Confirm,
    Field,
  ],
  template: `
    <div class="page">
      <div class="page-head">
        <div>
          <h1>Sessions</h1>
          <p>Enter the room, then wrap up: a summary for them, a note for you.</p>
        </div>
      </div>

      @if (loading()) {
        <div class="stack">
          <app-skeleton [height]="90" />
          <app-skeleton [height]="90" />
        </div>
      } @else {
        @if (room(); as r) {
          <app-card raised class="room">
            <div class="row-between wrap">
              <div class="row">
                <span class="live"><span></span></span>
                <div>
                  <p class="strong">
                    {{ label(r.session.patientId) }} · {{ humanise(r.session.mode) }}
                  </p>
                  <p class="caption">
                    Room {{ r.join.roomRef }} · ticket valid
                    {{ minutes(r.join.expiresInSeconds) }} min
                  </p>
                </div>
              </div>
              <div class="row">
                <span class="caption">Connection</span>
                @for (q of qualities; track q) {
                  <app-button
                    size="sm"
                    [variant]="quality() === q ? 'tinted' : 'quiet'"
                    (click)="report(r.session, q)"
                  >
                    {{ humanise(q) }}
                  </app-button>
                }
              </div>
            </div>
            <div class="notice" style="margin-top: var(--s-4)">
              <app-icon name="Video" [size]="16" />
              <span>
                The call opens in the video provider with this ticket. Nothing said in the session
                is recorded or passes through Theraply.
              </span>
            </div>
            <div class="row" style="justify-content: flex-end; margin-top: var(--s-4)">
              <app-button variant="quiet" (click)="leave(r.session)">Leave for now</app-button>
              <app-button variant="danger" (click)="ending.set(r.session)">End session</app-button>
            </div>
          </app-card>
        }

        @if (outstanding().length) {
          <app-card accent style="margin-bottom: var(--s-5)">
            <app-card-head
              title="Wrap-ups waiting"
              icon="ListChecks"
              [subtitle]="outstanding().length + ' session(s) still open'"
            />
            <ul class="list plain">
              @for (w of outstanding(); track w.sessionId) {
                <li>
                  <div class="grow">
                    <p class="small strong">{{ sessionLabel(w.sessionId) }}</p>
                    <p class="caption">{{ w.remainingSteps.length }} step(s) left</p>
                  </div>
                  <app-button size="sm" variant="primary" (click)="openWrapUp(w.sessionId)"
                    >Wrap up</app-button
                  >
                </li>
              }
            </ul>
          </app-card>
        }

        <h3 class="section">Now and next</h3>
        @if (!current().length) {
          <app-card
            ><app-empty
              icon="CalendarClock"
              title="Nothing coming up"
              hint="Booked sessions appear here; the room opens 15 minutes before."
          /></app-card>
        } @else {
          <app-card [pad]="false">
            <ul class="list">
              @for (s of current(); track s.sessionId) {
                <li>
                  <div class="when">
                    <span class="strong small">{{ friendlyDay(s.scheduledStart) }}</span>
                    <span class="caption"
                      >{{ time(s.scheduledStart) }}–{{ time(s.scheduledEnd) }}</span
                    >
                  </div>
                  <div class="grow">
                    <a class="small strong" [routerLink]="['/therapist/patients', s.patientId]">{{
                      label(s.patientId)
                    }}</a>
                    <p class="caption">{{ humanise(s.mode) }}</p>
                  </div>
                  <app-badge
                    [tone]="
                      s.status === 'IN_PROGRESS'
                        ? 'positive'
                        : s.status === 'WAITING'
                          ? 'caution'
                          : 'neutral'
                    "
                  >
                    {{ s.status === 'WAITING' ? 'Someone is waiting' : humanise(s.status) }}
                  </app-badge>
                  @if (s.status === 'IN_PROGRESS' || s.status === 'WAITING') {
                    <app-button size="sm" variant="danger-quiet" (click)="ending.set(s)"
                      >End</app-button
                    >
                  }
                  <app-button
                    size="sm"
                    variant="primary"
                    icon="Video"
                    [busy]="busyId() === s.sessionId"
                    [disabled]="!joinable(s)"
                    (click)="join(s)"
                  >
                    Join
                  </app-button>
                </li>
              }
            </ul>
          </app-card>
        }

        <h3 class="section">Earlier</h3>
        @if (!earlier().length) {
          <app-card><app-empty icon="History" title="No earlier sessions" /></app-card>
        } @else {
          <app-card [pad]="false">
            <ul class="list">
              @for (s of earlier(); track s.sessionId) {
                <li>
                  <div class="when">
                    <span class="strong small">{{ dateTime(s.scheduledStart) }}</span>
                    <span class="caption">
                      {{ humanise(s.mode) }}
                      @if (s.durationSeconds) {
                        · {{ minutes(s.durationSeconds) }} min
                      }
                    </span>
                  </div>
                  <div class="grow">
                    <a class="small" [routerLink]="['/therapist/patients', s.patientId]">{{
                      label(s.patientId)
                    }}</a>
                  </div>
                  <app-badge [tone]="s.status === 'COMPLETED' ? 'positive' : 'caution'">{{
                    humanise(s.status)
                  }}</app-badge>
                  @if (s.status === 'COMPLETED') {
                    <app-button size="sm" variant="quiet" (click)="openWrapUp(s.sessionId)">
                      {{ isOutstanding(s.sessionId) ? 'Wrap up' : 'Summary' }}
                    </app-button>
                  }
                </li>
              }
            </ul>
          </app-card>
        }
      }

      @if (ending(); as s) {
        <app-confirm
          title="End this session?"
          [message]="
            'Ends the session with ' +
            label(s.patientId) +
            ' for both of you and opens the wrap-up.'
          "
          confirmLabel="End session"
          [busy]="busyId() === s.sessionId"
          (confirmed)="end(s)"
          (cancelled)="ending.set(null)"
        />
      }

      @if (wrapping(); as w) {
        <app-dialog
          title="Wrap up"
          [subtitle]="sessionLabel(w.sessionId)"
          (dismissed)="closeWrapUp()"
        >
          <div class="stack">
            <ul class="steps">
              @for (s of steps; track s.step) {
                <li [class.done]="s.done(w)">
                  <app-icon [name]="s.done(w) ? 'CircleCheck' : 'Circle'" [size]="18" />
                  <div class="grow">
                    <p class="small strong">{{ s.label }}</p>
                    <p class="caption">{{ s.hint }}</p>
                  </div>
                  @if (
                    !s.done(w) &&
                    (s.step === 'GOALS' || s.step === 'WORKSHEET' || s.step === 'NEXT_APPOINTMENT')
                  ) {
                    <app-button size="sm" variant="quiet" (click)="tick(w, s.step)"
                      >Mark done</app-button
                    >
                  }
                </li>
              }
            </ul>

            <app-field
              label="Summary for the patient"
              hint="The patient reads this. Saving it replaces the previous version."
            >
              <textarea [(ngModel)]="summary" name="summary" rows="5" maxlength="20000"></textarea>
            </app-field>
            <div class="row" style="justify-content: flex-end">
              <app-button
                size="sm"
                variant="tinted"
                [busy]="saving() === 'summary'"
                [disabled]="!summary.trim()"
                (click)="saveSummary(w)"
              >
                Save summary
              </app-button>
            </div>

            <div class="private">
              <app-field
                label="Private note"
                hint="Only you can ever read this. It is not shared, exported or searched."
              >
                <textarea [(ngModel)]="note" name="note" rows="4" maxlength="20000"></textarea>
              </app-field>
              <div class="row" style="justify-content: flex-end; margin-top: var(--s-2)">
                <app-button
                  size="sm"
                  icon="LockKeyhole"
                  [busy]="saving() === 'note'"
                  [disabled]="!note.trim()"
                  (click)="saveNote(w)"
                >
                  Save private note
                </app-button>
              </div>
            </div>
          </div>
          <div footer>
            <app-button variant="quiet" (click)="closeWrapUp()">Later</app-button>
            @if (!w.completedAt) {
              <app-button variant="primary" [busy]="saving() === 'finish'" (click)="finish(w)"
                >Finish wrap-up</app-button
              >
            }
          </div>
        </app-dialog>
      }
    </div>
  `,
  styles: `
    .section {
      margin: var(--s-6) 0 var(--s-3);
      font-size: var(--t-lead);
    }
    .list li {
      display: flex;
      align-items: center;
      gap: var(--s-3);
      padding: var(--s-3) var(--s-5);
      flex-wrap: wrap;
    }
    .list li + li {
      border-top: 1px solid var(--line);
    }
    .list.plain li {
      padding: var(--s-2) 0;
    }
    .list.plain li + li {
      border-top-color: var(--accent-line);
    }
    .when {
      display: flex;
      flex-direction: column;
      min-width: 150px;
    }
    .room {
      margin-bottom: var(--s-5);
    }
    .live {
      width: 36px;
      height: 36px;
      border-radius: 50%;
      background: var(--positive-tint);
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }
    .live span {
      width: 10px;
      height: 10px;
      border-radius: 50%;
      background: var(--positive);
      animation: pulse 1.6s ease-in-out infinite;
    }
    @keyframes pulse {
      50% {
        opacity: 0.35;
      }
    }
    .steps li {
      display: flex;
      align-items: center;
      gap: var(--s-3);
      padding: var(--s-2) 0;
      color: var(--ink-tertiary);
    }
    .steps li .grow {
      color: var(--ink);
    }
    .steps li.done {
      color: var(--positive);
    }
    .private {
      border: 1px dashed var(--line-strong);
      border-radius: var(--r-md);
      padding: var(--s-4);
      background: var(--bg-sunken);
    }
  `,
})
export class Sessions {
  private readonly api = inject(Api);
  private readonly toasts = inject(Toasts);

  protected readonly dateTime = dateTime;
  protected readonly time = time;
  protected readonly friendlyDay = friendlyDay;
  protected readonly humanise = humanise;
  protected readonly label = patientLabel;
  protected readonly steps = STEPS;
  protected readonly qualities = ['GOOD', 'FAIR', 'POOR'] as const;

  protected readonly sessions = signal<TherapySession[]>([]);
  protected readonly outstanding = signal<WrapUp[]>([]);
  protected readonly loading = signal(true);
  protected readonly busyId = signal<string | null>(null);
  protected readonly room = signal<{ session: TherapySession; join: Join } | null>(null);
  protected readonly quality = signal<string | null>(null);
  protected readonly ending = signal<TherapySession | null>(null);
  protected readonly wrapping = signal<WrapUp | null>(null);
  protected readonly saving = signal<'summary' | 'note' | 'finish' | null>(null);
  protected summary = '';
  protected note = '';

  protected readonly current = computed(() =>
    this.sessions()
      .filter(
        (s) => OPEN.has(s.status) && new Date(s.scheduledEnd).getTime() > Date.now() - 3_600_000,
      )
      .sort((a, b) => a.scheduledStart.localeCompare(b.scheduledStart)),
  );

  protected readonly earlier = computed(() => {
    const now = new Set(this.current().map((s) => s.sessionId));
    return this.sessions()
      .filter((s) => !now.has(s.sessionId))
      .sort((a, b) => b.scheduledStart.localeCompare(a.scheduledStart))
      .slice(0, 40);
  });

  constructor() {
    this.load();
  }

  private load(): void {
    this.api.get<TherapySession[]>('/sessions').subscribe({
      next: (list) => {
        this.sessions.set(list);
        this.loading.set(false);
      },
      error: (e) => {
        this.loading.set(false);
        this.toasts.error(describe(e));
      },
    });
    this.api.get<WrapUp[]>('/sessions/wrap-ups/outstanding').subscribe({
      next: (list) => this.outstanding.set(list),
      error: () => {},
    });
  }

  protected minutes(seconds: number): number {
    return Math.max(1, Math.round(seconds / 60));
  }

  /** The room opens 15 minutes before the start; the server has the final word. */
  protected joinable(s: TherapySession): boolean {
    return new Date(s.scheduledStart).getTime() - Date.now() <= 15 * 60_000;
  }

  protected sessionLabel(sessionId: string): string {
    const s = this.sessions().find((x) => x.sessionId === sessionId);
    return s ? `${patientLabel(s.patientId)} · ${dateTime(s.scheduledStart)}` : 'Session';
  }

  protected isOutstanding(sessionId: string): boolean {
    return this.outstanding().some((w) => w.sessionId === sessionId);
  }

  protected join(s: TherapySession): void {
    this.busyId.set(s.sessionId);
    this.api.post<Join>(`/sessions/${s.sessionId}/join`).subscribe({
      next: (join) => {
        this.busyId.set(null);
        this.quality.set(null);
        this.room.set({ session: { ...s, status: join.status }, join });
        this.replace({ ...s, status: join.status });
      },
      error: (e) => {
        this.busyId.set(null);
        this.toasts.error(
          e instanceof ApiError && e.code === 'outside-join-window'
            ? 'The room is not open yet. It opens shortly before the start.'
            : describe(e),
        );
      },
    });
  }

  protected report(s: TherapySession, quality: string): void {
    this.quality.set(quality);
    this.api.post(`/sessions/${s.sessionId}/quality`, { quality }).subscribe({ error: () => {} });
  }

  protected leave(s: TherapySession): void {
    this.api.post<TherapySession>(`/sessions/${s.sessionId}/leave`).subscribe({
      next: (updated) => {
        this.room.set(null);
        this.replace(updated);
      },
      error: (e) => this.toasts.error(describe(e)),
    });
  }

  protected end(s: TherapySession): void {
    this.busyId.set(s.sessionId);
    this.api.post<TherapySession>(`/sessions/${s.sessionId}/end`).subscribe({
      next: (updated) => {
        this.busyId.set(null);
        this.ending.set(null);
        this.room.set(null);
        this.replace(updated);
        this.toasts.success('Session ended.');
        this.openWrapUp(s.sessionId);
        this.api.get<WrapUp[]>('/sessions/wrap-ups/outstanding').subscribe({
          next: (list) => this.outstanding.set(list),
          error: () => {},
        });
      },
      error: (e) => {
        this.busyId.set(null);
        this.toasts.error(describe(e));
      },
    });
  }

  protected openWrapUp(sessionId: string): void {
    this.summary = '';
    this.note = '';
    this.api.get<WrapUp>(`/sessions/${sessionId}/wrap-up`).subscribe({
      next: (w) => this.wrapping.set(w),
      error: (e) => this.toasts.error(describe(e)),
    });
    this.api.get<{ content: string }>(`/sessions/${sessionId}/summary`).subscribe({
      next: (s) => (this.summary = s.content),
      error: () => {},
    });
  }

  protected closeWrapUp(): void {
    this.wrapping.set(null);
  }

  protected tick(w: WrapUp, step: Step): void {
    this.api.post<WrapUp>(`/sessions/${w.sessionId}/wrap-up/steps`, { step }).subscribe({
      next: (updated) => this.updateWrapUp(updated),
      error: (e) => this.toasts.error(describe(e)),
    });
  }

  protected saveSummary(w: WrapUp): void {
    this.saving.set('summary');
    this.api.put(`/sessions/${w.sessionId}/summary`, { content: this.summary.trim() }).subscribe({
      next: () => {
        this.saving.set(null);
        this.toasts.success('Summary saved. The patient can read it now.');
        this.updateWrapUp({
          ...w,
          summaryWritten: true,
          remainingSteps: w.remainingSteps.filter((s) => s !== 'SUMMARY'),
        });
      },
      error: (e) => {
        this.saving.set(null);
        this.toasts.error(describe(e));
      },
    });
  }

  protected saveNote(w: WrapUp): void {
    const session = this.sessions().find((s) => s.sessionId === w.sessionId);
    if (!session) return;
    this.saving.set('note');
    this.api
      .post(`/clinical/patients/${session.patientId}/notes`, {
        content: this.note.trim(),
        sessionId: w.sessionId,
      })
      .subscribe({
        next: () => {
          this.saving.set(null);
          this.note = '';
          this.toasts.success('Private note saved.');
          // The checklist learns about the note from an event, a moment after the save commits.
          this.updateWrapUp({
            ...w,
            privateNoteWritten: true,
            remainingSteps: w.remainingSteps.filter((s) => s !== 'PRIVATE_NOTE'),
          });
        },
        error: (e) => {
          this.saving.set(null);
          this.toasts.error(describe(e));
        },
      });
  }

  protected finish(w: WrapUp): void {
    this.saving.set('finish');
    this.api.post<WrapUp>(`/sessions/${w.sessionId}/wrap-up/finish`).subscribe({
      next: () => {
        this.saving.set(null);
        this.wrapping.set(null);
        this.outstanding.update((list) => list.filter((x) => x.sessionId !== w.sessionId));
        this.toasts.success('Wrapped up.');
      },
      error: (e) => {
        this.saving.set(null);
        this.toasts.error(describe(e));
      },
    });
  }

  private updateWrapUp(w: WrapUp): void {
    this.wrapping.set(w);
    this.outstanding.update((list) => list.map((x) => (x.sessionId === w.sessionId ? w : x)));
  }

  private replace(updated: TherapySession): void {
    this.sessions.update((list) =>
      list.map((s) => (s.sessionId === updated.sessionId ? updated : s)),
    );
  }
}
