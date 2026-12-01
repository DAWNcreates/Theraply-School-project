import { Injectable, inject, signal } from '@angular/core';
import { Client, type IMessage, type StompSubscription } from '@stomp/stompjs';
import { Auth } from './auth';

/** What the socket actually carries: who sent what, when — never the body. */
export interface MessageNotice {
  messageId: string;
  conversationId: string;
  senderId: string;
  type: 'TEXT' | 'VOICE' | 'ATTACHMENT';
  sentAt: string;
}

/**
 * Live message delivery over STOMP.
 *
 * <p>The backend has no publish path — sending a message is a REST call, and the socket is for
 * delivery only. That is a deliberate asymmetry in the API (authorization on the socket is harder
 * to get right), and this client keeps to it: {@link subscribe} listens, nothing here sends.
 *
 * <p>The access token goes in the CONNECT frame rather than the URL, because a query string ends
 * up in proxy logs and browser history.
 *
 * <p>The frames carry a notice — ids and a timestamp — and not the message body. That is the
 * backend's choice and a good one: it means a stale socket cannot leak content, and it costs the
 * client one fetch when something arrives.
 */
@Injectable({ providedIn: 'root' })
export class Realtime {
  private readonly auth = inject(Auth);
  private client: Client | null = null;
  private readonly subscriptions = new Map<string, StompSubscription>();

  /** Whether the socket is currently up, so the interface can be honest about it. */
  readonly connected = signal(false);

  private ensureClient(): Client {
    if (this.client) {
      return this.client;
    }
    const protocol = location.protocol === 'https:' ? 'wss' : 'ws';
    this.client = new Client({
      brokerURL: `${protocol}://${location.host}/ws`,
      connectHeaders: { Authorization: `Bearer ${this.auth.token() ?? ''}` },
      reconnectDelay: 4000,
      heartbeatIncoming: 10_000,
      heartbeatOutgoing: 10_000,
      onConnect: () => this.connected.set(true),
      onWebSocketClose: () => this.connected.set(false),
      onStompError: () => this.connected.set(false),
    });
    this.client.activate();
    return this.client;
  }

  /**
   * Listens to one conversation.
   *
   * @returns a function that stops listening; callers must call it when the view goes away
   */
  subscribe(conversationId: string, onNotice: (notice: MessageNotice) => void): () => void {
    const client = this.ensureClient();
    const destination = `/topic/conversations/${conversationId}`;

    const attach = () => {
      if (this.subscriptions.has(destination) || !client.connected) {
        return;
      }
      this.subscriptions.set(
        destination,
        client.subscribe(destination, (frame: IMessage) => {
          try {
            onNotice(JSON.parse(frame.body) as MessageNotice);
          } catch {
            // A frame that is not a message is not this layer's problem to solve.
          }
        }),
      );
    };

    if (client.connected) {
      attach();
    } else {
      const previous = client.onConnect;
      client.onConnect = (frame) => {
        previous?.(frame);
        this.connected.set(true);
        attach();
      };
    }

    return () => {
      this.subscriptions.get(destination)?.unsubscribe();
      this.subscriptions.delete(destination);
    };
  }

  /** Drops the connection entirely, on sign-out. */
  disconnect(): void {
    for (const subscription of this.subscriptions.values()) {
      subscription.unsubscribe();
    }
    this.subscriptions.clear();
    void this.client?.deactivate();
    this.client = null;
    this.connected.set(false);
  }
}
