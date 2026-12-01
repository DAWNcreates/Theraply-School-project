import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, describe } from '../../core/api';
import { Auth } from '../../core/auth';
import { ago, date, humanise } from '../../core/format';
import { Toasts } from '../../core/toast';
import { Button } from '../../ui/button';
import { Confirm } from '../../ui/dialog';
import { Badge, Card, Empty, Skeleton } from '../../ui/surfaces';
import { Icon } from '../../ui/icon';

interface User {
  userId: string;
  email: string;
  role: 'PATIENT' | 'THERAPIST' | 'ADMIN';
  status: 'PENDING' | 'ACTIVE' | 'SUSPENDED' | 'DELETED';
  phoneVerified: boolean;
  ageVerified: boolean;
  lastLoginAt?: string;
  createdAt: string;
}

interface UserPage {
  content: User[];
  totalElements: number;
  page: number;
  size: number;
}

const SIZE = 50;

/**
 * Accounts: metadata only.
 *
 * <p>An administrator sees who has an account, in what role and state — never what they wrote.
 * Suspending revokes every session at once; the confirmation says so. An administrator cannot
 * suspend themselves from here, because the only way back would be the database.
 */
@Component({
  selector: 'app-admin-users',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, Button, Card, Badge, Empty, Skeleton, Icon, Confirm],
  template: `
    <div class="page">
      <div class="page-head">
        <div>
          <h1>Users</h1>
          <p>Accounts and their state. No content is visible here.</p>
        </div>
      </div>

      <form class="toolbar" (submit)="$event.preventDefault(); search(0)">
        <div class="row wrap">
          <input
            class="input-sm"
            type="search"
            [(ngModel)]="email"
            name="email"
            placeholder="Email contains…"
            aria-label="Email"
            style="width: 240px"
          />
          <select
            class="input-sm"
            [(ngModel)]="role"
            name="role"
            aria-label="Role"
            (ngModelChange)="search(0)"
          >
            <option value="">Any role</option>
            <option value="PATIENT">Patients</option>
            <option value="THERAPIST">Therapists</option>
            <option value="ADMIN">Administrators</option>
          </select>
          <select
            class="input-sm"
            [(ngModel)]="status"
            name="status"
            aria-label="Status"
            (ngModelChange)="search(0)"
          >
            <option value="">Any status</option>
            <option value="ACTIVE">Active</option>
            <option value="PENDING">Pending</option>
            <option value="SUSPENDED">Suspended</option>
            <option value="DELETED">Deleted</option>
          </select>
          <app-button type="submit" size="sm" icon="Search">Search</app-button>
        </div>
        <span class="caption">{{ page()?.totalElements ?? 0 }} account(s)</span>
      </form>

      <app-card [pad]="false">
        @if (loading()) {
          <div style="padding: var(--s-5)"><app-skeleton [height]="200" /></div>
        } @else if (!page()?.content?.length) {
          <app-empty icon="Users" title="No accounts match" />
        } @else {
          <div class="table-scroll">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Email</th>
                  <th>Role</th>
                  <th>Status</th>
                  <th>Checks</th>
                  <th>Joined</th>
                  <th>Last sign-in</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                @for (u of page()!.content; track u.userId) {
                  <tr>
                    <td class="email">{{ u.email }}</td>
                    <td>{{ humanise(u.role) }}</td>
                    <td>
                      <app-badge [tone]="tone(u.status)">{{ humanise(u.status) }}</app-badge>
                    </td>
                    <td>
                      <span class="checks">
                        <app-icon
                          name="Phone"
                          [size]="14"
                          [class.ok]="u.phoneVerified"
                          [label]="u.phoneVerified ? 'Phone verified' : 'Phone not verified'"
                        />
                        <app-icon
                          name="Cake"
                          [size]="14"
                          [class.ok]="u.ageVerified"
                          [label]="u.ageVerified ? 'Age verified' : 'Age not verified'"
                        />
                      </span>
                    </td>
                    <td>{{ date(u.createdAt) }}</td>
                    <td>{{ u.lastLoginAt ? ago(u.lastLoginAt) : 'Never' }}</td>
                    <td class="num">
                      @if (u.userId !== me && u.status === 'ACTIVE') {
                        <app-button size="sm" variant="danger-quiet" (click)="suspending.set(u)"
                          >Suspend</app-button
                        >
                      } @else if (u.status === 'SUSPENDED') {
                        <app-button
                          size="sm"
                          variant="tinted"
                          [busy]="busyId() === u.userId"
                          (click)="reactivate(u)"
                          >Reactivate</app-button
                        >
                      }
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
          <div class="pager">
            <span>Page {{ pageIndex() + 1 }} of {{ pages() }}</span>
            <div class="row">
              <app-button
                size="sm"
                variant="quiet"
                icon="ChevronLeft"
                [disabled]="pageIndex() === 0"
                (click)="search(pageIndex() - 1)"
              />
              <app-button
                size="sm"
                variant="quiet"
                icon="ChevronRight"
                [disabled]="pageIndex() + 1 >= pages()"
                (click)="search(pageIndex() + 1)"
              />
            </div>
          </div>
        }
      </app-card>

      @if (suspending(); as u) {
        <app-confirm
          title="Suspend this account?"
          [message]="
            u.email + ' will be signed out everywhere and cannot sign in until reactivated.'
          "
          [consequence]="
            u.role === 'THERAPIST'
              ? 'Their patients will not be able to book with them while the account is suspended.'
              : ''
          "
          confirmLabel="Suspend"
          [busy]="busyId() === u.userId"
          (confirmed)="suspend(u)"
          (cancelled)="suspending.set(null)"
        />
      }
    </div>
  `,
  styles: `
    .email {
      max-width: 280px;
      overflow-wrap: anywhere;
    }
    .checks {
      display: inline-flex;
      gap: var(--s-2);
      color: var(--ink-tertiary);
    }
    .checks .ok {
      color: var(--positive);
    }
  `,
})
export class AdminUsers {
  private readonly api = inject(Api);
  private readonly toasts = inject(Toasts);

  protected readonly me = inject(Auth).me()?.id;
  protected readonly date = date;
  protected readonly ago = ago;
  protected readonly humanise = humanise;

  protected readonly page = signal<UserPage | null>(null);
  protected readonly pageIndex = signal(0);
  protected readonly loading = signal(true);
  protected readonly busyId = signal<string | null>(null);
  protected readonly suspending = signal<User | null>(null);
  protected email = '';
  protected role = '';
  protected status = '';

  constructor() {
    this.search(0);
  }

  protected pages(): number {
    return Math.max(1, Math.ceil((this.page()?.totalElements ?? 0) / SIZE));
  }

  protected search(index: number): void {
    this.pageIndex.set(index);
    this.loading.set(true);
    this.api
      .get<UserPage>('/admin/users', {
        email: this.email.trim(),
        role: this.role,
        status: this.status,
        page: index,
        size: SIZE,
      })
      .subscribe({
        next: (page) => {
          this.page.set(page);
          this.loading.set(false);
        },
        error: (e) => {
          this.loading.set(false);
          this.toasts.error(describe(e));
        },
      });
  }

  protected tone(status: string): 'positive' | 'caution' | 'critical' | 'neutral' {
    return status === 'ACTIVE'
      ? 'positive'
      : status === 'PENDING'
        ? 'caution'
        : status === 'SUSPENDED'
          ? 'critical'
          : 'neutral';
  }

  protected suspend(u: User): void {
    this.change(u, 'suspend', 'Suspended and signed out.', () => this.suspending.set(null));
  }

  protected reactivate(u: User): void {
    this.change(u, 'reactivate', 'Reactivated.');
  }

  private change(
    u: User,
    action: 'suspend' | 'reactivate',
    message: string,
    after?: () => void,
  ): void {
    this.busyId.set(u.userId);
    this.api.post<User>(`/admin/users/${u.userId}/${action}`).subscribe({
      next: (updated) => {
        this.busyId.set(null);
        this.page.update((p) =>
          p
            ? { ...p, content: p.content.map((x) => (x.userId === updated.userId ? updated : x)) }
            : p,
        );
        after?.();
        this.toasts.success(message);
      },
      error: (e) => {
        this.busyId.set(null);
        this.toasts.error(describe(e));
      },
    });
  }
}
