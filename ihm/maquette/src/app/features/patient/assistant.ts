import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Api, ApiError, describe } from '../../core/api';
import { date } from '../../core/format';
import type { AiAnswer, AiSettings } from '../../core/models';
import { Prefs } from '../../core/prefs';
import { Toasts } from '../../core/toast';
import { Button } from '../../ui/button';
import { Toggle } from '../../ui/field';
import { Icon } from '../../ui/icon';
import { Reveal } from '../../ui/motion';

interface Exchange {
  question: string;
  answer: AiAnswer;
  /** How many words of the answer are shown so far: the answer is written, not dropped. */
  shown: number;
}

const SUGGESTIONS = [
  'Qu’est-ce qui m’aide à mieux dormir ?',
  'Qu’est-ce qui a changé ces dernières semaines ?',
  'De quoi pourrais-je parler à la prochaine séance ?',
  'Quand est-ce que l’inquiétude monte, d’après mes écrits ?',
];

/**
 * Réfléchir : poser des questions sur ses propres écrits.
 *
 * <p>Trois choses que cet écran refuse de faire, parce que le backend les refuse aussi : présenter
 * l'assistant comme un thérapeute, cacher qu'une réponse vient d'un modèle, et rester muet quand le
 * filtre de sécurité bloque un échange — il le dit, et montre les numéros d'aide à la place. Les
 * réponses citent les entrées dont elles viennent : un assistant qui résume votre vie sans montrer
 * ses sources demande une confiance qu'il n'a pas gagnée.
 */
@Component({
  selector: 'app-assistant',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, Button, Toggle, Icon, Reveal],
  template: `
    <div class="page">
      <header class="page-head" appReveal>
        <div>
          <span class="eyebrow-row">Réfléchir</span>
          <h1>Assistant</h1>
          <p>Posez une question sur vos propres écrits. Rien d’autre n’est lu, et rien n’est conservé.</p>
        </div>
        @if (settings(); as s) {
          <div class="switches" data-note="assistant.settings">
            <label class="sw"><span><b>Index personnel</b><small>pour répondre à vos questions</small></span><app-toggle [checked]="s.personalRag" label="Index personnel" [changed]="ragChanged" /></label>
            <label class="sw"><span><b>Journal intelligent</b><small>émotions et thèmes, pour vous seul·e</small></span><app-toggle [checked]="s.smartJournal" label="Journal intelligent" [changed]="smartChanged" /></label>
          </div>
        }
      </header>

      @if (settings() && !settings()!.personalRag) {
        <section class="off hero" appReveal="1" data-note="assistant.consent">
          <div class="grow stack">
            <h2>L’assistant est désactivé.</h2>
            <p class="muted lead">Il ne s’active qu’avec votre accord, et vous pouvez le couper à tout moment : l’index de vos écrits est alors effacé.</p>
            <ol class="how">
              <li><span>1</span>Vos entrées sont indexées, pour vous seul·e.</li>
              <li><span>2</span>Vous posez une question ; l’assistant cherche dans vos écrits.</li>
              <li><span>3</span>Il répond en citant les entrées utilisées. Jamais de diagnostic.</li>
            </ol>
            <div class="row"><app-button variant="primary" icon="Sparkles" [busy]="saving()" (click)="enable()">Activer l’assistant</app-button></div>
          </div>
          <div class="orb-art" aria-hidden="true"><span class="o1"></span><span class="o2"></span><span class="o3"><app-icon name="Sparkles" [size]="34" /></span></div>
        </section>
      } @else {
        <section class="chat">
          @if (!history().length && !asking()) {
            <div class="welcome" appReveal="1">
              <div class="spark"><app-icon name="Sparkles" [size]="28" /></div>
              <h2>Que voulez-vous comprendre ?</h2>
              <p class="muted">Quelques idées pour commencer :</p>
              <div class="sugg" data-note="assistant.suggestions">
                @for (q of suggestions; track q; let i = $index) {
                  <button type="button" [style.--i]="i" (click)="question = q; ask()"><app-icon name="CornerDownRight" [size]="15" />{{ q }}</button>
                }
              </div>
            </div>
          }

          <div class="thread">
            @for (x of history(); track $index; let i = $index) {
              <div class="asked"><p>{{ x.question }}</p></div>
              @if (x.answer.blocked) {
                <article class="answer blocked" data-note="assistant.blocked">
                  <div class="b-head"><span class="lifebuoy"><app-icon name="LifeBuoy" [size]="22" /></span><div><p class="strong">Je ne vais pas répondre à celle-ci.</p><p class="small">Ce que vous écrivez laisse penser que c’est difficile en ce moment. Une réponse automatique n’est pas ce qu’il faut — une personne, si.</p></div></div>
                  <div class="crisis">
                    @for (r of x.answer.resources; track r.contact) {
                      <a class="call" [href]="tel(r.contact)"><span class="num">{{ r.contact }}</span><span class="small">{{ r.name }}</span>@if (!r.verified) { <span class="caption">Numéro d’exemple</span> }</a>
                    }
                  </div>
                  <div class="row wrap">
                    <app-button size="sm" variant="primary" icon="MessageCircle" routerLink="/app/messages">Écrire à mon thérapeute</app-button>
                    <app-button size="sm" variant="secondary" icon="Wind" routerLink="/app/check-in" [queryParams]="{ respirer: 1 }">Respirer une minute</app-button>
                  </div>
                  <p class="caption">La messagerie avec votre thérapeute n’est jamais bloquée.</p>
                </article>
              } @else {
                <article class="answer">
                  <span class="ai-tag"><app-icon name="Sparkles" [size]="13" /> Réponse générée</span>
                  <p class="text">{{ words(x).join(' ') }}@if (x.shown < total(x)) {<span class="caret"></span>}</p>
                  @if (x.shown >= total(x)) {
                    <div class="cites" data-note="assistant.citations">
                      @if (x.answer.citations.length) {
                        <span class="caption">D’après :</span>
                        @for (c of x.answer.citations; track c.sourceId; let j = $index) {
                          <a class="cite" routerLink="/app/journal" [style.--i]="j"><app-icon name="NotebookPen" [size]="13" />{{ c.title || 'Sans titre' }}<span class="caption">· {{ date(c.createdAt) }}</span></a>
                        }
                      } @else {
                        <span class="caption">Aucune entrée ne correspond à cette question.</span>
                      }
                    </div>
                    <p class="disclaimer"><app-icon name="Info" [size]="13" /> {{ x.answer.disclaimer }}</p>
                  }
                </article>
              }
            }
            @if (asking()) {
              <div class="asked"><p>{{ pending() }}</p></div>
              <article class="answer thinking" aria-label="L’assistant réfléchit">
                <span class="ai-tag"><app-icon name="Sparkles" [size]="13" /> Lecture de vos entrées…</span>
                <i></i><i></i><i style="width: 60%"></i>
              </article>
            }
          </div>

          <div class="composer">
            <div class="box">
              <app-icon name="Sparkles" [size]="18" />
              <textarea name="q" [(ngModel)]="question" rows="1" (keydown.enter)="onEnter($event)" placeholder="Par exemple : qu’est-ce qui m’apaise, d’après mon journal ?" aria-label="Votre question"></textarea>
              <app-button variant="primary" icon="ArrowUp" [busy]="asking()" [disabled]="!question.trim()" (click)="ask()">Demander</app-button>
            </div>
            <p class="caption center">L’assistant peut se tromper. Il ne pose jamais de diagnostic et ne remplace pas votre thérapeute.</p>
          </div>
        </section>
      }
    </div>
  `,
  styles: `
    .switches { display: grid; gap: 8px; }
    .sw { display: flex; align-items: center; gap: 14px; justify-content: space-between; padding: 8px 10px 8px 14px; border-radius: 14px; background: var(--surface); border: 1px solid var(--line); cursor: pointer; }
    .sw span { display: grid; }
    .sw b { font-size: 13.5px; }
    .sw small { font-size: 12px; color: var(--ink-tertiary); }
    .off { display: flex; align-items: center; gap: var(--s-8); padding: var(--s-10); }
    .how { display: grid; gap: 10px; margin: 6px 0 10px; }
    .how li { display: flex; gap: 12px; align-items: center; }
    .how span { width: 28px; height: 28px; border-radius: 50%; display: grid; place-items: center; background: var(--surface); color: var(--accent-ink); font-weight: 700; box-shadow: var(--shadow-sm); }
    .orb-art { position: relative; width: 220px; height: 220px; flex: none; }
    .orb-art span { position: absolute; border-radius: 50%; inset: 0; margin: auto; }
    .o1 { width: 220px; height: 220px; border: 2px dashed var(--accent-line); animation: spin 30s linear infinite; }
    .o2 { width: 150px; height: 150px; background: radial-gradient(circle, color-mix(in srgb, var(--accent) 25%, transparent), transparent 70%); animation: breathe 4s ease-in-out infinite; }
    .o3 { width: 84px; height: 84px; background: var(--grad); color: #fff; display: grid; place-items: center; box-shadow: var(--shadow-glow); }

    .chat { max-width: 860px; margin: 0 auto; display: flex; flex-direction: column; min-height: calc(100vh - 290px); }
    .welcome { display: grid; justify-items: center; text-align: center; gap: 8px; padding: var(--s-8) 0; }
    .spark { width: 64px; height: 64px; border-radius: 22px; background: var(--grad); color: #fff; display: grid; place-items: center; box-shadow: var(--shadow-glow); animation: float-y 3.4s ease-in-out infinite; margin-bottom: 6px; }
    .sugg { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-top: var(--s-4); width: 100%; }
    .sugg button { display: flex; align-items: center; gap: 10px; text-align: left; padding: 14px 16px; border-radius: 16px; border: 1px solid var(--line); background: var(--surface); cursor: pointer; font-size: 14.5px; color: var(--ink); box-shadow: var(--shadow-sm); transition: all .3s var(--ease-out); animation: rise .5s var(--ease-out) calc(.2s + var(--i) * 80ms) both; }
    .sugg button:hover { border-color: var(--accent); transform: translateY(-2px); box-shadow: var(--shadow-md); }
    .sugg app-icon { color: var(--accent); flex: none; }
    .thread { flex: 1; display: flex; flex-direction: column; gap: var(--s-4); padding-bottom: var(--s-6); }
    .asked { align-self: flex-end; max-width: 75%; }
    .asked p { padding: 12px 16px; border-radius: 20px 20px 6px 20px; background: var(--grad); color: #fff; animation: msg .45s var(--ease-spring) both; }
    @keyframes msg { from { opacity: 0; transform: translateY(10px) scale(.92); } }
    .answer { position: relative; padding: var(--s-5) var(--s-6); border-radius: 6px 22px 22px 22px; background: var(--surface); border: 1px solid var(--line); box-shadow: var(--shadow-sm); animation: msg .5s var(--ease-out) both; max-width: 92%; }
    .ai-tag { display: inline-flex; align-items: center; gap: 5px; font-size: 11.5px; font-weight: 700; color: var(--accent-ink); background: var(--accent-tint); padding: 3px 9px; border-radius: 999px; margin-bottom: 10px; }
    .text { font-size: 16px; line-height: 1.75; }
    .caret { display: inline-block; width: 8px; height: 18px; margin-left: 3px; vertical-align: -3px; border-radius: 2px; background: var(--accent); animation: blink 1s steps(2) infinite; }
    @keyframes blink { 50% { opacity: 0; } }
    .cites { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-top: var(--s-4); }
    .cite { display: inline-flex; align-items: center; gap: 6px; padding: 6px 12px; border-radius: 999px; background: var(--bg-sunken); border: 1px solid var(--line); color: var(--ink); font-size: 13px; font-weight: 600; text-decoration: none !important; animation: rise .4s var(--ease-out) calc(var(--i) * 90ms) both; transition: border-color var(--fast), background var(--fast); }
    .cite:hover { border-color: var(--accent); background: var(--accent-wash); }
    .disclaimer { display: flex; gap: 6px; align-items: flex-start; margin-top: var(--s-3); font-size: 12px; color: var(--ink-tertiary); }
    .thinking { display: grid; gap: 10px; width: 70%; }
    .thinking i { height: 12px; border-radius: 6px; background: linear-gradient(100deg, var(--surface-sunken) 30%, var(--accent-tint) 50%, var(--surface-sunken) 70%); background-size: 200% 100%; animation: shimmer 1.2s linear infinite; }
    .blocked { border: 1.5px solid #ffc2cf; background: linear-gradient(160deg, #fff4f6, var(--surface)); display: grid; gap: var(--s-4); }
    :host-context([data-theme='dark']) .blocked { background: var(--critical-tint); border-color: #5a2a36; }
    .b-head { display: flex; gap: 12px; align-items: flex-start; }
    .lifebuoy { width: 44px; height: 44px; border-radius: 50%; display: grid; place-items: center; background: var(--rose); color: #fff; flex: none; animation: breathe 2.6s ease-in-out infinite; }
    .crisis { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 8px; }
    .call { display: grid; gap: 2px; padding: 12px 14px; border-radius: 16px; background: var(--surface); border: 1px solid var(--line); color: var(--ink); text-decoration: none !important; transition: transform .3s var(--ease-spring), border-color var(--fast); }
    .call:hover { transform: translateY(-2px); border-color: var(--critical); }
    .num { font-size: 24px; font-weight: 800; color: var(--critical-ink); letter-spacing: -0.02em; }
    .composer { position: sticky; bottom: 0; padding: var(--s-4) 0 var(--s-2); background: linear-gradient(transparent, var(--bg-sunken) 30%); }
    .box { display: flex; align-items: center; gap: 10px; padding: 8px 8px 8px 18px; border-radius: 22px; background: var(--surface); border: 1.5px solid var(--line-strong); box-shadow: var(--shadow-md); color: var(--accent); transition: border-color var(--base), box-shadow var(--base); }
    .box:focus-within { border-color: var(--accent); box-shadow: 0 0 0 5px color-mix(in srgb, var(--accent) 14%, transparent), var(--shadow-md); }
    .box textarea { flex: 1; border: 0; background: none; resize: none; padding: 10px 0; color: var(--ink); max-height: 140px; }
    .box textarea:focus { outline: none; }
    .composer .caption { margin-top: 8px; }
    @media (max-width: 760px) { .sugg { grid-template-columns: 1fr; } .off { flex-direction: column; } .answer { max-width: 100%; } }
  `,
})
export class Assistant {
  private readonly api = inject(Api);
  private readonly toasts = inject(Toasts);
  private readonly prefs = inject(Prefs);
  private readonly host = inject(ElementRef).nativeElement as HTMLElement;

  protected readonly date = date;
  protected readonly suggestions = SUGGESTIONS;
  protected readonly history = signal<Exchange[]>([]);
  protected readonly asking = signal(false);
  protected readonly pending = signal('');
  protected readonly saving = signal(false);
  protected readonly settings = signal<AiSettings | null>(null);
  protected question = '';
  private timer = 0;

  protected readonly ragChanged = (value: boolean) => this.update({ personalRag: value });
  protected readonly smartChanged = (value: boolean) => this.update({ smartJournal: value });

  constructor() {
    this.api.get<AiSettings>('/ai/settings').subscribe({ next: (s) => this.settings.set(s), error: () => {} });
    inject(DestroyRef).onDestroy(() => clearInterval(this.timer));
  }

  protected tel(contact: string): string {
    return 'tel:' + contact.replace(/[^\d+]/g, '');
  }

  protected total(x: Exchange): number {
    return (x.answer.answer ?? '').split(/\s+/).length;
  }

  protected words(x: Exchange): string[] {
    return (x.answer.answer ?? '').split(/\s+/).slice(0, x.shown);
  }

  protected onEnter(event: Event): void {
    if ((event as KeyboardEvent).shiftKey) return;
    event.preventDefault();
    this.ask();
  }

  protected ask(): void {
    const question = this.question.trim();
    if (!question || this.asking()) return;
    this.asking.set(true);
    this.pending.set(question);
    this.question = '';
    this.scrollDown();
    this.api.post<AiAnswer>('/ai/ask', { question, language: 'fr' }).subscribe({
      next: (answer) => {
        // A short pause: retrieval takes a moment in the real system, and the shimmer says so.
        setTimeout(() => {
          this.asking.set(false);
          const words = (answer.answer ?? '').split(/\s+/).length;
          this.history.update((list) => [...list, { question, answer, shown: this.prefs.reduced() ? words : 0 }]);
          this.typeOut();
        }, 900);
      },
      error: (e) => {
        this.asking.set(false);
        this.question = question;
        // Consent and budget failures deserve their own words rather than a generic message.
        if (e instanceof ApiError && e.code === 'consent-required') this.toasts.error('L’assistant a besoin de votre accord : activez-le en haut de la page.');
        else if (e instanceof ApiError && e.code === 'ai-budget-exhausted') this.toasts.error('Le nombre de questions du jour est atteint. Il se renouvelle demain.');
        else if (e instanceof ApiError && e.status === 503) this.toasts.error('L’assistant est indisponible pour le moment. Le reste de l’application fonctionne.');
        else this.toasts.error(describe(e));
      },
    });
  }

  /** Reveals the newest answer a few words at a time. */
  private typeOut(): void {
    clearInterval(this.timer);
    this.timer = window.setInterval(() => {
      const list = this.history();
      const last = list.at(-1);
      if (!last || last.shown >= this.total(last)) {
        clearInterval(this.timer);
        this.scrollDown();
        return;
      }
      this.history.set([...list.slice(0, -1), { ...last, shown: last.shown + 2 }]);
      this.scrollDown();
    }, 55);
  }

  private scrollDown(): void {
    queueMicrotask(() => this.host.querySelector('.composer')?.scrollIntoView({ block: 'end' }));
  }

  protected enable(): void {
    this.saving.set(true);
    this.update({ personalRag: true });
  }

  private update(change: Partial<AiSettings>): void {
    this.api.put<AiSettings>('/ai/settings', { ...this.settings(), ...change }).subscribe({
      next: (s) => {
        this.settings.set(s);
        this.saving.set(false);
        if (change.personalRag === false) this.toasts.info('Assistant désactivé. L’index de vos écrits est effacé.');
        if (change.personalRag === true) this.toasts.success('Assistant activé. Il ne lit que vos propres écrits.');
      },
      error: (e) => {
        this.saving.set(false);
        this.toasts.error(describe(e));
      },
    });
  }
}
