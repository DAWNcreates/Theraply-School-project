import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ApiError, Api, describe } from '../../core/api';
import { date, humanise } from '../../core/format';
import { Toasts } from '../../core/toast';
import type { AiAnswer, AiSettings } from '../../core/models';
import { Button } from '../../ui/button';
import { Toggle } from '../../ui/field';
import { Card, Empty } from '../../ui/surfaces';
import { Icon } from '../../ui/icon';

interface Exchange {
  question: string;
  answer: AiAnswer;
}

/**
 * Reflect: asking questions about your own writing.
 *
 * <p>Three things this screen refuses to do, because the backend refuses them too and pretending
 * otherwise would be the dishonest part: it does not present the assistant as a therapist, it
 * never hides that an answer came from a model, and when the safety pipeline blocks an exchange
 * it says so and shows the crisis resources instead of silently returning nothing.
 *
 * <p>Answers cite the entries they came from. An assistant that summarises your life without
 * showing its sources is asking to be believed on trust it has not earned.
 */
@Component({
  selector: 'app-assistant',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, Button, Toggle, Card, Empty, Icon],
  template: `
    <div class="page">
      <div class="page-head">
        <div>
          <h1>Reflect</h1>
          <p>Ask about your own entries. Nothing else is read, and nothing is stored.</p>
        </div>
      </div>

      @if (settings() && !settings()!.personalRag) {
        <app-card accent>
          <app-empty
            icon="Sparkles"
            title="This is switched off"
            hint="Turn on the personal index to ask questions about your own writing. Your entries are only ever read for your own questions."
          >
            <app-button variant="primary" [busy]="saving()" (click)="enable()">
              Turn it on
            </app-button>
          </app-empty>
        </app-card>
      } @else {
        <div class="layout">
          <div>
            <div class="stack-lg">
              @for (exchange of history(); track $index) {
                <div class="exchange">
                  <div class="asked">
                    <span class="avatar">You</span>
                    <p>{{ exchange.question }}</p>
                  </div>

                  <app-card [accent]="exchange.answer.blocked">
                    @if (exchange.answer.blocked) {
                      <div class="row" style="align-items: flex-start; gap: var(--s-3)">
                        <app-icon name="LifeBuoy" [size]="20" />
                        <div>
                          <p class="strong">I'm not going to answer that one.</p>
                          <p class="small muted" style="margin-top: var(--s-1)">
                            Something in this exchange suggests you might be having a hard time, and
                            an automated answer is not the right thing here. If you need someone,
                            these are reachable now:
                          </p>
                          <ul class="resources">
                            @for (resource of exchange.answer.resources; track resource.contact) {
                              <li>
                                <span class="strong small">{{ resource.name }}</span>
                                <span class="contact">{{ resource.contact }}</span>
                                @if (!resource.verified) {
                                  <span class="caption">Unverified placeholder</span>
                                }
                              </li>
                            }
                          </ul>
                          <p class="caption" style="margin-top: var(--s-3)">
                            Your therapist can still be messaged, and messages are never blocked.
                          </p>
                          <app-button
                            size="sm"
                            variant="tinted"
                            icon="MessageCircle"
                            routerLink="/app/messages"
                            style="margin-top: var(--s-2)"
                          >
                            Message my therapist
                          </app-button>
                        </div>
                      </div>
                    } @else {
                      <p class="answer">{{ exchange.answer.answer }}</p>

                      @if (exchange.answer.citations.length) {
                        <div class="citations">
                          <p class="eyebrow">Drawn from</p>
                          @for (citation of exchange.answer.citations; track citation.sourceId) {
                            <a class="citation" routerLink="/app/journal">
                              <app-icon name="NotebookPen" [size]="14" />
                              <span class="small">{{ citation.title || 'Untitled entry' }}</span>
                              <span class="caption">{{ date(citation.createdAt) }}</span>
                            </a>
                          }
                        </div>
                      } @else {
                        <p class="caption" style="margin-top: var(--s-3)">
                          No entries matched this question.
                        </p>
                      }

                      <p class="disclaimer">
                        <app-icon name="Info" [size]="13" />
                        Written by an automated assistant. For reflection, not diagnosis or advice.
                      </p>
                    }
                  </app-card>
                </div>
              }

              @if (!history().length) {
                <app-card>
                  <app-empty
                    icon="Sparkles"
                    title="Ask something about your own writing"
                    hint="For example: what has helped me sleep recently, or what keeps coming up when I write about work."
                  />
                </app-card>
              }
            </div>

            <div class="composer">
              <textarea
                [(ngModel)]="question"
                name="question"
                rows="2"
                placeholder="What would you like to look back on?"
                (keydown.enter)="onEnter($event)"
              ></textarea>
              <app-button
                variant="primary"
                icon="ArrowUp"
                [busy]="asking()"
                [disabled]="!question.trim()"
                (click)="ask()"
              ></app-button>
            </div>
            <p class="caption center" style="margin-top: var(--s-2)">
              Questions and answers are not saved. Closing this page clears the conversation.
            </p>
          </div>

          <div class="stack">
            <app-card>
              <p class="eyebrow">How this works</p>
              <ul class="explains">
                <li>
                  <app-icon name="Search" [size]="15" />
                  Your question is matched against your own entries only.
                </li>
                <li>
                  <app-icon name="Quote" [size]="15" />
                  The answer must come from those entries, and cites them.
                </li>
                <li>
                  <app-icon name="ShieldCheck" [size]="15" />
                  Both the question and the answer pass a safety check.
                </li>
                <li>
                  <app-icon name="EyeOff" [size]="15" />
                  Your therapist's private notes are never part of this.
                </li>
              </ul>
            </app-card>

            @if (settings(); as current) {
              <app-card>
                <div class="row-between">
                  <div class="grow">
                    <p class="strong small">Personal index</p>
                    <p class="caption">
                      Turning this off stops new entries being indexed and disables this page.
                    </p>
                  </div>
                  <app-toggle
                    [checked]="current.personalRag"
                    label="Personal index"
                    [changed]="ragChanged"
                  />
                </div>
              </app-card>
            }
          </div>
        </div>
      }
    </div>
  `,
  styles: `
    .layout {
      display: grid;
      grid-template-columns: 1fr 300px;
      gap: var(--s-5);
      align-items: start;
    }
    @media (max-width: 960px) {
      .layout {
        grid-template-columns: 1fr;
      }
    }
    .exchange {
      display: flex;
      flex-direction: column;
      gap: var(--s-3);
    }
    .asked {
      display: flex;
      align-items: flex-start;
      gap: var(--s-3);
      align-self: flex-end;
      max-width: 80%;
    }
    .asked p {
      background: var(--accent);
      color: #fff;
      padding: var(--s-3) var(--s-4);
      border-radius: var(--r-lg);
    }
    .avatar {
      display: none;
    }
    .answer {
      white-space: pre-wrap;
      line-height: 1.65;
    }
    .citations {
      margin-top: var(--s-4);
      padding-top: var(--s-4);
      border-top: 1px solid var(--line);
      display: flex;
      flex-direction: column;
      gap: var(--s-2);
    }
    .citation {
      display: flex;
      align-items: center;
      gap: var(--s-2);
      padding: var(--s-2) var(--s-3);
      border-radius: var(--r-sm);
      background: var(--bg-sunken);
      color: var(--ink);
      text-decoration: none;
    }
    .citation:hover {
      background: var(--accent-tint);
      text-decoration: none;
    }
    .citation .caption {
      margin-left: auto;
    }
    .disclaimer {
      display: flex;
      align-items: center;
      gap: var(--s-2);
      margin-top: var(--s-4);
      font-size: var(--t-caption);
      color: var(--ink-tertiary);
    }
    .resources {
      display: flex;
      flex-direction: column;
      gap: var(--s-2);
      margin-top: var(--s-3);
    }
    .resources li {
      display: flex;
      flex-direction: column;
      padding: var(--s-2) var(--s-3);
      background: var(--surface);
      border-radius: var(--r-sm);
      border: 1px solid var(--line);
    }
    .contact {
      font-weight: 600;
    }
    .composer {
      display: flex;
      align-items: flex-end;
      gap: var(--s-3);
      margin-top: var(--s-6);
      padding: var(--s-3);
      background: var(--surface);
      border: 1px solid var(--line);
      border-radius: var(--r-xl);
      box-shadow: var(--shadow-sm);
    }
    .composer textarea {
      flex: 1;
      border: 0;
      resize: none;
      outline: none;
      font-family: inherit;
      font-size: var(--t-body);
      padding: var(--s-2);
      max-height: 160px;
    }
    .explains {
      display: flex;
      flex-direction: column;
      gap: var(--s-3);
      margin-top: var(--s-3);
    }
    .explains li {
      display: flex;
      align-items: flex-start;
      gap: var(--s-2);
      font-size: var(--t-small);
      color: var(--ink-secondary);
    }
    .explains app-icon {
      color: var(--accent);
      margin-top: 2px;
    }
  `,
})
export class Assistant {
  private readonly api = inject(Api);
  private readonly toasts = inject(Toasts);

  protected readonly date = date;
  protected readonly humanise = humanise;

  protected readonly history = signal<Exchange[]>([]);
  protected readonly asking = signal(false);
  protected readonly saving = signal(false);
  protected readonly settings = signal<AiSettings | null>(null);
  protected question = '';

  protected readonly ragChanged = (value: boolean) => this.update({ personalRag: value });

  constructor() {
    this.api.get<AiSettings>('/ai/settings').subscribe({
      next: (settings) => this.settings.set(settings),
      error: () => {},
    });
  }

  protected onEnter(event: Event): void {
    const keyboard = event as KeyboardEvent;
    if (keyboard.shiftKey) {
      return;
    }
    event.preventDefault();
    this.ask();
  }

  protected ask(): void {
    const question = this.question.trim();
    if (!question || this.asking()) {
      return;
    }
    this.asking.set(true);
    this.api.post<AiAnswer>('/ai/ask', { question, language: 'en' }).subscribe({
      next: (answer) => {
        this.asking.set(false);
        this.question = '';
        this.history.update((list) => [...list, { question, answer }]);
      },
      error: (e) => {
        this.asking.set(false);
        // Consent and budget failures deserve their own words rather than a generic message.
        if (e instanceof ApiError && e.code === 'consent-required') {
          this.toasts.error('AI features need your consent first — you can grant it in Account.');
        } else if (e instanceof ApiError && e.code === 'ai-budget-exhausted') {
          this.toasts.error("That's today's allowance used up. It resets tomorrow.");
        } else if (e instanceof ApiError && e.status === 503) {
          this.toasts.error('The assistant is unavailable right now. Nothing else is affected.');
        } else {
          this.toasts.error(describe(e));
        }
      },
    });
  }

  protected enable(): void {
    this.saving.set(true);
    this.update({ personalRag: true });
  }

  private update(change: Partial<AiSettings>): void {
    this.api.put<AiSettings>('/ai/settings', change).subscribe({
      next: (settings) => {
        this.settings.set(settings);
        this.saving.set(false);
      },
      error: (e) => {
        this.saving.set(false);
        this.toasts.error(describe(e));
      },
    });
  }
}
