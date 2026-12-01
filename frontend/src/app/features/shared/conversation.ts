import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { Api, describe } from '../../core/api';
import { Auth } from '../../core/auth';
import { ago, initials, patientLabel, time } from '../../core/format';
import type { Conversation, Message, MessagePage } from '../../core/models';
import { Realtime } from '../../core/realtime';
import { Toasts } from '../../core/toast';
import { Button } from '../../ui/button';
import { Badge, Empty } from '../../ui/surfaces';
import { Icon } from '../../ui/icon';

/**
 * Messaging, for both sides of the conversation.
 *
 * <p>One component serves the patient and the therapist because the conversation is the same
 * object with the same rules; only the name at the top differs. Delivery is live over the socket,
 * sending is a REST call with a client-generated id — which is what makes a retry safe, since the
 * backend treats a repeated id as the same message rather than a second one.
 *
 * <p>Message bodies are stored as plain text by the backend (a recorded decision, ADR-0003), so
 * this view does not claim any encryption it does not have.
 */
@Component({
  selector: 'app-conversation',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, Button, Badge, Empty, Icon],
  template: `
    <div class="messages">
      <!-- conversation list: only shown when there is a choice to make -->
      @if (conversations().length > 1) {
        <aside class="list">
          @for (conversation of conversations(); track conversation.conversationId) {
            <button
              type="button"
              class="item"
              [class.on]="conversation.conversationId === selectedId()"
              (click)="select(conversation.conversationId)"
            >
              <span class="avatar">{{ initials(nameFor(conversation)) }}</span>
              <span class="detail">
                <span class="truncate strong small">{{ nameFor(conversation) }}</span>
                <span class="caption">{{ ago(conversation.lastMessageAt) }}</span>
              </span>
              @if (conversation.unreadCount) {
                <span class="count">{{ conversation.unreadCount }}</span>
              }
            </button>
          }
        </aside>
      }

      <section class="thread">
        @if (!selectedId()) {
          <app-empty
            icon="MessageCircle"
            title="No conversations yet"
            hint="A conversation opens automatically once you and a therapist are working together."
          />
        } @else {
          <header>
            <div class="grow">
              <p class="strong">{{ nameFor(selected()!) }}</p>
              <p class="caption">
                @if (realtime.connected()) {
                  <span class="live"></span> Connected
                } @else {
                  Reconnecting…
                }
              </p>
            </div>
            @if (selected()?.status === 'READ_ONLY') {
              <app-badge tone="neutral">Read only</app-badge>
            }
            <div class="search">
              <app-icon name="Search" [size]="16" />
              <input
                [(ngModel)]="query"
                name="q"
                placeholder="Search this conversation"
                (keyup.enter)="search()"
              />
              @if (searching()) {
                <app-button size="sm" variant="quiet" icon="X" (click)="clearSearch()"></app-button>
              }
            </div>
          </header>

          <div class="scroll" #scroll>
            @if (searching()) {
              <p class="caption center" style="padding: var(--s-3)">
                {{ results().length }} matching messages
                @if (truncated()) {
                  (showing the first {{ results().length }})
                }
              </p>
              @for (message of results(); track message.messageId) {
                <div class="bubble" [class.mine]="isMine(message)">
                  <p>{{ message.body }}</p>
                  <span class="stamp">{{ time(message.sentAt) }}</span>
                </div>
              }
            } @else {
              @if (hasMore()) {
                <div class="center" style="padding: var(--s-3)">
                  <app-button size="sm" variant="quiet" [busy]="loadingMore()" (click)="loadMore()">
                    Load earlier messages
                  </app-button>
                </div>
              }
              @for (message of messages(); track message.messageId) {
                <div class="bubble" [class.mine]="isMine(message)">
                  @if (message.type === 'ATTACHMENT') {
                    <a class="attachment" [href]="attachmentUrl(message)" target="_blank" rel="noopener">
                      <app-icon name="Paperclip" [size]="15" />
                      Attachment
                    </a>
                  } @else if (message.body) {
                    <p>{{ message.body }}</p>
                  } @else {
                    <p class="removed">This message was removed.</p>
                  }
                  <span class="stamp">
                    {{ time(message.sentAt) }}
                    @if (isMine(message) && message.readAt) {
                      · Read
                    }
                  </span>
                </div>
              }
              @if (!messages().length) {
                <app-empty
                  icon="MessageCircle"
                  title="No messages yet"
                  hint="Say whatever you need to. Messages are never blocked."
                />
              }
            }
          </div>

          @if (selected()?.status !== 'READ_ONLY') {
            <footer>
              <textarea
                [(ngModel)]="draft"
                name="draft"
                rows="1"
                placeholder="Write a message"
                (keydown.enter)="onEnter($event)"
              ></textarea>
              <app-button
                variant="primary"
                icon="Send"
                [busy]="sending()"
                [disabled]="!draft.trim()"
                (click)="send()"
              ></app-button>
            </footer>
          } @else {
            <footer class="closed">
              <app-icon name="Lock" [size]="16" />
              <span class="small muted">
                This conversation is read only — the care relationship has ended.
              </span>
            </footer>
          }
        }
      </section>
    </div>
  `,
  styles: `
    .messages {
      display: grid;
      grid-template-columns: auto 1fr;
      height: calc(100vh - 56px);
    }
    .list {
      width: 264px;
      border-right: 1px solid var(--line);
      background: var(--surface);
      overflow-y: auto;
      padding: var(--s-3);
    }
    .item {
      width: 100%;
      display: flex;
      align-items: center;
      gap: var(--s-3);
      padding: var(--s-3);
      border: 0;
      border-radius: var(--r-md);
      background: none;
      cursor: pointer;
      text-align: left;
    }
    .item:hover {
      background: var(--surface-hover);
    }
    .item.on {
      background: var(--accent-tint);
    }
    .avatar {
      width: 34px;
      height: 34px;
      border-radius: 50%;
      background: var(--surface-sunken);
      color: var(--ink-secondary);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-size: var(--t-small);
      font-weight: 600;
      flex: none;
    }
    .item.on .avatar {
      background: var(--accent);
      color: #fff;
    }
    .detail {
      display: flex;
      flex-direction: column;
      min-width: 0;
      flex: 1;
    }
    .count {
      min-width: 20px;
      height: 20px;
      border-radius: var(--r-pill);
      background: var(--accent);
      color: #fff;
      font-size: 11px;
      font-weight: 700;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      padding: 0 6px;
    }

    .thread {
      display: flex;
      flex-direction: column;
      min-width: 0;
      background: var(--bg-sunken);
    }
    header {
      display: flex;
      align-items: center;
      gap: var(--s-3);
      padding: var(--s-3) var(--s-5);
      background: var(--surface);
      border-bottom: 1px solid var(--line);
    }
    .live {
      display: inline-block;
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: var(--positive);
      margin-right: 4px;
    }
    .search {
      display: flex;
      align-items: center;
      gap: var(--s-2);
      padding: 0 var(--s-3);
      height: 34px;
      border: 1px solid var(--line-strong);
      border-radius: var(--r-pill);
      color: var(--ink-tertiary);
      background: var(--bg-sunken);
    }
    .search input {
      border: 0;
      background: none;
      outline: none;
      width: 180px;
      font-size: var(--t-small);
    }

    .scroll {
      flex: 1;
      overflow-y: auto;
      padding: var(--s-5);
      display: flex;
      flex-direction: column;
      gap: var(--s-2);
    }
    .bubble {
      max-width: min(560px, 76%);
      padding: var(--s-3) var(--s-4);
      border-radius: var(--r-lg);
      background: var(--surface);
      border: 1px solid var(--line);
      align-self: flex-start;
      animation: rise var(--fast) var(--ease) both;
    }
    .bubble.mine {
      align-self: flex-end;
      background: var(--accent);
      border-color: transparent;
      color: #fff;
    }
    .bubble p {
      white-space: pre-wrap;
      line-height: 1.55;
    }
    .removed {
      font-style: italic;
      opacity: 0.6;
    }
    .stamp {
      display: block;
      margin-top: var(--s-1);
      font-size: 11px;
      color: var(--ink-tertiary);
    }
    .bubble.mine .stamp {
      color: rgba(255, 255, 255, 0.75);
    }
    .attachment {
      display: inline-flex;
      align-items: center;
      gap: var(--s-2);
      color: inherit;
      text-decoration: underline;
    }

    footer {
      display: flex;
      align-items: flex-end;
      gap: var(--s-3);
      padding: var(--s-4) var(--s-5);
      background: var(--surface);
      border-top: 1px solid var(--line);
    }
    footer textarea {
      flex: 1;
      resize: none;
      max-height: 140px;
      border: 1px solid var(--line-strong);
      border-radius: var(--r-lg);
      padding: var(--s-3) var(--s-4);
      font-family: inherit;
      font-size: var(--t-body);
      line-height: 1.5;
    }
    footer textarea:focus {
      outline: none;
      border-color: var(--accent);
      box-shadow: var(--ring);
    }
    footer.closed {
      align-items: center;
      gap: var(--s-2);
      color: var(--ink-tertiary);
    }

    @media (max-width: 760px) {
      .messages {
        grid-template-columns: 1fr;
      }
      .list {
        display: none;
      }
    }
  `,
})
export class ConversationPage implements OnDestroy {
  private readonly api = inject(Api);
  private readonly auth = inject(Auth);
  private readonly route = inject(ActivatedRoute);
  private readonly toasts = inject(Toasts);
  protected readonly realtime = inject(Realtime);

  protected readonly initials = initials;
  protected readonly time = time;
  protected readonly ago = ago;

  private readonly scroll = viewChild<ElementRef<HTMLElement>>('scroll');

  protected readonly conversations = signal<Conversation[]>([]);
  protected readonly selectedId = signal<string | null>(null);
  protected readonly messages = signal<Message[]>([]);
  protected readonly hasMore = signal(false);
  protected readonly loadingMore = signal(false);
  protected readonly sending = signal(false);
  protected readonly searching = signal(false);
  protected readonly results = signal<Message[]>([]);
  protected readonly truncated = signal(false);

  protected draft = '';
  protected query = '';

  private cursor: string | undefined;
  private unsubscribe: (() => void) | null = null;

  protected readonly selected = computed(() =>
    this.conversations().find((c) => c.conversationId === this.selectedId()),
  );

  constructor() {
    this.api.get<Conversation[]>('/conversations').subscribe({
      next: (list) => {
        this.conversations.set(list);
        // A therapist arriving from a patient's workspace lands on that patient's thread.
        const wanted = this.route.snapshot.queryParamMap.get('patient');
        const first = list.find((c) => c.patientId === wanted) ?? list[0];
        if (first) {
          this.select(first.conversationId);
        }
      },
      error: () => {},
    });

    // Keep the newest message in view as the thread grows.
    effect(() => {
      this.messages();
      queueMicrotask(() => {
        const element = this.scroll()?.nativeElement;
        if (element) {
          element.scrollTop = element.scrollHeight;
        }
      });
    });
  }

  ngOnDestroy(): void {
    this.unsubscribe?.();
  }

  protected nameFor(conversation: Conversation): string {
    // The API does not carry display names on a conversation; the other party's role is what
    // distinguishes them, and the name comes from the profile pages elsewhere.
    const meId = this.auth.me()?.id;
    return conversation.patientId === meId ? 'Your therapist' : patientLabel(conversation.patientId);
  }

  protected isMine(message: Message): boolean {
    return message.senderId === this.auth.me()?.id;
  }

  protected attachmentUrl(message: Message): string {
    return `/api/v1/attachments/${message.attachmentId}/content`;
  }

  protected select(conversationId: string): void {
    this.unsubscribe?.();
    this.selectedId.set(conversationId);
    this.messages.set([]);
    this.cursor = undefined;
    this.clearSearch();
    this.loadPage(true);

    this.unsubscribe = this.realtime.subscribe(conversationId, (notice) => {
      // The notice carries no body, so take the newest page rather than trusting the frame.
      if (notice.conversationId === this.selectedId()) {
        this.refreshTail();
      }
    });
  }

  private loadPage(initial: boolean): void {
    const id = this.selectedId();
    if (!id) {
      return;
    }
    this.api
      .get<MessagePage>(`/conversations/${id}/messages`, { cursor: this.cursor, size: 40 })
      .subscribe({
        next: (page) => {
          // The API returns newest first; the thread reads oldest first.
          const ordered = [...page.messages].reverse();
          this.messages.update((current) =>
            initial ? ordered : [...ordered, ...current],
          );
          this.cursor = page.nextCursor;
          this.hasMore.set(page.hasMore);
          this.loadingMore.set(false);
          if (initial) {
            this.markRead();
          }
        },
        error: () => this.loadingMore.set(false),
      });
  }

  /** Re-reads the newest page and merges anything not already shown. */
  private refreshTail(): void {
    const id = this.selectedId();
    if (!id) {
      return;
    }
    this.api.get<MessagePage>(`/conversations/${id}/messages`, { size: 20 }).subscribe({
      next: (page) => {
        const known = new Set(this.messages().map((m) => m.messageId));
        const fresh = [...page.messages].reverse().filter((m) => !known.has(m.messageId));
        if (fresh.length) {
          this.messages.update((current) => [...current, ...fresh]);
          this.markRead();
        }
      },
      error: () => {},
    });
  }

  protected loadMore(): void {
    this.loadingMore.set(true);
    this.loadPage(false);
  }

  private markRead(): void {
    const id = this.selectedId();
    if (!id) {
      return;
    }
    this.api.post(`/conversations/${id}/read`).subscribe({
      next: () =>
        this.conversations.update((list) =>
          list.map((c) => (c.conversationId === id ? { ...c, unreadCount: 0 } : c)),
        ),
      error: () => {},
    });
  }

  protected onEnter(event: Event): void {
    const keyboard = event as KeyboardEvent;
    if (keyboard.shiftKey) {
      return; // Shift+Enter writes a new line, as people expect.
    }
    event.preventDefault();
    this.send();
  }

  protected send(): void {
    const id = this.selectedId();
    const body = this.draft.trim();
    if (!id || !body || this.sending()) {
      return;
    }
    this.sending.set(true);

    // The client generates the id, so a retry of this exact send is not a second message.
    const messageId = crypto.randomUUID();
    this.api
      .post<Message>(`/conversations/${id}/messages`, { messageId, type: 'TEXT', body })
      .subscribe({
        next: (message) => {
          this.sending.set(false);
          this.draft = '';
          const known = new Set(this.messages().map((m) => m.messageId));
          if (!known.has(message.messageId)) {
            this.messages.update((current) => [...current, message]);
          }
        },
        error: (e) => {
          this.sending.set(false);
          this.toasts.error(describe(e));
        },
      });
  }

  protected search(): void {
    const id = this.selectedId();
    const q = this.query.trim();
    if (!id || q.length < 2) {
      return;
    }
    this.api
      .get<{ messages: Message[]; truncated: boolean }>(`/conversations/${id}/search`, { q })
      .subscribe({
        next: (response) => {
          this.results.set(response.messages);
          this.truncated.set(response.truncated);
          this.searching.set(true);
        },
        error: (e) => this.toasts.error(describe(e)),
      });
  }

  protected clearSearch(): void {
    this.searching.set(false);
    this.results.set([]);
    this.query = '';
  }
}
