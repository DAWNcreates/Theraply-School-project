import { ChangeDetectionStrategy, Component, ElementRef, HostListener, Injectable, computed, inject, signal, viewChild, effect, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { Auth } from '../core/auth';
import { Prefs } from '../core/prefs';
import { NAV } from '../layout/nav';
import { DesignNotes } from './design-notes';
import { backend } from '../core/mock/backend';
import { Icon } from './icon';

@Injectable({ providedIn: 'root' })
export class Palette {
  readonly open = signal(false);
}

interface Command {
  label: string;
  hint: string;
  icon: string;
  words: string;
  run: () => void;
}

const fold = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

/**
 * La palette de commandes (Ctrl + K).
 *
 * <p>Un accélérateur : on tape quelques lettres de ce que l'on cherche — une page, une action, un
 * réglage — et Entrée. Les flèches et Échap fonctionnent comme partout ailleurs.
 */
@Component({
  selector: 'app-command-palette',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, Icon],
  template: `
    @if (palette.open()) {
      <div class="scrim" (click)="close()"></div>
      <div class="box" role="dialog" aria-modal="true" aria-label="Palette de commandes">
        <label class="search">
          <app-icon name="Search" [size]="19" />
          <input #field [ngModel]="query()" (ngModelChange)="query.set($event); index.set(0)" placeholder="Aller à… ou faire…" aria-label="Rechercher une page ou une action"
            (keydown.arrowdown)="move(1, $event)" (keydown.arrowup)="move(-1, $event)" (keydown.enter)="choose(results()[index()])" (keydown.escape)="close()" />
          <kbd>Échap</kbd>
        </label>
        <ul role="listbox">
          @for (c of results(); track c.label; let i = $index) {
            <li role="option" [attr.aria-selected]="i === index()" [class.on]="i === index()" (mouseenter)="index.set(i)" (click)="choose(c)" [style.animation-delay.ms]="i * 18">
              <span class="ic"><app-icon [name]="c.icon" [size]="17" /></span>
              <span class="grow"><b>{{ c.label }}</b><small>{{ c.hint }}</small></span>
              @if (i === index()) { <kbd>↵</kbd> }
            </li>
          } @empty {
            <li class="none">Rien ne correspond à « {{ query() }} ».</li>
          }
        </ul>
        <footer><span><kbd>↑</kbd><kbd>↓</kbd> naviguer</span><span><kbd>↵</kbd> ouvrir</span><span><kbd>Ctrl</kbd>+<kbd>K</kbd> ouvrir la palette</span></footer>
      </div>
    }
  `,
  styles: `
    .scrim { position: fixed; inset: 0; z-index: 90; background: rgba(28, 20, 60, .28); backdrop-filter: blur(6px); animation: fade .2s ease both; }
    .box { position: fixed; z-index: 91; top: 14vh; left: 50%; width: min(620px, calc(100vw - 32px)); transform: translateX(-50%); background: var(--surface); border: 1px solid var(--line);
      border-radius: 22px; box-shadow: 0 40px 100px rgba(30, 20, 80, .3); overflow: hidden; animation: pop .32s var(--ease-spring) both; }
    .search { display: flex; align-items: center; gap: 12px; padding: 16px 18px; border-bottom: 1px solid var(--line); color: var(--ink-tertiary); }
    input { flex: 1; border: 0; outline: 0; background: none; font-size: 18px; color: var(--ink); }
    ul { max-height: 50vh; overflow: auto; padding: 8px; }
    li { display: flex; align-items: center; gap: 12px; padding: 10px 12px; border-radius: 14px; cursor: pointer; animation: rise .3s var(--ease-out) both; }
    li.on { background: var(--accent-wash); }
    .ic { width: 34px; height: 34px; border-radius: 10px; display: grid; place-items: center; background: var(--surface-sunken); color: var(--accent-ink); flex: none; }
    li.on .ic { background: linear-gradient(135deg, #7E57C2, #BBA5E6); color: #fff; }
    li b { display: block; font-size: 15px; } li small { display: block; font-size: 12.5px; color: var(--ink-secondary); }
    .none { color: var(--ink-secondary); cursor: default; }
    kbd { font: 600 11.5px var(--font); padding: 2px 7px; border-radius: 6px; border: 1px solid var(--line); border-bottom-width: 2px; color: var(--ink-secondary); background: var(--surface-sunken); }
    footer { display: flex; gap: 18px; padding: 10px 16px; border-top: 1px solid var(--line); font-size: 12px; color: var(--ink-tertiary); }
    footer span { display: inline-flex; gap: 4px; align-items: center; }
    @keyframes pop { from { opacity: 0; transform: translateX(-50%) translateY(-10px) scale(.96); } }
  `,
})
export class CommandPalette {
  protected readonly palette = inject(Palette);
  private readonly router = inject(Router);
  private readonly auth = inject(Auth);
  private readonly prefs = inject(Prefs);
  private readonly notes = inject(DesignNotes);
  private readonly field = viewChild<ElementRef<HTMLInputElement>>('field');
  protected readonly query = signal('');
  protected readonly index = signal(0);

  private readonly commands = computed<Command[]>(() => {
    const role = this.auth.role() ?? 'PATIENT';
    const go = (path: string) => () => void this.router.navigateByUrl(path);
    const pages: Command[] = (NAV[role] ?? []).map((n) => ({ label: n.label, hint: n.group ? `Page · ${n.group}` : 'Page', icon: n.icon, words: `${n.label} ${n.keywords ?? ''}`, run: go(n.path) }));
    const actions: Command[] = [
      ...(role === 'PATIENT' ? [
        { label: 'Respirer une minute', hint: 'Exercice guidé · 4-7-8', icon: 'Wind', words: 'respirer respiration calme anxiété', run: go('/app/check-in?respirer=1') },
        { label: 'Écrire dans mon journal', hint: 'Nouvelle entrée', icon: 'PenLine', words: 'écrire journal entrée', run: go('/app/journal?ecrire=1') },
        { label: 'Aide immédiate', hint: 'Numéros d’urgence, sans attendre', icon: 'LifeBuoy', words: 'aide urgence crise danger 190', run: go('/app/safety') },
      ] : []),
      { label: 'Notifications', hint: 'Page', icon: 'Bell', words: 'notifications alertes', run: go('/notifications') },
      { label: 'Mon compte', hint: 'Confidentialité, consentements, données', icon: 'UserRound', words: 'compte profil consentement données confidentialité', run: go('/account') },
      { label: 'Fondements : Gestalt, MCT, MLT', hint: 'Le processeur humain, les lois de la perception', icon: 'BrainCircuit', words: 'gestalt memoire mct mlt cognition perception processeur fitts sensoriel', run: () => void this.router.navigateByUrl('/fondements') },
      { label: this.notes.enabled() ? 'Masquer les notes de conception' : 'Afficher les notes de conception', hint: 'Mode présentation · touche N', icon: 'Lightbulb', words: 'notes conception ergonomie critères', run: () => this.notes.toggle() },
      { label: 'Texte plus grand', hint: 'Confort de lecture', icon: 'ALargeSmall', words: 'texte taille grand lire', run: () => this.prefs.textSize.set(this.prefs.textSize() === 'normal' ? 'large' : this.prefs.textSize() === 'large' ? 'xlarge' : 'normal') },
      { label: this.prefs.theme() === 'dark' ? 'Thème clair' : 'Thème sombre', hint: 'Apparence', icon: 'MoonStar', words: 'thème sombre nuit clair', run: () => this.prefs.theme.set(this.prefs.theme() === 'dark' ? 'light' : 'dark') },
      { label: 'Changer de personnage', hint: 'Démonstration', icon: 'Users', words: 'persona personnage déconnexion changer', run: () => this.auth.logout() },
      { label: 'Recommencer la démonstration', hint: 'Efface ce qui a été saisi dans cet onglet', icon: 'RotateCcw', words: 'reinitialiser remettre zero demo recommencer', run: () => { backend.reset(); location.assign('/sign-in'); } },
    ];
    return [...pages, ...actions];
  });

  protected readonly results = computed(() => {
    const q = fold(this.query().trim());
    if (!q) return this.commands();
    // A label that starts with what was typed beats a label that contains it, which beats a keyword.
    const score = (c: Command) => {
      const label = fold(c.label);
      if (label.startsWith(q) || label.split(/\s+/).some((w) => w.startsWith(q))) return 0;
      if (label.includes(q)) return 1;
      return fold(c.words + ' ' + c.hint).includes(q) ? 2 : 9;
    };
    return this.commands().map((c) => ({ c, s: score(c) })).filter((x) => x.s < 9).sort((a, b) => a.s - b.s).map((x) => x.c);
  });

  @HostListener('document:keydown', ['$event'])
  protected onKey(e: KeyboardEvent): void {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      this.palette.open() ? this.close() : this.show();
    }
  }

  /** Opening from anywhere (shortcut, header button) resets the search and focuses it. */
  private readonly focusOnOpen = effect(() => {
    if (!this.palette.open()) return;
    untracked(() => {
      this.query.set('');
      this.index.set(0);
    });
    setTimeout(() => this.field()?.nativeElement.focus(), 30);
  });

  show(): void {
    this.palette.open.set(true);
  }

  protected close(): void {
    this.palette.open.set(false);
  }

  protected move(step: number, e: Event): void {
    e.preventDefault();
    const n = this.results().length;
    if (n) this.index.set((this.index() + step + n) % n);
  }

  protected choose(c: Command | undefined): void {
    if (!c) return;
    this.close();
    c.run();
  }
}
