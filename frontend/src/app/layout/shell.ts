import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { Auth } from '../core/auth';
import { Notifications } from '../features/shared/notifications';
import { Icon } from '../ui/icon';

export interface NavItem {
  readonly path: string;
  readonly label: string;
  readonly icon: string;
  /** Items in the same group sit together under one quiet heading. */
  readonly group?: string;
}

/**
 * The frame every signed-in page sits in.
 *
 * <p>One persistent sidebar, one slim header, and the page itself. The navigation is flat — no
 * nested menus — because a product used in a difficult moment should never require someone to
 * remember where something lives.
 */
@Component({
  selector: 'app-shell',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterOutlet, RouterLink, RouterLinkActive, Icon],
  template: `
    <div class="shell" [class.nav-open]="menuOpen()">
      <aside class="nav">
        <a class="brand" [routerLink]="auth.home()">
          <span class="mark"><app-icon name="Sprout" [size]="18" /></span>
          <span class="name">Theraply</span>
        </a>

        <nav>
          @for (group of grouped(); track group.name) {
            @if (group.name) {
              <p class="group">{{ group.name }}</p>
            }
            <ul>
              @for (item of group.items; track item.path) {
                <li>
                  <a
                    [routerLink]="item.path"
                    routerLinkActive="on"
                    [routerLinkActiveOptions]="{ exact: item.path === base() }"
                    (click)="menuOpen.set(false)"
                  >
                    <app-icon [name]="item.icon" [size]="17" />
                    <span>{{ item.label }}</span>
                  </a>
                </li>
              }
            </ul>
          }
        </nav>

        <div class="foot">
          <a class="who" routerLink="/account" (click)="menuOpen.set(false)">
            <span class="avatar">{{ letter() }}</span>
            <span class="detail">
              <span class="truncate strong small">{{ auth.me()?.email }}</span>
              <span class="caption">{{ roleLabel() }}</span>
            </span>
            <app-icon name="Settings2" [size]="16" />
          </a>
        </div>
      </aside>

      <div class="main">
        <header>
          <button class="menu" type="button" (click)="menuOpen.set(!menuOpen())">
            <app-icon [name]="menuOpen() ? 'X' : 'Menu'" [size]="20" label="Menu" />
          </button>
          <span class="grow"></span>
          <a class="bell" routerLink="/notifications" aria-label="Notifications">
            <app-icon name="Bell" [size]="19" />
            @if (notifications.unread() > 0) {
              <span class="dot">{{ notifications.unread() > 9 ? '9+' : notifications.unread() }}</span>
            }
          </a>
          <button class="sign-out" type="button" (click)="auth.logout()">
            <app-icon name="LogOut" [size]="17" />
            <span>Sign out</span>
          </button>
        </header>

        <main><router-outlet /></main>
      </div>

      @if (menuOpen()) {
        <div class="scrim" (click)="menuOpen.set(false)"></div>
      }
    </div>
  `,
  styles: `
    .shell {
      display: grid;
      grid-template-columns: var(--nav-w) 1fr;
      min-height: 100vh;
    }

    /* --- sidebar --- */
    .nav {
      position: sticky;
      top: 0;
      height: 100vh;
      display: flex;
      flex-direction: column;
      gap: var(--s-4);
      padding: var(--s-5) var(--s-3);
      background: var(--surface);
      border-right: 1px solid var(--line);
      z-index: 30;
    }
    .brand {
      display: flex;
      align-items: center;
      gap: var(--s-3);
      padding: var(--s-1) var(--s-3) var(--s-2);
      text-decoration: none;
      color: var(--ink);
    }
    .brand:hover {
      text-decoration: none;
    }
    .mark {
      width: 32px;
      height: 32px;
      border-radius: var(--r-sm);
      background: var(--accent);
      color: #fff;
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }
    .name {
      font-size: var(--t-lead);
      font-weight: 600;
      letter-spacing: -0.02em;
    }

    nav {
      flex: 1;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: var(--s-1);
    }
    .group {
      font-size: var(--t-caption);
      font-weight: 600;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: var(--ink-tertiary);
      padding: var(--s-4) var(--s-3) var(--s-1);
    }
    nav a {
      display: flex;
      align-items: center;
      gap: var(--s-3);
      padding: 9px var(--s-3);
      border-radius: var(--r-sm);
      color: var(--ink-secondary);
      font-size: var(--t-body);
      font-weight: 450;
      text-decoration: none;
      transition:
        background var(--fast) var(--ease),
        color var(--fast) var(--ease);
    }
    nav a:hover {
      background: var(--surface-hover);
      color: var(--ink);
      text-decoration: none;
    }
    nav a.on {
      background: var(--accent-tint);
      color: var(--accent-ink);
      font-weight: 550;
    }

    .foot {
      border-top: 1px solid var(--line);
      padding-top: var(--s-3);
    }
    .who {
      display: flex;
      align-items: center;
      gap: var(--s-3);
      padding: var(--s-2) var(--s-3);
      border-radius: var(--r-sm);
      color: var(--ink);
      text-decoration: none;
    }
    .who:hover {
      background: var(--surface-hover);
      text-decoration: none;
    }
    .avatar {
      width: 30px;
      height: 30px;
      border-radius: 50%;
      background: var(--accent-tint);
      color: var(--accent-ink);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-size: var(--t-small);
      font-weight: 600;
      flex: none;
    }
    .detail {
      display: flex;
      flex-direction: column;
      min-width: 0;
      flex: 1;
      line-height: 1.3;
    }

    /* --- main --- */
    .main {
      display: flex;
      flex-direction: column;
      min-width: 0;
    }
    header {
      position: sticky;
      top: 0;
      z-index: 20;
      height: 56px;
      display: flex;
      align-items: center;
      gap: var(--s-2);
      padding: 0 var(--s-6);
      background: rgba(255, 255, 255, 0.82);
      backdrop-filter: saturate(180%) blur(12px);
      border-bottom: 1px solid var(--line);
    }
    .menu {
      display: none;
      background: none;
      border: 0;
      cursor: pointer;
      color: var(--ink);
      padding: var(--s-2);
      margin-left: calc(var(--s-2) * -1);
    }
    .bell {
      position: relative;
      width: 36px;
      height: 36px;
      border-radius: 50%;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      color: var(--ink-secondary);
    }
    .bell:hover {
      background: var(--surface-sunken);
      color: var(--ink);
    }
    .dot {
      position: absolute;
      top: 3px;
      right: 2px;
      min-width: 16px;
      height: 16px;
      padding: 0 4px;
      border-radius: var(--r-pill);
      background: var(--accent);
      color: #fff;
      font-size: 10px;
      font-weight: 700;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      border: 2px solid var(--bg);
    }
    .sign-out {
      display: inline-flex;
      align-items: center;
      gap: var(--s-2);
      height: 34px;
      padding: 0 var(--s-3);
      border: 0;
      border-radius: var(--r-pill);
      background: none;
      color: var(--ink-secondary);
      font-size: var(--t-small);
      cursor: pointer;
    }
    .sign-out:hover {
      background: var(--surface-sunken);
      color: var(--ink);
    }
    main {
      flex: 1;
      min-width: 0;
    }

    .scrim {
      display: none;
    }

    /* --- narrow --- */
    @media (max-width: 900px) {
      .shell {
        grid-template-columns: 1fr;
      }
      .nav {
        position: fixed;
        inset: 0 auto 0 0;
        width: var(--nav-w);
        transform: translateX(-100%);
        transition: transform var(--base) var(--ease);
        box-shadow: var(--shadow-lg);
      }
      .nav-open .nav {
        transform: none;
      }
      .menu {
        display: inline-flex;
      }
      .nav-open .scrim {
        display: block;
        position: fixed;
        inset: 0;
        z-index: 25;
        background: rgba(28, 28, 40, 0.28);
      }
    }
  `,
})
export class Shell {
  protected readonly auth = inject(Auth);
  protected readonly notifications = inject(Notifications);
  protected readonly menuOpen = signal(false);

  protected readonly base = computed(() => this.auth.home());

  protected readonly letter = computed(() =>
    (this.auth.me()?.email ?? '?').charAt(0).toUpperCase(),
  );

  protected readonly roleLabel = computed(() => {
    switch (this.auth.role()) {
      case 'THERAPIST':
        return 'Therapist';
      case 'ADMIN':
        return 'Administrator';
      default:
        return 'Patient';
    }
  });

  protected readonly grouped = computed(() => {
    const items = NAV[this.auth.role() ?? 'PATIENT'];
    const groups: { name: string; items: NavItem[] }[] = [];
    for (const item of items) {
      const name = item.group ?? '';
      const existing = groups.find((g) => g.name === name);
      if (existing) {
        existing.items.push(item);
      } else {
        groups.push({ name, items: [item] });
      }
    }
    return groups;
  });

  constructor() {
    this.notifications.start();
  }
}

/** What each audience sees, in the order it matters to them. */
const NAV: Record<string, NavItem[]> = {
  PATIENT: [
    { path: '/app', label: 'Today', icon: 'House' },
    { path: '/app/care', label: 'My therapist', icon: 'HeartHandshake' },
    { path: '/app/appointments', label: 'Appointments', icon: 'CalendarDays' },
    { path: '/app/messages', label: 'Messages', icon: 'MessageCircle' },
    { path: '/app/journal', label: 'Journal', icon: 'NotebookPen', group: 'Wellbeing' },
    { path: '/app/check-in', label: 'Check in', icon: 'Activity', group: 'Wellbeing' },
    { path: '/app/goals', label: 'Goals', icon: 'Target', group: 'Wellbeing' },
    { path: '/app/worksheets', label: 'Worksheets', icon: 'ClipboardList', group: 'Wellbeing' },
    { path: '/app/assistant', label: 'Reflect', icon: 'Sparkles', group: 'AI' },
    { path: '/app/insights', label: 'Patterns', icon: 'ChartLine', group: 'AI' },
    { path: '/app/library', label: 'Library', icon: 'BookOpen', group: 'More' },
    { path: '/app/billing', label: 'Billing', icon: 'CreditCard', group: 'More' },
    { path: '/app/safety', label: 'Get help now', icon: 'LifeBuoy', group: 'More' },
  ],
  THERAPIST: [
    { path: '/therapist', label: 'Workspace', icon: 'LayoutGrid' },
    { path: '/therapist/patients', label: 'Patients', icon: 'Users' },
    { path: '/therapist/schedule', label: 'Schedule', icon: 'CalendarDays' },
    { path: '/therapist/messages', label: 'Messages', icon: 'MessageCircle' },
    { path: '/therapist/sessions', label: 'Sessions', icon: 'Video' },
    { path: '/therapist/notes', label: 'Private notes', icon: 'Lock', group: 'Clinical' },
    { path: '/therapist/worksheets', label: 'Worksheets', icon: 'ClipboardList', group: 'Clinical' },
    { path: '/therapist/availability', label: 'Availability', icon: 'Clock', group: 'Practice' },
    { path: '/therapist/profile', label: 'Profile', icon: 'IdCard', group: 'Practice' },
    { path: '/therapist/reviews', label: 'Reviews', icon: 'Star', group: 'Practice' },
  ],
  ADMIN: [
    { path: '/admin', label: 'Overview', icon: 'LayoutGrid' },
    { path: '/admin/verification', label: 'Verification', icon: 'BadgeCheck' },
    { path: '/admin/safety', label: 'Safety queue', icon: 'ShieldAlert' },
    { path: '/admin/moderation', label: 'Moderation', icon: 'Flag' },
    { path: '/admin/users', label: 'Users', icon: 'Users' },
    { path: '/admin/content', label: 'Library', icon: 'BookOpen', group: 'Platform' },
    { path: '/admin/resources', label: 'Crisis resources', icon: 'LifeBuoy', group: 'Platform' },
    { path: '/admin/ai', label: 'AI index', icon: 'Sparkles', group: 'Platform' },
    { path: '/admin/analytics', label: 'Analytics', icon: 'ChartColumn', group: 'Platform' },
  ],
};
