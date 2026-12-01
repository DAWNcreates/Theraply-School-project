import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Api, describe } from '../../core/api';
import { date, humanise, money } from '../../core/format';
import { Toasts } from '../../core/toast';
import { Button } from '../../ui/button';
import { Confirm } from '../../ui/dialog';
import { Icon } from '../../ui/icon';
import { Reveal, Tilt } from '../../ui/motion';
import { Badge, Card, CardHead } from '../../ui/surfaces';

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
  createdAt: string;
}

interface Invoice {
  invoiceId: string;
  number: string;
  amountMinor: number;
  currency: string;
  issuedAt: string;
}

const FEATURES: { code: string; label: string; icon: string }[] = [
  { code: 'MESSAGING', label: 'Messagerie avec votre thérapeute', icon: 'MessageCircle' },
  { code: 'SESSIONS', label: 'Réserver et suivre des séances', icon: 'Video' },
  { code: 'SELF_CARE', label: 'Journal, bilans et objectifs', icon: 'NotebookPen' },
  { code: 'AI_ASSISTANT', label: 'Questions à l’assistant sur vos écrits', icon: 'Sparkles' },
  { code: 'AI_JOURNAL', label: 'Tendances du journal', icon: 'ChartLine' },
  { code: 'PREMIUM_CONTENT', label: 'Toute la bibliothèque', icon: 'BookOpen' },
  { code: 'PRIORITY_SUPPORT', label: 'Assistance prioritaire', icon: 'Headset' },
];

/**
 * L'abonnement, les paiements et ce qui est inclus.
 *
 * <p>La phrase importante de cette page dit que la messagerie et les séances continuent même si un
 * paiement échoue : c'est vrai côté backend, le contact humain n'est jamais coupé pour une question
 * d'argent. Maquette : les offres sont comparées ligne par ligne (on voit ce qui change, pas
 * seulement le prix), l'offre annuelle affiche l'économie réelle, et la séance n'est jamais un
 * supplément caché.
 */
@Component({
  selector: 'app-billing',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Confirm, Icon, Reveal, Tilt, Badge, Card, CardHead],
  template: `
    <div class="page">
      <header class="page-head" appReveal>
        <div>
          <span class="eyebrow-row">Ressources</span>
          <h1>Abonnement</h1>
          <p>Les séances se paient à l’unité, au prix affiché par votre thérapeute. L’abonnement ajoute des outils — il ne conditionne jamais l’accès à une personne.</p>
        </div>
      </header>

      <div class="promise notice notice-accent" appReveal="1" data-note="billing.promise">
        <app-icon name="HeartHandshake" [size]="20" />
        <span><b>Même en cas d’impayé, la messagerie et les séances continuent.</b> Seuls les outils de l’abonnement se mettent en pause.</span>
      </div>

      @if (current(); as sub) {
        <section class="current hero" appReveal="2">
          <div class="grow">
            <p class="caption">Votre offre</p>
            <h2>{{ planName(sub.planId) }} <app-badge [tone]="sub.cancelAtPeriodEnd ? 'caution' : 'positive'">{{ sub.cancelAtPeriodEnd ? 'Se termine le ' + date(sub.currentPeriodEnd) : 'Active' }}</app-badge></h2>
            <p class="small muted">{{ sub.cancelAtPeriodEnd ? 'Elle ne sera pas renouvelée.' : 'Prochain renouvellement le ' + date(sub.currentPeriodEnd) + '.' }}</p>
            <div class="period"><i [style.width.%]="periodPct(sub)"></i></div>
            <p class="caption">{{ daysLeft(sub) }} jours restants sur la période</p>
          </div>
          @if (!sub.cancelAtPeriodEnd) { <app-button variant="quiet" (click)="cancelling.set(sub)">Ne pas renouveler</app-button> }
        </section>
      }

      <section class="plans" data-note="billing.plans">
        @for (p of plans(); track p.planId; let i = $index) {
          <article class="plan" appTilt="4" [appReveal]="i + 2" [class.mine]="current()?.planId === p.planId || (!current() && p.priceMinor === 0)" [class.star]="p.code === 'SERENITY'">
            @if (p.code === 'SERENITY') { <span class="ribbon">Le plus choisi</span> }
            @if (p.interval === 'YEARLY') { <span class="ribbon save">2 mois offerts</span> }
            <h3>{{ p.name }}</h3>
            <p class="price"><b>{{ p.priceMinor ? money(p.priceMinor, p.currency) : 'Gratuit' }}</b>@if (p.priceMinor) { <span>/ {{ p.interval === 'YEARLY' ? 'an' : 'mois' }}</span> }</p>
            @if (p.interval === 'YEARLY') { <p class="caption">soit {{ money(Math.round(p.priceMinor / 12), p.currency) }} par mois</p> } @else { <p class="caption">&nbsp;</p> }
            <ul class="feats">
              @for (f of features; track f.code) {
                <li [class.off]="!p.features.includes(f.code)"><app-icon [name]="p.features.includes(f.code) ? 'Check' : 'Minus'" [size]="15" />{{ f.label }}</li>
              }
            </ul>
            @if (current()?.planId === p.planId || (!current() && p.priceMinor === 0)) {
              <app-button variant="secondary" [block]="true" [disabled]="true">Votre offre actuelle</app-button>
            } @else if (p.priceMinor > 0) {
              <app-button [variant]="p.code === 'SERENITY' ? 'primary' : 'secondary'" [block]="true" [busy]="subscribing() === p.planId" (click)="subscribe(p)">Choisir {{ p.name }}</app-button>
            } @else {
              <span></span>
            }
          </article>
        }
      </section>

      <div class="lower">
        <app-card appReveal>
          <app-card-head title="Paiements" icon="CreditCard" />
          <ul class="rows">
            @for (pay of payments(); track pay.paymentId) {
              <li>
                <span class="pi" [class.sub]="pay.purpose === 'SUBSCRIPTION'"><app-icon [name]="pay.purpose === 'SUBSCRIPTION' ? 'Repeat' : 'Video'" [size]="15" /></span>
                <span class="grow small">{{ pay.purpose === 'SUBSCRIPTION' ? 'Abonnement' : 'Séance' }} · {{ date(pay.createdAt) }}</span>
                <span class="strong small">{{ money(pay.amountMinor, pay.currency) }}</span>
                <app-badge [tone]="pay.status === 'SUCCEEDED' ? 'positive' : pay.status === 'FAILED' ? 'critical' : 'neutral'">{{ humanise(pay.status) }}</app-badge>
              </li>
            } @empty { <li class="caption">Aucun paiement pour l’instant.</li> }
          </ul>
        </app-card>
        <app-card appReveal="1">
          <app-card-head title="Factures" icon="Receipt" subtitle="Les factures sont conservées dix ans (obligation légale)." />
          <ul class="rows">
            @for (inv of invoices(); track inv.invoiceId) {
              <li><span class="mono small">{{ inv.number }}</span><span class="grow caption">{{ date(inv.issuedAt) }}</span><span class="strong small">{{ money(inv.amountMinor, inv.currency) }}</span><button type="button" class="dl" (click)="downloadInvoice(inv)" [attr.aria-label]="'Télécharger la facture ' + inv.number"><app-icon name="Download" [size]="15" /></button></li>
            } @empty { <li class="caption">Aucune facture.</li> }
          </ul>
        </app-card>
      </div>
    </div>

    @if (cancelling(); as sub) {
      <app-confirm title="Ne pas renouveler l’abonnement ?" [message]="'Vous gardez ' + planName(sub.planId) + ' jusqu’au ' + date(sub.currentPeriodEnd) + '.'"
        consequence="Ensuite, l’assistant, les tendances et la bibliothèque complète se mettent en pause. Votre journal, vos messages et vos séances restent intacts."
        confirmLabel="Ne pas renouveler" [busy]="busy()" (confirmed)="cancel(sub)" (cancelled)="cancelling.set(null)" />
    }
  `,
  styles: `
    .promise { margin-bottom: var(--s-6); font-size: var(--t-body); align-items: center; }
    .current { display: flex; align-items: center; gap: var(--s-6); padding: var(--s-6) var(--s-8); margin-bottom: var(--s-6); }
    .current h2 { display: flex; align-items: center; gap: 10px; font-size: 26px; margin: 2px 0 4px; }
    .period { height: 8px; border-radius: 999px; background: var(--glass); margin: 12px 0 6px; overflow: hidden; max-width: 420px; }
    .period i { display: block; height: 100%; border-radius: 999px; background: var(--grad); animation: grow-x 1.2s var(--ease-out) both; transform-origin: left; }
    @keyframes grow-x { from { transform: scaleX(0); } }
    .plans { display: grid; grid-template-columns: repeat(3, 1fr); gap: var(--s-5); margin-bottom: var(--s-8); align-items: stretch; }
    .plan { position: relative; display: flex; flex-direction: column; gap: 8px; padding: var(--s-6); border-radius: 26px; background: var(--surface); border: 1.5px solid var(--line); box-shadow: var(--shadow-sm); }
    .plan.star { border-color: var(--accent); box-shadow: var(--shadow-lg); }
    .plan.mine { background: var(--grad-soft); }
    .ribbon { position: absolute; top: -12px; right: 20px; padding: 4px 12px; border-radius: 999px; background: var(--grad); color: #fff; font-size: 12px; font-weight: 700; }
    .ribbon.save { background: linear-gradient(135deg, #3fbf8a, #5ec2c9); }
    .plan h3 { font-size: 20px; }
    .price b { font-size: 36px; letter-spacing: -0.04em; font-family: var(--font-display); }
    .price span { color: var(--ink-tertiary); margin-left: 4px; }
    .feats { display: grid; gap: 8px; margin: 10px 0 18px; flex: 1; }
    .feats li { display: flex; gap: 8px; align-items: center; font-size: 14px; }
    .feats app-icon { color: var(--positive); flex: none; }
    .feats li.off { color: var(--ink-tertiary); }
    .feats li.off app-icon { color: var(--line-strong); }
    .lower { display: grid; grid-template-columns: 1fr 1fr; gap: var(--s-5); }
    .rows { display: grid; gap: 4px; }
    .rows li { display: flex; align-items: center; gap: 10px; padding: 8px 10px; border-radius: 12px; }
    .rows li:hover { background: var(--surface-hover); }
    .pi { width: 30px; height: 30px; border-radius: 10px; display: grid; place-items: center; background: var(--accent-tint); color: var(--accent-ink); }
    .pi.sub { background: var(--positive-tint); color: var(--positive); }
    .dl { width: 32px; height: 32px; border-radius: 10px; border: 0; background: var(--surface-sunken); cursor: pointer; display: grid; place-items: center; color: var(--ink-secondary); }
    .dl:hover { background: var(--accent-tint); color: var(--accent-ink); }
    @media (max-width: 1000px) { .plans, .lower { grid-template-columns: 1fr; } }
  `,
})
export class Billing {
  private readonly api = inject(Api);
  private readonly toasts = inject(Toasts);

  protected readonly date = date;
  protected readonly money = money;
  protected readonly humanise = humanise;
  protected readonly features = FEATURES;
  protected readonly Math = Math;

  protected readonly plans = signal<Plan[]>([]);
  protected readonly subscriptions = signal<Subscription[]>([]);
  protected readonly payments = signal<Payment[]>([]);
  protected readonly invoices = signal<Invoice[]>([]);
  protected readonly subscribing = signal<string | null>(null);
  protected readonly cancelling = signal<Subscription | null>(null);
  protected readonly busy = signal(false);

  protected readonly current = computed(() => this.subscriptions().find((s) => ['ACTIVE', 'TRIALING', 'PAST_DUE'].includes(s.status)));

  constructor() {
    this.api.get<Plan[]>('/billing/plans').subscribe({ next: (l) => this.plans.set(l), error: () => {} });
    this.reload();
    this.api.get<Payment[]>('/billing/payments').subscribe({ next: (l) => this.payments.set([...l].sort((a, b) => b.createdAt.localeCompare(a.createdAt))), error: () => {} });
    this.api.get<Invoice[]>('/billing/invoices').subscribe({ next: (l) => this.invoices.set(l), error: () => {} });
  }

  private reload(): void {
    this.api.get<Subscription[]>('/billing/subscriptions').subscribe({ next: (l) => this.subscriptions.set(l), error: () => {} });
  }

  protected planName(planId: string): string {
    return this.plans().find((p) => p.planId === planId)?.name ?? 'Votre offre';
  }

  protected periodPct(sub: Subscription): number {
    const a = new Date(sub.currentPeriodStart ?? Date.now()).getTime(), b = new Date(sub.currentPeriodEnd ?? Date.now()).getTime();
    return b > a ? Math.min(100, Math.max(0, ((Date.now() - a) / (b - a)) * 100)) : 0;
  }

  protected daysLeft(sub: Subscription): number {
    return Math.max(0, Math.ceil((new Date(sub.currentPeriodEnd ?? Date.now()).getTime() - Date.now()) / 86_400_000));
  }

  protected subscribe(plan: Plan): void {
    this.subscribing.set(plan.planId);
    this.api.post<Subscription>('/billing/subscriptions', { planId: plan.planId }).subscribe({
      next: () => {
        this.subscribing.set(null);
        this.reload();
        this.toasts.success(`Vous êtes passé·e à l’offre ${plan.name}. (Maquette : aucun paiement réel.)`);
      },
      error: (e) => {
        this.subscribing.set(null);
        this.toasts.error(describe(e));
      },
    });
  }

  protected cancel(sub: Subscription): void {
    this.busy.set(true);
    this.api.post<Subscription>(`/billing/subscriptions/${sub.subscriptionId}/cancel`).subscribe({
      next: () => {
        this.busy.set(false);
        this.cancelling.set(null);
        this.reload();
        this.toasts.success('L’abonnement ne sera pas renouvelé.');
      },
      error: (e) => {
        this.busy.set(false);
        this.cancelling.set(null);
        this.toasts.error(describe(e));
      },
    });
  }

  protected downloadInvoice(inv: Invoice): void {
    this.toasts.info(`Facture ${inv.number} : dans l’application réelle, le PDF se télécharge ici.`);
  }
}
