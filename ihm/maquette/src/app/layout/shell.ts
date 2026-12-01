import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, HostListener, afterNextRender, computed, inject, signal, viewChild } from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { Title } from '@angular/platform-browser';
import { filter } from 'rxjs';
import { Api } from '../core/api';
import { Auth } from '../core/auth';
import type { Appointment, Conversation } from '../core/models';
import { NAMES } from '../core/mock/data';
import { Prefs, type Motion, type TextSize, type Theme } from '../core/prefs';
import { Notifications } from '../features/shared/notifications';
import { Avatar } from '../ui/avatar';
import { Palette } from '../ui/command-palette';
import { DesignNotes } from '../ui/design-notes';
import { Icon } from '../ui/icon';
import { NAV, type NavItem } from './nav';

/**
 * The frame every signed-in page sits in.
 *
 * <p>Maquette : une barre latérale en verre dépoli dont l'indicateur glisse jusqu'à la page active,
 * des pastilles qui disent ce qui attend, un en-tête qui donne le titre de la page, la recherche
 * (Ctrl + K), l'aide immédiate toujours visible, le panneau de confort et les notes de conception.
 */
@Component({
  selector: 'app-shell',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterOutlet, RouterLink, RouterLinkActive, Icon, Avatar],
  template: `
    <a class="skip" href="#contenu">Aller au contenu</a>
    <div class="aurora" aria-hidden="true"><i></i><i></i><i></i></div>

    <div class="shell" [class.nav-open]="menuOpen()" [class.compact]="compact()">
      <aside class="nav" aria-label="Navigation principale" data-note="shell.nav">
        <a class="brand" [routerLink]="auth.home()">
          <svg class="flower" viewBox="-32 -32 64 64" aria-hidden="true">
            @for (p of petals; track $index) {
              <ellipse cx="0" cy="-14" rx="9" ry="16" [attr.fill]="p" opacity=".92" [attr.transform]="'rotate(' + $index * 60 + ')'" [style.animation-delay.ms]="$index * 70" />
            }
            <circle r="5" fill="#5b3e9e" />
          </svg>
          <span class="name">Theraply</span>
          <span class="tag">maquette</span>
        </a>

        <nav #navEl>
          <span class="indicator" [style.transform]="'translateY(' + indicator().top + 'px)'" [style.height.px]="indicator().height" [class.shown]="indicator().height > 0"></span>
          @for (group of grouped(); track group.name) {
            @if (group.name) { <p class="group">{{ group.name }}</p> }
            <ul>
              @for (item of group.items; track item.path) {
                <li>
                  <a [routerLink]="item.path" routerLinkActive="on" [routerLinkActiveOptions]="{ exact: item.path === base() }" (click)="menuOpen.set(false)" [attr.title]="compact() ? item.label : null">
                    <app-icon [name]="item.icon" [size]="18" />
                    <span class="label">{{ item.label }}</span>
                    @if (badges()[item.path]; as count) { <span class="count" [attr.aria-label]="count + ' en attente'">{{ count }}</span> }
                  </a>
                </li>
              }
            </ul>
          }
        </nav>

        <button type="button" class="collapse" (click)="compact.set(!compact())" [attr.aria-label]="compact() ? 'Déplier la navigation' : 'Replier la navigation'">
          <app-icon [name]="compact() ? 'PanelLeftOpen' : 'PanelLeftClose'" [size]="17" />
          <span class="label">Replier</span>
        </button>

        <div class="foot">
          <a class="who" routerLink="/account" (click)="menuOpen.set(false)">
            <app-avatar [who]="auth.me()?.id" [size]="38" [live]="true" />
            <span class="detail">
              <span class="truncate strong small">{{ name() }}</span>
              <span class="caption">{{ roleLabel() }}</span>
            </span>
            <app-icon name="Settings2" [size]="16" />
          </a>
        </div>
      </aside>

      <div class="main">
        <header class="top">
          <button class="menu" type="button" (click)="menuOpen.set(!menuOpen())" aria-label="Menu"><app-icon [name]="menuOpen() ? 'X' : 'Menu'" [size]="20" /></button>
          <div class="title">
            <p class="crumb">{{ roleLabel() }}</p>
            <h1 class="page-title">{{ pageTitle() }}</h1>
          </div>
          <span class="grow"></span>

          <button type="button" class="search" (click)="openPalette()" data-note="shell.search" aria-label="Rechercher (Ctrl + K)">
            <app-icon name="Search" [size]="16" /><span>Rechercher</span><kbd>Ctrl K</kbd>
          </button>

          @if (auth.role() === 'PATIENT') {
            <a class="help" routerLink="/app/safety" data-note="shell.help"><app-icon name="LifeBuoy" [size]="16" /><span>Aide immédiate</span></a>
          }

          <button type="button" class="tool notes" [class.on]="notes.enabled()" (click)="notes.toggle()" [attr.aria-pressed]="notes.enabled()" title="Notes de conception (N)">
            <app-icon name="Lightbulb" [size]="17" /><span>Notes</span>
          </button>
          <a class="tool notes found" routerLink="/fondements" routerLinkActive="on" title="Fondements : Gestalt, mémoires, processeur humain">
            <app-icon name="BrainCircuit" [size]="17" /><span>Fondements</span>
          </a>

          <div class="pop-wrap">
            <button type="button" class="tool" (click)="comfortOpen.set(!comfortOpen())" [attr.aria-expanded]="comfortOpen()" aria-label="Confort de lecture" data-note="shell.prefs">
              <app-icon name="ALargeSmall" [size]="18" />
            </button>
            @if (comfortOpen()) {
              <div class="pop" role="dialog" aria-label="Confort">
                <p class="pop-title">Confort</p>
                <p class="pop-lab">Taille du texte</p>
                <div class="seg">
                  @for (o of textSizes; track o.v) { <button type="button" [class.on]="prefs.textSize() === o.v" (click)="prefs.textSize.set(o.v)" [style.font-size.px]="o.px">{{ o.l }}</button> }
                </div>
                <p class="pop-lab">Apparence</p>
                <div class="seg">
                  @for (o of themes; track o.v) { <button type="button" [class.on]="prefs.theme() === o.v" (click)="prefs.theme.set(o.v)"><app-icon [name]="o.i" [size]="14" />{{ o.l }}</button> }
                </div>
                <p class="pop-lab">Animations</p>
                <div class="seg">
                  @for (o of motions; track o.v) { <button type="button" [class.on]="prefs.motion() === o.v" (click)="prefs.motion.set(o.v)">{{ o.l }}</button> }
                </div>
                <p class="pop-hint">« Système » suit le réglage « réduire les animations » de votre appareil.</p>
              </div>
            }
          </div>

          <a class="tool bell" routerLink="/notifications" aria-label="Notifications">
            <app-icon name="Bell" [size]="18" />
            @if (notifications.unread() > 0) { <span class="dot">{{ notifications.unread() > 9 ? '9+' : notifications.unread() }}</span> }
          </a>

          <div class="pop-wrap">
            <button type="button" class="me" (click)="meOpen.set(!meOpen())" [attr.aria-expanded]="meOpen()" aria-label="Mon compte">
              <app-avatar [who]="auth.me()?.id" [size]="34" />
            </button>
            @if (meOpen()) {
              <div class="pop menu-pop">
                <div class="row" style="padding: 4px 4px 10px"><app-avatar [who]="auth.me()?.id" [size]="42" /><div><p class="strong">{{ name() }}</p><p class="caption">{{ auth.me()?.email }}</p></div></div>
                <a routerLink="/account" (click)="meOpen.set(false)"><app-icon name="UserRound" [size]="16" /> Mon compte</a>
                <a routerLink="/notifications" (click)="meOpen.set(false)"><app-icon name="Bell" [size]="16" /> Notifications</a>
                <button type="button" (click)="auth.logout()"><app-icon name="Users" [size]="16" /> Changer de personnage</button>
              </div>
            }
          </div>
        </header>

        <main id="contenu" tabindex="-1" data-note="shell.transitions"><router-outlet /></main>
      </div>

      @if (menuOpen()) { <div class="scrim" (click)="menuOpen.set(false)"></div> }
      @if (comfortOpen() || meOpen()) { <div class="click-away" (click)="comfortOpen.set(false); meOpen.set(false)"></div> }
    </div>
  `,
  styles: `
    .aurora { position: fixed; inset: 0; z-index: 0; pointer-events: none; overflow: hidden; }
    .aurora i { position: absolute; border-radius: 50%; filter: blur(80px); opacity: .55; animation: drift 26s ease-in-out infinite alternate; }
    .aurora i:nth-child(1) { width: 48vw; height: 48vw; left: -10vw; top: -18vw; background: #e4dbff; }
    .aurora i:nth-child(2) { width: 36vw; height: 36vw; right: -8vw; top: 12vh; background: #ece3fa; animation-duration: 32s; }
    .aurora i:nth-child(3) { width: 40vw; height: 40vw; left: 34vw; bottom: -24vw; background: #d8f6ea; animation-duration: 38s; }
    :host-context([data-theme='dark']) .aurora i { opacity: .16; }
    :host-context([data-theme='contrast']) .aurora { display: none; }

    .shell { position: relative; z-index: 1; display: grid; grid-template-columns: var(--nav-w) 1fr; min-height: 100vh; transition: grid-template-columns .4s var(--ease-out); }
    .shell.compact { grid-template-columns: 78px 1fr; }

    /* --- sidebar --- */
    .nav { position: sticky; top: 0; height: 100vh; display: flex; flex-direction: column; gap: 10px; padding: 18px 12px 14px; background: var(--glass); backdrop-filter: blur(22px) saturate(160%);
      border-right: 1px solid var(--line); z-index: 30; view-transition-name: nav; }
    .brand { display: flex; align-items: center; gap: 10px; padding: 4px 10px 12px; text-decoration: none; color: var(--ink); }
    .brand:hover { text-decoration: none; }
    .flower { width: 34px; height: 34px; flex: none; transition: transform 1.2s var(--ease-out); }
    .flower ellipse { transform-origin: 0 0; animation: petal .9s var(--ease-spring) both; }
    .brand:hover .flower { transform: rotate(60deg); }
    .name { font-family: var(--font-display); font-size: 20px; font-weight: 700; letter-spacing: -.03em; }
    .tag { margin-left: auto; font-size: 10.5px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; padding: 3px 7px; border-radius: 999px; background: var(--grad); color: #fff; }
    nav { position: relative; flex: 1; overflow-y: auto; overflow-x: hidden; display: flex; flex-direction: column; gap: 2px; padding-right: 2px; }
    .indicator { position: absolute; left: 0; right: 2px; top: 0; border-radius: 13px; background: var(--surface); box-shadow: var(--shadow-sm), inset 0 0 0 1px var(--accent-line); opacity: 0;
      transition: transform .55s var(--ease-spring), height .3s var(--ease-out), opacity .3s ease; z-index: 0; }
    .indicator::before { content: ''; position: absolute; left: 0; top: 22%; bottom: 22%; width: 4px; border-radius: 4px; background: var(--grad); }
    .indicator.shown { opacity: 1; }
    .group { position: relative; font-size: 11.5px; font-weight: 700; letter-spacing: .1em; text-transform: uppercase; color: var(--ink-tertiary); padding: 16px 12px 4px; white-space: nowrap; }
    nav ul { position: relative; z-index: 1; }
    nav a { position: relative; display: flex; align-items: center; gap: 12px; padding: 10px 12px; border-radius: 13px; color: var(--ink-secondary); font-weight: 500; text-decoration: none; white-space: nowrap;
      transition: color var(--fast) var(--ease), background var(--fast) var(--ease); }
    nav a:hover { color: var(--ink); background: color-mix(in srgb, var(--surface) 60%, transparent); text-decoration: none; }
    nav a.on { color: var(--accent-ink); font-weight: 650; }
    nav a.on app-icon { animation: hop .5s var(--ease-spring); }
    .count { margin-left: auto; min-width: 22px; height: 22px; padding: 0 7px; border-radius: 999px; background: var(--grad); color: #fff; font-size: 11.5px; font-weight: 750; display: inline-grid; place-items: center; animation: pop-in .5s var(--ease-spring) both; }
    .collapse { display: flex; align-items: center; gap: 12px; padding: 9px 12px; border: 0; border-radius: 12px; background: none; color: var(--ink-tertiary); cursor: pointer; font-size: var(--t-small); }
    .collapse:hover { background: var(--surface-hover); color: var(--ink); }
    .foot { border-top: 1px solid var(--line); padding-top: 10px; }
    .who { display: flex; align-items: center; gap: 10px; padding: 8px; border-radius: 14px; color: var(--ink); text-decoration: none; }
    .who:hover { background: var(--surface-hover); text-decoration: none; }
    .detail { display: flex; flex-direction: column; min-width: 0; flex: 1; line-height: 1.3; }
    .compact .label, .compact .group, .compact .name, .compact .tag, .compact .detail, .compact .who app-icon, .compact .count { display: none; }
    .compact nav a, .compact .collapse { justify-content: center; padding: 11px 0; }
    .compact .brand { justify-content: center; padding-inline: 0; }

    /* --- header --- */
    .main { display: flex; flex-direction: column; min-width: 0; }
    .top { position: sticky; top: 0; z-index: 20; height: 68px; display: flex; align-items: center; gap: 8px; padding: 0 22px 0 30px; background: var(--glass);
      backdrop-filter: blur(22px) saturate(170%); border-bottom: 1px solid var(--line); view-transition-name: topbar; }
    .title { min-width: 0; }
    .crumb { font-size: 11.5px; font-weight: 700; letter-spacing: .1em; text-transform: uppercase; color: var(--ink-tertiary); }
    .page-title { font-size: 19px; line-height: 1.2; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; animation: rise .4s var(--ease-out) both; }
    .menu { display: none; background: none; border: 0; cursor: pointer; color: var(--ink); padding: 8px; margin-left: -8px; }
    .search { display: inline-flex; align-items: center; gap: 8px; height: 38px; padding: 0 8px 0 12px; min-width: 210px; border: 1px solid var(--line); border-radius: 12px; background: var(--surface);
      color: var(--ink-tertiary); cursor: pointer; transition: border-color var(--fast), box-shadow var(--fast); }
    .search span { flex: 1; text-align: left; font-size: var(--t-small); }
    .search:hover { border-color: var(--accent-line); box-shadow: var(--ring); }
    .help { display: inline-flex; align-items: center; gap: 7px; height: 38px; padding: 0 14px; border-radius: 12px; font-weight: 650; font-size: var(--t-small); text-decoration: none;
      color: #fff; background: linear-gradient(135deg, #e26d85, #ec8a78); animation: breathe 3.6s ease-in-out infinite; }
    .help:hover { text-decoration: none; filter: brightness(1.05); }
    .tool { position: relative; display: inline-flex; align-items: center; gap: 6px; height: 38px; min-width: 38px; justify-content: center; padding: 0 10px; border: 0; border-radius: 12px; background: none;
      color: var(--ink-secondary); cursor: pointer; text-decoration: none; transition: background var(--fast), color var(--fast); }
    .tool:hover { background: var(--surface-hover); color: var(--ink); text-decoration: none; }
    .tool.notes span { font-size: var(--t-small); font-weight: 600; }
    .tool.notes.on { background: var(--grad); color: #fff; box-shadow: var(--shadow-glow); }
    a.tool { color: inherit; text-decoration: none !important; }
    .bell .dot { position: absolute; top: 3px; right: 2px; min-width: 18px; height: 18px; padding: 0 5px; border-radius: 999px; background: var(--rose); color: #fff; font-size: 10.5px; font-weight: 750;
      display: inline-grid; place-items: center; border: 2px solid var(--surface); animation: pop-in .5s var(--ease-spring) both; }
    .bell:hover app-icon { animation: ring-bell .8s ease; }
    .me { border: 0; background: none; padding: 2px; border-radius: 50%; cursor: pointer; }
    .pop-wrap { position: relative; }
    .pop { position: absolute; right: 0; top: 48px; z-index: 40; width: 300px; padding: 14px; border-radius: 18px; background: var(--surface); border: 1px solid var(--line); box-shadow: var(--shadow-lg); animation: pop .32s var(--ease-spring) both; transform-origin: top right; }
    .pop-title { font-weight: 700; font-size: 15px; margin-bottom: 6px; }
    .pop-lab { font-size: 11.5px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: var(--ink-tertiary); margin: 12px 0 6px; }
    .seg { display: flex; gap: 4px; padding: 4px; border-radius: 13px; background: var(--surface-sunken); }
    .seg button { flex: 1; display: inline-flex; align-items: center; justify-content: center; gap: 5px; border: 0; background: none; padding: 8px 6px; border-radius: 10px; font-size: 12.5px; font-weight: 600; color: var(--ink-secondary); cursor: pointer; transition: all var(--fast); }
    .seg button.on { background: var(--surface); color: var(--accent-ink); box-shadow: var(--shadow-sm); }
    .pop-hint { margin-top: 10px; font-size: 12px; color: var(--ink-tertiary); }
    .menu-pop { width: 260px; display: grid; gap: 2px; }
    .menu-pop a, .menu-pop button { display: flex; align-items: center; gap: 10px; padding: 9px 10px; border-radius: 10px; border: 0; background: none; color: var(--ink); font-size: var(--t-small); text-decoration: none; cursor: pointer; text-align: left; }
    .menu-pop a:hover, .menu-pop button:hover { background: var(--surface-hover); text-decoration: none; }
    .click-away { position: fixed; inset: 0; z-index: 15; }
    main { flex: 1; min-width: 0; outline: none; view-transition-name: page; }
    .scrim { display: none; }

    @keyframes petal { from { opacity: 0; transform: rotate(0) scale(.2); } }
    @keyframes hop { 40% { transform: translateY(-3px) scale(1.12); } }
    @keyframes pop-in { from { transform: scale(0); } }
    @keyframes pop { from { opacity: 0; transform: translateY(-6px) scale(.96); } }
    @keyframes ring-bell { 20% { transform: rotate(14deg); } 40% { transform: rotate(-12deg); } 60% { transform: rotate(8deg); } 80% { transform: rotate(-4deg); } }

    @media (max-width: 1100px) { .search { min-width: 0; } .search span, .search kbd, .tool.notes span { display: none; } }
    @media (max-width: 900px) {
      .shell, .shell.compact { grid-template-columns: 1fr; }
      .nav { position: fixed; inset: 0 auto 0 0; width: var(--nav-w); transform: translateX(-100%); transition: transform var(--base) var(--ease); box-shadow: var(--shadow-lg); background: var(--surface); }
      .nav-open .nav { transform: none; }
      .menu { display: inline-flex; }
      .help span { display: none; }
      .top { padding: 0 14px; }
      .nav-open .scrim { display: block; position: fixed; inset: 0; z-index: 25; background: rgba(28, 20, 50, .3); }
    }
    @media (max-width: 560px) {
      .crumb, .tool.notes { display: none; }
      .title { min-width: 0; flex: 1; }
      .grow { display: none; }
      .page-title { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    }
  `,
})
export class Shell {
  protected readonly auth = inject(Auth);
  protected readonly notifications = inject(Notifications);
  protected readonly prefs = inject(Prefs);
  protected readonly notes = inject(DesignNotes);
  private readonly palette = inject(Palette);
  private readonly api = inject(Api);
  private readonly router = inject(Router);
  private readonly title = inject(Title);
  private readonly navEl = viewChild<ElementRef<HTMLElement>>('navEl');

  protected readonly menuOpen = signal(false);
  protected readonly compact = signal(false);
  protected readonly comfortOpen = signal(false);
  protected readonly meOpen = signal(false);
  protected readonly pageTitle = signal('');
  protected readonly indicator = signal({ top: 0, height: 0 });
  protected readonly badges = signal<Record<string, number>>({});
  protected readonly petals = ['#7E57C2', '#B79CE6', '#6D4BB3', '#C6B1EE', '#9C7FD6', '#DDD3F1'];

  protected readonly textSizes: { v: TextSize; l: string; px: number }[] = [{ v: 'normal', l: 'A', px: 13 }, { v: 'large', l: 'A', px: 16 }, { v: 'xlarge', l: 'A', px: 19 }];
  protected readonly themes: { v: Theme; l: string; i: string }[] = [{ v: 'light', l: 'Clair', i: 'Sun' }, { v: 'dark', l: 'Sombre', i: 'Moon' }, { v: 'contrast', l: 'Contrasté', i: 'Contrast' }];
  protected readonly motions: { v: Motion; l: string }[] = [{ v: 'system', l: 'Système' }, { v: 'full', l: 'Toutes' }, { v: 'reduced', l: 'Réduites' }];

  protected readonly base = computed(() => this.auth.home());
  protected readonly name = computed(() => NAMES[this.auth.me()?.id ?? ''] ?? this.auth.me()?.email ?? '');
  protected readonly roleLabel = computed(() => (this.auth.role() === 'THERAPIST' ? 'Espace thérapeute' : 'Espace patient'));

  protected readonly grouped = computed(() => {
    const items = NAV[this.auth.role() ?? 'PATIENT'] ?? [];
    const groups: { name: string; items: NavItem[] }[] = [];
    for (const item of items) {
      const name = item.group ?? '';
      const existing = groups.find((g) => g.name === name);
      existing ? existing.items.push(item) : groups.push({ name, items: [item] });
    }
    return groups;
  });

  constructor() {
    this.notifications.start();
    const sub = this.router.events.pipe(filter((e) => e instanceof NavigationEnd)).subscribe(() => {
      this.comfortOpen.set(false);
      this.meOpen.set(false);
      setTimeout(() => this.syncChrome(), 30);
      this.loadBadges();
    });
    // Counts change while a page is open (a message read, a request answered): refresh them gently.
    const timer = setInterval(() => this.loadBadges(), 8000);
    inject(DestroyRef).onDestroy(() => {
      sub.unsubscribe();
      clearInterval(timer);
    });
    afterNextRender(() => {
      this.syncChrome();
      this.loadBadges();
    });
  }

  @HostListener('window:resize')
  protected onResize(): void {
    this.placeIndicator();
  }

  /** N: notes de conception · H: aide immédiate · Échap: ferme les panneaux. */
  @HostListener('document:keydown', ['$event'])
  protected onKey(e: KeyboardEvent): void {
    const target = e.target as HTMLElement;
    if (e.ctrlKey || e.metaKey || e.altKey || /INPUT|TEXTAREA|SELECT/.test(target.tagName) || target.isContentEditable) return;
    if (e.key === 'n' || e.key === 'N') this.notes.toggle();
    if ((e.key === 'h' || e.key === 'H') && this.auth.role() === 'PATIENT') void this.router.navigateByUrl('/app/safety');
    if (e.key === 'Escape') {
      this.comfortOpen.set(false);
      this.meOpen.set(false);
    }
  }

  protected openPalette(): void {
    this.palette.open.set(true);
  }

  private syncChrome(): void {
    this.pageTitle.set(this.title.getTitle().replace(/\s*·\s*Theraply.*$/, ''));
    this.placeIndicator();
  }

  /** Slides the light under the active link: the eye follows the change instead of hunting for it. */
  private placeIndicator(): void {
    const nav = this.navEl()?.nativeElement;
    const on = nav?.querySelector<HTMLElement>('a.on');
    if (!nav || !on) {
      this.indicator.set({ top: this.indicator().top, height: 0 });
      return;
    }
    this.indicator.set({ top: on.getBoundingClientRect().top - nav.getBoundingClientRect().top + nav.scrollTop, height: on.offsetHeight });
  }

  private loadBadges(): void {
    const role = this.auth.role();
    this.api.get<Conversation[]>('/conversations').subscribe((list) => {
      const unread = list.reduce((s, c) => s + (c.unreadCount ?? 0), 0);
      this.badges.update((b) => ({ ...b, [role === 'THERAPIST' ? '/therapist/messages' : '/app/messages']: unread }));
    });
    if (role === 'PATIENT') {
      this.api.get<{ status: string }[]>('/worksheets/assignments').subscribe((list) => this.badges.update((b) => ({ ...b, '/app/worksheets': list.filter((a) => a.status === 'ASSIGNED' || a.status === 'IN_PROGRESS').length })));
    } else {
      this.api.get<Appointment[]>('/appointments').subscribe((list) => this.badges.update((b) => ({ ...b, '/therapist/schedule': list.filter((a) => a.status === 'REQUESTED').length })));
      this.api.get<unknown[]>('/sessions/wrap-ups/outstanding').subscribe((list) => this.badges.update((b) => ({ ...b, '/therapist/sessions': list.length })));
    }
  }
}
