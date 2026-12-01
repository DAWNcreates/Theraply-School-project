import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { Prefs } from './core/prefs';
import { Toaster } from './core/toast';
import { CommandPalette } from './ui/command-palette';
import { DesignNotesOverlay } from './ui/design-notes';

@Component({
  selector: 'app-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterOutlet, Toaster, CommandPalette, DesignNotesOverlay],
  template: `
    <router-outlet />
    <app-toaster />
    <app-command-palette />
    <app-design-notes />
  `,
})
export class App {
  // Applies the comfort settings (text size, theme, motion) before the first screen paints.
  private readonly prefs = inject(Prefs);
}
