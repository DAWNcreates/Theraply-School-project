import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Api, describe } from '../../core/api';
import { date, dateTime, humanise, money } from '../../core/format';
import { Toasts } from '../../core/toast';
import { Button } from '../../ui/button';
import { Confirm } from '../../ui/dialog';
import { Badge, Card, CardHead, Empty } from '../../ui/surfaces';
import { Icon } from '../../ui/icon';

interface Plan {
  planId: string;
  code: string;
  name: string;
  priceMinor: number;
  currency: string;
  interval: 'NONE' | 'MONTHLY' | 'YEARLY';
  features: string[];
}

interface Subscription {
  subscriptionId: string;
  planId: string;
  status: 'TRIALING' | 'ACTIVE' | 'PAST_DUE' | 'CANCELLED' | 'EXPIRED';
  currentPeriodStart?: string;
  currentPeriodEnd?: string;
  cancelAtPeriodEnd?: boolean;
}

interface Payment {
  paymentId: string;
  amountMinor: number;
  currency: string;
  status: 'PENDING' | 'SUCCEEDED' | 'FAILED' | 'REFUNDED';
  purpose: 'SUBSCRIPTION' | 'SESSION';
  failureCode?: string;
  createdAt: string;
}

interface Invoice {
  invoiceId: string;
  number: string;
  amountMinor: number;
  currency: string;
  issuedAt: string;
}

const FEATURE_WORDS: Record<string, string> = {
  MESSAGING: 'Message your therapist',
  SESSIONS: 'Book and attend sessions',
  AI_ASSISTANT: 'Ask questions about your own writing',
  AI_JOURNAL: 'Automatic journal insights',
  PREMIUM_CONTENT: 'The full library',
  SELF_CARE: 'Journal, check-ins and goals',
};

/**
 * Plans, payments and what is included.
 *
 * <p>The important line on this page is the one saying that messaging and sessions keep working
 * even if a payment fails. That is true of the backend — human contact is deliberately never
 * gated on billing — and it is exactly the reassurance someone needs when they see "past due".
 */
@Component({
  selector: 'app-billing',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Card, CardHead, Badge, Empty, Icon, Confirm],
  template: `
    <div class="page">
      <div class="page-head">
        <div>
          <h1>Billing</h1>
          <p>Your plan, what it includes, and what you have paid.</p>
        </div>
      </div>

      <div class="notice notice-accent" style="margin-bottom: var(--s-6)">
        <app-icon name="HeartHandshake" [size]="18" />
        <span>
          Messaging your therapist and attending booked sessions are never blocked by billing, even
          if a payment fails.
        </span>
      </div>

      <div class="stack-lg">
        <app-card>
          <app-card-head title="Your plan" icon="CreditCard" />
          @if (current(); as subscription) {
            <div class="row-between">
              <div>
                <p class="strong">{{ planName(subscription.planId) }}</p>
                <p class="small muted">
                  {{ humanise(subscription.status) }}
                  @if (subscription.currentPeriodEnd) {
                    · renews {{ date(subscription.currentPeriodEnd) }}
                  }
                </p>
                @if (subscription.cancelAtPeriodEnd) {
                  <p class="caption">Ends at the close of this period; no further charges.</p>
                }
              </div>
              <div class="row">
                <app-badge [tone]="tone(subscription.status)">
                  {{ humanise(subscription.status) }}
                </app-badge>
                @if (subscription.status !== 'CANCELLED' && !subscription.cancelAtPeriodEnd) {
                  <app-button variant="quiet" (click)="cancelling.set(subscription)">
                    Cancel
                  </app-button>
                }
              </div>
            </div>
          } @else {
            <p class="muted small">
              You are on the free baseline: messaging, sessions and the self-care tools.
            </p>
          }

          <div class="features">
            <p class="eyebrow">What you can use right now</p>
            <ul>
              @for (feature of entitlements(); track feature) {
                <li>
                  <app-icon name="Check" [size]="15" />
                  {{ describeFeature(feature) }}
                </li>
              }
            </ul>
          </div>
        </app-card>

        @if (upgradable().length) {
          <section>
            <p class="eyebrow" style="margin-bottom: var(--s-3)">Plans</p>
            <div class="grid grid-3">
              @for (plan of upgradable(); track plan.planId) {
                <app-card>
                  <p class="strong">{{ plan.name }}</p>
                  <p class="price">
                    {{ money(plan.priceMinor, plan.currency) }}
                    <span class="caption">
                      @if (plan.interval !== 'NONE') {
                        / {{ plan.interval === 'MONTHLY' ? 'month' : 'year' }}
                      }
                    </span>
                  </p>
                  <ul class="plan-features">
                    @for (feature of plan.features; track feature) {
                      <li class="small muted">
                        <app-icon name="Check" [size]="14" />
                        {{ describeFeature(feature) }}
                      </li>
                    }
                  </ul>
                  <app-button
                    variant="primary"
                    [block]="true"
                    [busy]="subscribing() === plan.planId"
                    (click)="subscribe(plan)"
                    style="margin-top: var(--s-4)"
                  >
                    Choose {{ plan.name }}
                  </app-button>
                </app-card>
              }
            </div>
          </section>
        }

        <app-card [pad]="false">
          <div style="padding: var(--s-5) var(--s-5) var(--s-3)">
            <h3>Payments</h3>
          </div>
          @if (!payments().length) {
            <app-empty icon="Receipt" title="Nothing yet" hint="Payments will be listed here." />
          } @else {
            <ul class="rows">
              @for (payment of payments(); track payment.paymentId) {
                <li>
                  <span class="small">{{ dateTime(payment.createdAt) }}</span>
                  <span class="grow small muted">{{ humanise(payment.purpose) }}</span>
                  <span class="small strong">{{ money(payment.amountMinor, payment.currency) }}</span>
                  <app-badge [tone]="paymentTone(payment.status)">
                    {{ humanise(payment.status) }}
                  </app-badge>
                </li>
              }
            </ul>
          }
        </app-card>

        @if (invoices().length) {
          <app-card [pad]="false">
            <div style="padding: var(--s-5) var(--s-5) var(--s-3)">
              <h3>Invoices</h3>
            </div>
            <ul class="rows">
              @for (invoice of invoices(); track invoice.invoiceId) {
                <li>
                  <span class="mono small">{{ invoice.number }}</span>
                  <span class="grow small muted">{{ date(invoice.issuedAt) }}</span>
                  <span class="small strong">{{ money(invoice.amountMinor, invoice.currency) }}</span>
                </li>
              }
            </ul>
          </app-card>
        }
      </div>
    </div>

    @if (cancelling(); as subscription) {
      <app-confirm
        title="Cancel this plan?"
        message="Your plan stays active until the end of the period you have paid for, then stops renewing."
        consequence="Premium features stop at that point. Messaging and sessions carry on regardless."
        confirmLabel="Cancel plan"
        [destructive]="false"
        [busy]="busy()"
        (confirmed)="cancel(subscription)"
        (cancelled)="cancelling.set(null)"
      />
    }
  `,
  styles: `
    .features {
      margin-top: var(--s-5);
      padding-top: var(--s-5);
      border-top: 1px solid var(--line);
    }
    .features ul {
      display: flex;
      flex-direction: column;
      gap: var(--s-2);
      margin-top: var(--s-3);
    }
    .features li {
      display: flex;
      align-items: center;
      gap: var(--s-2);
      font-size: var(--t-small);
    }
    .features app-icon {
      color: var(--positive);
    }
    .price {
      font-size: var(--t-title);
      font-weight: 600;
      letter-spacing: -0.02em;
      margin: var(--s-2) 0 var(--s-4);
    }
    .plan-features {
      display: flex;
      flex-direction: column;
      gap: var(--s-2);
    }
    .plan-features li {
      display: flex;
      align-items: center;
      gap: var(--s-2);
    }
    .rows li {
      display: flex;
      align-items: center;
      gap: var(--s-3);
      padding: var(--s-3) var(--s-5);
      border-top: 1px solid var(--line);
    }
  `,
})
export class Billing {
  private readonly api = inject(Api);
  private readonly toasts = inject(Toasts);

  protected readonly humanise = humanise;
  protected readonly money = money;
  protected readonly date = date;
  protected readonly dateTime = dateTime;

  protected readonly plans = signal<Plan[]>([]);
  protected readonly subscriptions = signal<Subscription[]>([]);
  protected readonly payments = signal<Payment[]>([]);
  protected readonly invoices = signal<Invoice[]>([]);
  protected readonly entitlements = signal<string[]>([]);
  protected readonly subscribing = signal<string | null>(null);
  protected readonly cancelling = signal<Subscription | null>(null);
  protected readonly busy = signal(false);

  protected readonly current = computed(() =>
    this.subscriptions().find((s) => ['ACTIVE', 'TRIALING', 'PAST_DUE'].includes(s.status)),
  );

  protected readonly upgradable = computed(() => {
    const currentPlan = this.current()?.planId;
    return this.plans().filter((p) => p.planId !== currentPlan && p.priceMinor > 0);
  });

  constructor() {
    this.api.get<Plan[]>('/billing/plans').subscribe({
      next: (list) => this.plans.set(list),
      error: () => {},
    });
    this.reload();
    this.api.get<Payment[]>('/billing/payments').subscribe({
      next: (list) =>
        this.payments.set([...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt))),
      error: () => {},
    });
    this.api.get<Invoice[]>('/billing/invoices').subscribe({
      next: (list) => this.invoices.set(list),
      error: () => {},
    });
    this.api.get<{ features: string[] }>('/billing/entitlements').subscribe({
      next: (response) => this.entitlements.set(response.features ?? []),
      error: () => {},
    });
  }

  private reload(): void {
    this.api.get<Subscription[]>('/billing/subscriptions').subscribe({
      next: (list) => this.subscriptions.set(list),
      error: () => {},
    });
  }

  protected planName(planId: string): string {
    return this.plans().find((p) => p.planId === planId)?.name ?? 'Your plan';
  }

  protected describeFeature(feature: string): string {
    return FEATURE_WORDS[feature] ?? humanise(feature);
  }

  protected tone(status: string): 'neutral' | 'accent' | 'positive' | 'caution' | 'critical' {
    switch (status) {
      case 'ACTIVE':
        return 'positive';
      case 'TRIALING':
        return 'accent';
      case 'PAST_DUE':
        return 'caution';
      case 'CANCELLED':
      case 'EXPIRED':
        return 'neutral';
      default:
        return 'neutral';
    }
  }

  protected paymentTone(status: string): 'neutral' | 'accent' | 'positive' | 'caution' | 'critical' {
    switch (status) {
      case 'SUCCEEDED':
        return 'positive';
      case 'FAILED':
        return 'critical';
      case 'REFUNDED':
        return 'neutral';
      default:
        return 'caution';
    }
  }

  protected subscribe(plan: Plan): void {
    this.subscribing.set(plan.planId);
    this.api.post<Subscription>('/billing/subscriptions', { planId: plan.planId }).subscribe({
      next: () => {
        this.subscribing.set(null);
        this.reload();
        this.toasts.success(`You are on ${plan.name}.`);
      },
      error: (e) => {
        this.subscribing.set(null);
        this.toasts.error(describe(e));
      },
    });
  }

  protected cancel(subscription: Subscription): void {
    this.busy.set(true);
    this.api
      .post<Subscription>(`/billing/subscriptions/${subscription.subscriptionId}/cancel`)
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.cancelling.set(null);
          this.reload();
          this.toasts.success('Your plan will not renew.');
        },
        error: (e) => {
          this.busy.set(false);
          this.cancelling.set(null);
          this.toasts.error(describe(e));
        },
      });
  }
}
