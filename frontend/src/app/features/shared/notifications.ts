import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Api } from '../../core/api';
import { ago, humanise } from '../../core/format';
import { Button } from '../../ui/button';
import { Card } from '../../ui/surfaces';
import { Empty } from '../../ui/surfaces';
import { Icon } from '../../ui/icon';

export interface NotificationItem {
  notificationId: string;
  type: string;
  payload: Record<string, unknown>;
  status: string;
  createdAt: string;
  readAt?: string;
}

/**
 * The unread count in the header, and the list behind it.
 *
 * <p>Polled rather than pushed. Notifications are not time-critical — anything that is, like a
 * session about to start, is on the page itself — and a poll every half minute costs less
 * complexity than a second socket.
 */
@Injectable({ providedIn: 'root' })
export class Notifications {
  private readonly api = inject(Api);
  readonly unread = signal(0);
  private started = false;

  start(): void {
    if (this.started) {
      return;
    }
    this.started = true;
    this.refresh();
    setInterval(() => this.refresh(), 30_000);
  }

  refresh(): void {
    this.api.get<{ unread: number }>('/notifications/unread-count').subscribe({
      next: (r) => this.unread.set(r.unread ?? 0),
      error: () => {},
    });
  }

  list(limit = 50) {
    return this.api.get<NotificationItem[]>('/notifications', { limit });
  }

  markRead(id: string) {
    return this.api.post(`/notifications/${id}/read`);
  }

  markAllRead() {
    return this.api.post<{ marked: number }>('/notifications/read-all');
  }
}

import { Injectable } from '@angular/core';

@Component({
  selector: 'app-notifications-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Card, Empty, Button, Icon],
  template: `
    <div class="page">
      <div class="page-head">
        <div>
          <h1>Notifications</h1>
          <p>Reminders, replies and anything the platform needs to tell you.</p>
        </div>
        @if (items().length) {
          <app-button icon="CheckCheck" (click)="readAll()">Mark all read</app-button>
        }
      </div>

      <app-card [pad]="false">
        @if (loading()) {
          <p class="muted" style="padding: var(--s-6)">Loading…</p>
        } @else if (!items().length) {
          <app-empty
            icon="BellOff"
            title="Nothing new"
            hint="Appointment reminders and messages from your therapist will appear here."
          />
        } @else {
          <ul class="list">
            @for (item of items(); track item.notificationId) {
              <li [class.unread]="!item.readAt" (click)="open(item)">
                <span class="glyph"><app-icon [name]="icon(item.type)" [size]="17" /></span>
                <div class="text">
                  <p class="strong small">{{ title(item) }}</p>
                  <p class="caption">{{ ago(item.createdAt) }}</p>
                </div>
                @if (!item.readAt) {
                  <span class="pip" aria-label="Unread"></span>
                }
              </li>
            }
          </ul>
        }
      </app-card>
    </div>
  `,
  styles: `
    .list li {
      display: flex;
      align-items: center;
      gap: var(--s-3);
      padding: var(--s-4) var(--s-5);
      border-bottom: 1px solid var(--line);
      cursor: pointer;
    }
    .list li:last-child {
      border-bottom: 0;
    }
    .list li:hover {
      background: var(--surface-hover);
    }
    .glyph {
      width: 34px;
      height: 34px;
      border-radius: var(--r-sm);
      background: var(--surface-sunken);
      color: var(--ink-secondary);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex: none;
    }
    .unread .glyph {
      background: var(--accent-tint);
      color: var(--accent-ink);
    }
    .text {
      flex: 1;
      min-width: 0;
    }
    .pip {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: var(--accent);
      flex: none;
    }
  `,
})
export class NotificationsPage {
  private readonly service = inject(Notifications);
  protected readonly items = signal<NotificationItem[]>([]);
  protected readonly loading = signal(true);
  protected readonly ago = ago;

  constructor() {
    this.load();
  }

  private load(): void {
    this.service.list().subscribe({
      next: (items) => {
        this.items.set(items);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }

  protected open(item: NotificationItem): void {
    if (item.readAt) {
      return;
    }
    this.service.markRead(item.notificationId).subscribe({
      next: () => {
        this.items.update((list) =>
          list.map((n) =>
            n.notificationId === item.notificationId
              ? { ...n, readAt: new Date().toISOString() }
              : n,
          ),
        );
        this.service.refresh();
      },
      error: () => {},
    });
  }

  protected readAll(): void {
    this.service.markAllRead().subscribe({
      next: () => {
        const now = new Date().toISOString();
        this.items.update((list) => list.map((n) => ({ ...n, readAt: n.readAt ?? now })));
        this.service.refresh();
      },
      error: () => {},
    });
  }

  /**
   * The headline for a notification.
   *
   * <p>Built from the type and a couple of safe payload fields. Notification payloads carry
   * identifiers and times, never content (the backend enforces that), so there is nothing here
   * that could put a message body or a journal line on someone's screen.
   */
  protected title(item: NotificationItem): string {
    const when = item.payload?.['startsAt'];
    switch (item.type) {
      case 'APPOINTMENT_REMINDER':
        return 'You have an appointment coming up';
      case 'APPOINTMENT_BOOKED':
        return 'An appointment was booked';
      case 'APPOINTMENT_CANCELLED':
        return 'An appointment was cancelled';
      case 'APPOINTMENT_RESCHEDULED':
        return 'An appointment moved';
      case 'NEW_MESSAGE':
        return 'You have a new message';
      case 'SAFETY_ESCALATION':
        return 'A safety flag was raised for one of your patients';
      case 'MODERATION_NOTICE':
        return 'A moderator has a notice for you';
      case 'WORKSHEET_ASSIGNED':
        return 'A worksheet was assigned to you';
      case 'SESSION_SUMMARY_SHARED':
        return 'Your therapist shared a session summary';
      default:
        return humanise(item.type) + (when ? '' : '');
    }
  }

  protected icon(type: string): string {
    if (type.startsWith('APPOINTMENT')) return 'CalendarDays';
    if (type === 'NEW_MESSAGE') return 'MessageCircle';
    if (type === 'SAFETY_ESCALATION') return 'ShieldAlert';
    if (type === 'MODERATION_NOTICE') return 'Flag';
    if (type.startsWith('WORKSHEET')) return 'ClipboardList';
    if (type.startsWith('SESSION')) return 'Video';
    return 'Bell';
  }
}
