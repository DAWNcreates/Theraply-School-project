import { ChangeDetectionStrategy, Component, ElementRef, OnDestroy, computed, effect, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Api, describe } from '../../core/api';
import { Auth } from '../../core/auth';
import { ago, capital, friendlyDay, time } from '../../core/format';
import { NAMES } from '../../core/mock/data';
import type { Conversation, Message, MessagePage } from '../../core/models';
import { Realtime } from '../../core/realtime';
import { Toasts } from '../../core/toast';
import { Avatar } from '../../ui/avatar';
import { Icon } from '../../ui/icon';
import { Empty } from '../../ui/surfaces';

type Row = { kind: 'day'; label: string; key: string } | { kind: 'msg'; m: Message; mine: boolean; first: boolean; last: boolean; key: string };

/**
 * La messagerie, des deux côtés de la conversation.
 *
 * <p>Un seul composant sert le patient et le thérapeute : la conversation est le même objet, avec
 * les mêmes règles ; seul le nom en haut change. La réception est en direct, l'envoi passe par un
 * appel REST avec un identifiant généré côté client — c'est ce qui rend un nouvel essai sans
 * risque. Les messages ne sont jamais bloqués par l'IA (N13). Maquette : bulles groupées par
 * personne et par jour, accusés de lecture, indicateur « en train d'écrire », réponses rapides.
 */
@Component({
  selector: 'app-conversation',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, Avatar, Icon, Empty],
  template: `
    <div class="messages" [class.solo]="conversations().length <= 1">
      <aside class="list" aria-label="Conversations">
        <div class="list-head"><h2>Messages</h2><span class="caption">{{ conversations().length }} conversation{{ conversations().length > 1 ? 's' : '' }}</span></div>
        @for (c of conversations(); track c.conversationId; let i = $index) {
          <button type="button" class="item" [class.on]="c.conversationId === selectedId()" (click)="select(c.conversationId)" [style.--i]="i">
            <app-avatar [who]="otherId(c)" [size]="44" [live]="i === 0" />
            <span class="detail">
              <span class="row-between"><span class="truncate strong small">{{ nameOf(c) }}</span><span class="caption">{{ ago(c.lastMessageAt) }}</span></span>
              <span class="caption truncate">{{ typing()[c.conversationId] ? 'écrit…' : roleOf(c) }}</span>
            </span>
            @if (c.unreadCount) { <span class="count">{{ c.unreadCount }}</span> }
          </button>
        }
      </aside>

      <section class="thread" aria-live="polite">
        @if (selected(); as c) {
          <header class="t-head" data-note="messages.header">
            <app-avatar [who]="otherId(c)" [size]="46" [live]="true" />
            <div class="grow">
              <p class="strong">{{ nameOf(c) }}</p>
              <p class="caption">@if (typing()[c.conversationId]) { <span class="typing-word">en train d’écrire…</span> } @else { @if (isTherapist) { {{ roleOf(c) }} · <a [routerLink]="['/therapist/patients', c.patientId]">ouvrir le dossier</a> } @else { {{ roleOf(c) }} · répond en général sous 24 h } }</p>
            </div>
            <button type="button" class="icon-btn" [class.on]="searchOpen()" (click)="toggleSearch()" aria-label="Chercher dans la conversation"><app-icon name="Search" [size]="18" /></button>
          </header>

          @if (searchOpen()) {
            <div class="search-bar">
              <app-icon name="Search" [size]="16" />
              <input name="q" [(ngModel)]="query" (keyup.enter)="search()" placeholder="Un mot, une date, un exercice…" aria-label="Rechercher" />
              @if (searching()) { <span class="caption">{{ results().length }} résultat{{ results().length > 1 ? 's' : '' }}</span> }
              <button type="button" class="icon-btn" (click)="toggleSearch()" aria-label="Fermer la recherche"><app-icon name="X" [size]="16" /></button>
            </div>
          }

          @if (!isTherapist) {
            <div class="safety" data-note="messages.safety">
              <app-icon name="LifeBuoy" [size]="15" />
              <span>La messagerie n’est pas un service d’urgence. En cas de danger, <a routerLink="/app/safety">voyez l’aide immédiate</a>.</span>
            </div>
          }

          <div class="scroll" #scroll>
            @if (searching()) {
              <div class="results">
                @for (m of results(); track m.messageId) {
                  <button type="button" class="result" (click)="clearSearch()">
                    <span class="caption">{{ capital(friendlyDay(m.sentAt)) }} · {{ time(m.sentAt) }} · {{ isMine(m) ? 'Vous' : nameOf(c) }}</span>
                    <span class="small" [innerHTML]="highlight(m.body ?? '')"></span>
                  </button>
                } @empty {
                  <app-empty icon="SearchX" title="Aucun message ne contient ce mot" />
                }
              </div>
            } @else {
              @if (hasMore()) { <button type="button" class="more" (click)="loadMore()" [disabled]="loadingMore()">{{ loadingMore() ? 'Chargement…' : 'Messages plus anciens' }}</button> }
              @for (row of rows(); track row.key) {
                @if (row.kind === 'day') {
                  <div class="day"><span>{{ row.label }}</span></div>
                } @else {
                  <div class="bubble-row" [class.mine]="row.mine" [class.first]="row.first" [class.last]="row.last" [class.fresh]="fresh().has(row.m.messageId)">
                    @if (!row.mine) { <span class="av">@if (row.last) { <app-avatar [who]="otherId(c)" [size]="30" /> }</span> }
                    <div class="bubble">
                      <p>{{ row.m.body }}</p>
                      @if (row.last) {
                        <span class="meta">{{ time(row.m.sentAt) }}
                          @if (row.mine) { <span class="ticks" [class.read]="!!row.m.readAt" [attr.aria-label]="row.m.readAt ? 'Lu' : 'Envoyé'"><app-icon [name]="row.m.readAt ? 'CheckCheck' : 'Check'" [size]="14" /></span> }
                        </span>
                      }
                    </div>
                  </div>
                }
              }
              @if (typing()[c.conversationId]) {
                <div class="bubble-row typing-row">
                  <span class="av"><app-avatar [who]="otherId(c)" [size]="30" /></span>
                  <div class="bubble dots" aria-label="En train d’écrire"><i></i><i></i><i></i></div>
                </div>
              }
            }
          </div>

          <footer class="composer" data-note="messages.composer">
            @if (!draft.trim()) {
              <div class="quick">
                @for (q of quickReplies; track q; let i = $index) { <button type="button" [style.--i]="i" (click)="draft = q; focusComposer()">{{ q }}</button> }
              </div>
            }
            <div class="box" [class.focus]="focused()">
              <textarea #composer name="draft" [(ngModel)]="draft" rows="1" (keydown.enter)="onEnter($event)" (input)="grow()" (focus)="focused.set(true)" (blur)="focused.set(false)"
                [placeholder]="'Écrire à ' + firstNameOf(c) + '…'" aria-label="Votre message"></textarea>
              <button type="button" class="send" [class.ready]="!!draft.trim()" [class.flying]="flying()" [disabled]="!draft.trim() || sending()" (click)="send()" aria-label="Envoyer">
                <app-icon name="SendHorizontal" [size]="19" />
              </button>
            </div>
            <p class="hint caption"><kbd>Entrée</kbd> pour envoyer · <kbd>Maj</kbd> + <kbd>Entrée</kbd> pour aller à la ligne</p>
          </footer>
        } @else {
          <app-empty icon="MessagesSquare" title="Pas encore de conversation" hint="Une conversation s’ouvre dès qu’un suivi commence." />
        }
      </section>
    </div>
  `,
  styles: `
    :host { display: block; height: calc(100vh - 68px); padding: var(--s-6) var(--s-8); }
    .messages { height: 100%; max-width: var(--page-max); margin: 0 auto; display: grid; grid-template-columns: 320px minmax(0, 1fr); border-radius: 26px; overflow: hidden; background: var(--surface); border: 1px solid var(--line); box-shadow: var(--shadow-md); }
    .list { border-right: 1px solid var(--line); padding: var(--s-4); overflow-y: auto; background: var(--bg-sunken); display: flex; flex-direction: column; gap: 4px; }
    .list-head { display: flex; align-items: baseline; justify-content: space-between; padding: 6px 8px 12px; }
    .list-head h2 { font-size: 20px; }
    .item { display: flex; align-items: center; gap: 12px; padding: 10px; border-radius: 16px; border: 0; background: none; cursor: pointer; text-align: left; color: inherit; transition: background var(--fast), transform .3s var(--ease-out); animation: slide-in .5s var(--ease-out) calc(var(--i) * 60ms) both; }
    .item:hover { background: var(--surface-hover); transform: translateX(2px); }
    .item.on { background: var(--surface); box-shadow: var(--shadow-sm); }
    @keyframes slide-in { from { opacity: 0; transform: translateX(-10px); } }
    .detail { flex: 1; min-width: 0; display: grid; }
    .count { min-width: 22px; height: 22px; border-radius: 999px; background: var(--grad); color: #fff; font-size: 12px; font-weight: 700; display: grid; place-items: center; padding: 0 6px; animation: boing .6s var(--ease-spring); }
    @keyframes boing { 50% { transform: scale(1.3); } }

    .thread { display: flex; flex-direction: column; min-height: 0; background: radial-gradient(circle at 100% 0%, var(--accent-wash), transparent 40%), var(--surface); }
    .t-head { display: flex; align-items: center; gap: 12px; padding: 14px 20px; border-bottom: 1px solid var(--line); background: var(--glass); backdrop-filter: blur(12px); }
    .typing-word { color: var(--positive); font-weight: 600; }
    .icon-btn { width: 38px; height: 38px; border-radius: 12px; border: 0; background: none; color: var(--ink-secondary); cursor: pointer; display: grid; place-items: center; }
    .icon-btn:hover, .icon-btn.on { background: var(--surface-sunken); color: var(--ink); }
    .search-bar { display: flex; align-items: center; gap: 10px; padding: 8px 20px; border-bottom: 1px solid var(--line); color: var(--ink-tertiary); animation: fade .25s; }
    .search-bar input { flex: 1; border: 0; background: none; height: 36px; color: var(--ink); }
    .search-bar input:focus { outline: none; }
    .safety { display: flex; gap: 8px; align-items: center; padding: 8px 20px; font-size: 12.5px; color: var(--ink-secondary); background: var(--bg-sunken); border-bottom: 1px solid var(--line); }
    .scroll { flex: 1; overflow-y: auto; padding: 20px 24px; display: flex; flex-direction: column; gap: 2px; scroll-behavior: smooth; }
    .more { align-self: center; border: 1px solid var(--line); background: var(--surface); border-radius: 999px; padding: 6px 14px; font-size: 13px; cursor: pointer; margin-bottom: 10px; }
    .day { display: flex; justify-content: center; margin: 14px 0 8px; position: sticky; top: 0; z-index: 1; }
    .day span { font-size: 12px; font-weight: 650; color: var(--ink-secondary); background: var(--glass); backdrop-filter: blur(8px); border: 1px solid var(--line); padding: 3px 12px; border-radius: 999px; }
    .bubble-row { display: flex; align-items: flex-end; gap: 8px; max-width: 76%; }
    .bubble-row.first { margin-top: 8px; }
    .bubble-row.mine { align-self: flex-end; flex-direction: row-reverse; }
    .av { width: 30px; flex: none; }
    .bubble { padding: 10px 14px; border-radius: 20px; background: var(--surface-sunken); color: var(--ink); line-height: 1.5; font-size: 15px; position: relative; }
    .bubble p { white-space: pre-wrap; overflow-wrap: anywhere; }
    .bubble-row:not(.mine):not(.last) .bubble { border-bottom-left-radius: 8px; }
    .bubble-row:not(.mine):not(.first) .bubble { border-top-left-radius: 8px; }
    .mine .bubble { background: var(--grad); color: #fff; }
    .mine:not(.last) .bubble { border-bottom-right-radius: 8px; }
    .mine:not(.first) .bubble { border-top-right-radius: 8px; }
    .mine.last .bubble { border-bottom-right-radius: 6px; }
    .bubble-row:not(.mine).last .bubble { border-bottom-left-radius: 6px; }
    .meta { display: flex; justify-content: flex-end; align-items: center; gap: 4px; font-size: 11px; opacity: .7; margin-top: 2px; }
    .ticks { display: inline-flex; }
    .ticks.read { opacity: 1; color: #c9fff0; }
    .fresh { animation: msg-in .5s var(--ease-spring) both; }
    .fresh.mine { transform-origin: bottom right; }
    @keyframes msg-in { from { opacity: 0; transform: translateY(14px) scale(.85); } }
    .dots { display: flex; gap: 4px; padding: 14px 16px; }
    .dots i { width: 7px; height: 7px; border-radius: 50%; background: var(--ink-tertiary); animation: bounce 1.2s ease-in-out infinite; }
    .dots i:nth-child(2) { animation-delay: .15s; } .dots i:nth-child(3) { animation-delay: .3s; }
    @keyframes bounce { 0%, 60%, 100% { transform: translateY(0); opacity: .5; } 30% { transform: translateY(-6px); opacity: 1; } }
    .typing-row { animation: msg-in .4s var(--ease-spring) both; margin-top: 8px; }
    .results { display: grid; gap: 6px; }
    .result { display: grid; gap: 2px; text-align: left; border: 1px solid var(--line); background: var(--surface); border-radius: 14px; padding: 10px 14px; cursor: pointer; color: inherit; }
    .result:hover { border-color: var(--accent-line); }
    :host ::ng-deep mark { background: #ffe58a; color: inherit; border-radius: 3px; padding: 0 2px; }

    .composer { padding: 10px 20px 14px; border-top: 1px solid var(--line); background: var(--surface); }
    .quick { display: flex; gap: 6px; flex-wrap: wrap; margin-bottom: 8px; }
    .quick button { border: 1px solid var(--accent-line); background: var(--accent-wash); color: var(--accent-ink); border-radius: 999px; padding: 5px 12px; font-size: 13px; cursor: pointer; animation: pop .45s var(--ease-spring) calc(var(--i) * 50ms) both; }
    .quick button:hover { background: var(--accent-tint); }
    @keyframes pop { from { opacity: 0; transform: scale(.7); } }
    .box { display: flex; align-items: flex-end; gap: 8px; padding: 6px 6px 6px 16px; border-radius: 22px; border: 1.5px solid var(--line-strong); background: var(--surface); transition: border-color var(--base), box-shadow var(--base); }
    .box.focus { border-color: var(--accent); box-shadow: 0 0 0 5px color-mix(in srgb, var(--accent) 14%, transparent); }
    .box textarea { flex: 1; resize: none; border: 0; background: none; padding: 8px 0; max-height: 160px; line-height: 1.5; color: var(--ink); }
    .box textarea:focus { outline: none; }
    .send { width: 42px; height: 42px; border-radius: 50%; border: 0; background: var(--surface-sunken); color: var(--ink-tertiary); display: grid; place-items: center; cursor: pointer; transition: all .35s var(--ease-spring); flex: none; }
    .send.ready { background: var(--grad); color: #fff; transform: rotate(-12deg) scale(1.05); box-shadow: var(--shadow-glow); }
    .send.flying app-icon { animation: fly .6s var(--ease-out); }
    @keyframes fly { 50% { transform: translate(18px, -18px) scale(.6); opacity: 0; } 51% { transform: translate(-14px, 14px) scale(.6); opacity: 0; } 100% { transform: none; opacity: 1; } }
    .hint { margin-top: 6px; text-align: right; }
    .solo { grid-template-columns: minmax(0, 1fr); }
    .solo .list { display: none; }
    @media (max-width: 860px) { :host { padding: 0; height: calc(100vh - 68px); } .messages { grid-template-columns: 1fr; border-radius: 0; } .list { display: none; } .bubble-row { max-width: 90%; } }
  `,
})
export class ConversationPage implements OnDestroy {
  private readonly api = inject(Api);
  private readonly auth = inject(Auth);
  private readonly route = inject(ActivatedRoute);
  private readonly toasts = inject(Toasts);
  private readonly realtime = inject(Realtime);

  protected readonly time = time;
  protected readonly ago = ago;
  protected readonly friendlyDay = friendlyDay;
  protected readonly capital = capital;
  protected readonly typing = this.realtime.typing;
  protected readonly isTherapist = this.auth.role() === 'THERAPIST';
  protected readonly quickReplies = this.isTherapist
    ? ['Merci pour votre message.', 'On en parle à la prochaine séance.', 'Pensez à l’exercice de respiration.']
    : ['Merci !', 'D’accord pour la prochaine séance.', 'Je vais un peu mieux aujourd’hui.'];

  private readonly scroll = viewChild<ElementRef<HTMLElement>>('scroll');
  private readonly composer = viewChild<ElementRef<HTMLTextAreaElement>>('composer');

  protected readonly conversations = signal<Conversation[]>([]);
  protected readonly selectedId = signal<string | null>(null);
  protected readonly messages = signal<Message[]>([]);
  protected readonly fresh = signal<Set<string>>(new Set());
  protected readonly hasMore = signal(false);
  protected readonly loadingMore = signal(false);
  protected readonly sending = signal(false);
  protected readonly flying = signal(false);
  protected readonly focused = signal(false);
  protected readonly searchOpen = signal(false);
  protected readonly searching = signal(false);
  protected readonly results = signal<Message[]>([]);

  protected draft = '';
  protected query = '';

  private cursor: string | undefined;
  private unsubscribe: (() => void) | null = null;

  protected readonly selected = computed(() => this.conversations().find((c) => c.conversationId === this.selectedId()));

  /** Messages grouped by day and by sender, so a thread reads like a conversation, not a log. */
  protected readonly rows = computed<Row[]>(() => {
    const me = this.auth.me()?.id;
    const list = this.messages();
    const out: Row[] = [];
    let lastDay = '';
    list.forEach((m, i) => {
      const day = new Date(m.sentAt).toDateString();
      if (day !== lastDay) {
        out.push({ kind: 'day', label: capital(friendlyDay(m.sentAt)), key: 'd' + day });
        lastDay = day;
      }
      const prev = list[i - 1], next = list[i + 1];
      const near = (a?: Message) => !!a && a.senderId === m.senderId && new Date(a.sentAt).toDateString() === day && Math.abs(new Date(a.sentAt).getTime() - new Date(m.sentAt).getTime()) < 10 * 60_000;
      out.push({ kind: 'msg', m, mine: m.senderId === me, first: !near(prev), last: !near(next), key: m.messageId });
    });
    return out;
  });

  constructor() {
    this.api.get<Conversation[]>('/conversations').subscribe({
      next: (list) => {
        this.conversations.set(list);
        // A therapist arriving from a patient's file lands on that patient's thread.
        const wanted = this.route.snapshot.queryParamMap.get('patient');
        const first = list.find((c) => c.patientId === wanted) ?? list[0];
        if (first) this.select(first.conversationId);
      },
      error: () => {},
    });

    // Keep the newest message in view as the thread grows, and while the other person types.
    effect(() => {
      this.rows();
      this.typing();
      queueMicrotask(() => {
        const el = this.scroll()?.nativeElement;
        if (el && !this.searching()) el.scrollTop = el.scrollHeight;
      });
    });
  }

  ngOnDestroy(): void {
    this.unsubscribe?.();
  }

  protected otherId(c: Conversation): string {
    return c.patientId === this.auth.me()?.id ? c.therapistId : c.patientId;
  }

  protected nameOf(c: Conversation): string {
    return NAMES[this.otherId(c)] ?? 'Patient';
  }

  protected firstNameOf(c: Conversation): string {
    return this.nameOf(c).split(' ')[0];
  }

  protected roleOf(c: Conversation): string {
    return c.patientId === this.auth.me()?.id ? 'Votre thérapeute' : 'Patient·e suivi·e';
  }

  protected isMine(m: Message): boolean {
    return m.senderId === this.auth.me()?.id;
  }

  protected highlight(text: string): string {
    const q = this.query.trim();
    const safe = text.replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]!);
    if (!q) return safe;
    const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    const i = fold(safe).indexOf(fold(q));
    return i < 0 ? safe : `${safe.slice(0, i)}<mark>${safe.slice(i, i + q.length)}</mark>${safe.slice(i + q.length)}`;
  }

  protected select(conversationId: string): void {
    this.unsubscribe?.();
    this.selectedId.set(conversationId);
    this.messages.set([]);
    this.fresh.set(new Set());
    this.cursor = undefined;
    this.clearSearch();
    this.loadPage(true);
    this.unsubscribe = this.realtime.subscribe(conversationId, (notice) => {
      // The notice carries no body, so take the newest page rather than trusting the frame.
      if (notice.conversationId === this.selectedId()) this.refreshTail();
    });
  }

  private loadPage(initial: boolean): void {
    const idv = this.selectedId();
    if (!idv) return;
    this.api.get<MessagePage>(`/conversations/${idv}/messages`, { cursor: this.cursor, size: 40 }).subscribe({
      next: (page) => {
        // The API returns newest first; the thread reads oldest first.
        const ordered = [...page.messages].reverse();
        this.messages.update((current) => (initial ? ordered : [...ordered, ...current]));
        this.cursor = page.nextCursor;
        this.hasMore.set(page.hasMore);
        this.loadingMore.set(false);
        if (initial) this.markRead();
      },
      error: () => this.loadingMore.set(false),
    });
  }

  /** Re-reads the newest page and merges anything not already shown. */
  private refreshTail(): void {
    const idv = this.selectedId();
    if (!idv) return;
    this.api.get<MessagePage>(`/conversations/${idv}/messages`, { size: 20 }).subscribe({
      next: (page) => {
        const known = new Set(this.messages().map((m) => m.messageId));
        const incoming = [...page.messages].reverse();
        const added = incoming.filter((m) => !known.has(m.messageId));
        // Read receipts change on messages already shown, so they are refreshed too.
        const byId = new Map(incoming.map((m) => [m.messageId, m]));
        this.messages.update((current) => [...current.map((m) => byId.get(m.messageId) ?? m), ...added]);
        if (added.length) {
          this.fresh.update((s) => new Set([...s, ...added.map((m) => m.messageId)]));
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
    const idv = this.selectedId();
    if (!idv) return;
    this.api.post(`/conversations/${idv}/read`).subscribe({
      next: () => this.conversations.update((list) => list.map((c) => (c.conversationId === idv ? { ...c, unreadCount: 0 } : c))),
      error: () => {},
    });
  }

  protected onEnter(event: Event): void {
    if ((event as KeyboardEvent).shiftKey) return; // Shift+Enter writes a new line, as people expect.
    event.preventDefault();
    this.send();
  }

  protected grow(): void {
    const el = this.composer()?.nativeElement;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(160, el.scrollHeight)}px`;
  }

  protected focusComposer(): void {
    setTimeout(() => this.composer()?.nativeElement.focus());
  }

  protected send(): void {
    const idv = this.selectedId();
    const body = this.draft.trim();
    if (!idv || !body || this.sending()) return;
    this.sending.set(true);
    this.flying.set(true);
    setTimeout(() => this.flying.set(false), 600);
    // The client generates the id, so a retry of this exact send is not a second message.
    const messageId = crypto.randomUUID();
    this.api.post<Message>(`/conversations/${idv}/messages`, { messageId, type: 'TEXT', body }).subscribe({
      next: (message) => {
        this.sending.set(false);
        this.draft = '';
        queueMicrotask(() => this.grow());
        const known = new Set(this.messages().map((m) => m.messageId));
        if (!known.has(message.messageId)) {
          this.fresh.update((s) => new Set(s).add(message.messageId));
          this.messages.update((current) => [...current, message]);
        }
      },
      error: (e) => {
        this.sending.set(false);
        this.toasts.error(describe(e));
      },
    });
  }

  protected toggleSearch(): void {
    if (this.searchOpen()) this.clearSearch();
    this.searchOpen.update((v) => !v);
  }

  protected search(): void {
    const idv = this.selectedId();
    const q = this.query.trim();
    if (!idv || q.length < 2) return;
    this.api.get<{ messages: Message[]; truncated: boolean }>(`/conversations/${idv}/search`, { q }).subscribe({
      next: (r) => {
        this.results.set(r.messages);
        this.searching.set(true);
      },
      error: (e) => this.toasts.error(describe(e)),
    });
  }

  protected clearSearch(): void {
    this.searching.set(false);
    this.results.set([]);
    this.query = '';
    this.searchOpen.set(false);
  }
}
