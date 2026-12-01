import { Injectable, effect, signal } from '@angular/core';

export type TextSize = 'normal' | 'large' | 'xlarge';
export type Motion = 'system' | 'reduced' | 'full';
export type Theme = 'light' | 'dark' | 'contrast';

const KEY = 'maquette.prefs';

/**
 * Adaptabilité (Bastien & Scapin) : chaque personne règle l'interface à ses besoins.
 *
 * <p>Taille du texte, animations et thème — appliqués à la racine du document, donc à tout l'écran
 * d'un coup. Par défaut, les animations suivent le réglage « réduire les animations » du système :
 * une personne sensible au mouvement n'a rien à faire pour être respectée.
 */
@Injectable({ providedIn: 'root' })
export class Prefs {
  readonly textSize = signal<TextSize>('normal');
  readonly motion = signal<Motion>('system');
  readonly theme = signal<Theme>('light');

  private readonly systemReduced = signal(matchMedia('(prefers-reduced-motion: reduce)').matches);

  constructor() {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}');
      if (saved.textSize) this.textSize.set(saved.textSize);
      if (saved.motion) this.motion.set(saved.motion);
      if (saved.theme) this.theme.set(saved.theme);
    } catch {
      /* first visit */
    }
    matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', (e) => this.systemReduced.set(e.matches));

    effect(() => {
      const root = document.documentElement;
      root.dataset['text'] = this.textSize();
      root.dataset['theme'] = this.theme();
      root.dataset['motion'] = this.reduced() ? 'reduced' : 'full';
      try {
        localStorage.setItem(KEY, JSON.stringify({ textSize: this.textSize(), motion: this.motion(), theme: this.theme() }));
      } catch {
        /* private window */
      }
    });
  }

  /** Whether animations should be kept to the strict minimum right now. */
  reduced(): boolean {
    return this.motion() === 'reduced' || (this.motion() === 'system' && this.systemReduced());
  }
}
