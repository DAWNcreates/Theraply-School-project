import { Injectable, signal } from '@angular/core';
import { backend } from './mock/backend';

/** What the socket actually carries: who sent what, when — never the body. */
export interface MessageNotice {
  messageId: string;
  conversationId: string;
  senderId: string;
  type: 'TEXT' | 'VOICE' | 'ATTACHMENT';
  sentAt: string;
}

/**
 * Live message delivery.
 *
 * <p>In the real app this is STOMP over a WebSocket. In the maquette the fake server pushes the same
 * notices, plus a « en train d'écrire » signal, so the conversation shows its live behaviour: the
 * other person types, then their reply slides in.
 */
@Injectable({ providedIn: 'root' })
export class Realtime {
  readonly connected = signal(true);

  /** Who is typing right now, per conversation. */
  readonly typing = signal<Record<string, boolean>>({});

  subscribe(conversationId: string, onNotice: (notice: MessageNotice) => void): () => void {
    const sub = backend.live.subscribe((event) => {
      if (event.conversationId !== conversationId) {
        return;
      }
      if (event.kind === 'typing') {
        this.typing.update((t) => ({ ...t, [conversationId]: !!event.typing }));
      } else if (event.messageId) {
        onNotice({ messageId: event.messageId, conversationId, senderId: event.senderId, type: 'TEXT', sentAt: event.sentAt ?? new Date().toISOString() });
      }
    });
    return () => sub.unsubscribe();
  }

  disconnect(): void {
    this.typing.set({});
  }
}
