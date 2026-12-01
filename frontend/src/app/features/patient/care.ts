import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Api, describe } from '../../core/api';
import { date, humanise, initials, money } from '../../core/format';
import { Toasts } from '../../core/toast';
import type { MatchRun, MyCare, Recommendation, TherapistProfile } from '../../core/models';
import { SCOPES } from '../../core/vocab';
import { Button } from '../../ui/button';
import { Confirm, Dialog } from '../../ui/dialog';
import { Field, Toggle } from '../../ui/field';
import { Badge, Card, CardHead, Empty } from '../../ui/surfaces';
import { Icon } from '../../ui/icon';

/**
 * Finding, keeping and changing a therapist.
 *
 * <p>Two things get unusual treatment here. Matching shows its working — the per-factor breakdown
 * and the backend's own disclaimer — because a recommendation someone cannot interrogate is just
 * an assertion. And the sharing scopes are presented as five separate decisions with plain
 * descriptions of what each one exposes, since that is exactly how the backend enforces them.
 */
@Component({
  selector: 'app-care',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, Button, Field, Toggle, Card, CardHead, Badge, Empty, Icon, Dialog, Confirm],
  template: `
    <div class="page">
      <div class="page-head">
        <div>
          <h1>My therapist</h1>
          <p>Who you are working with, and what they can see.</p>
        </div>
      </div>

      @if (loading()) {
        <p class="muted">Loading…</p>
      } @else if (active(); as relationship) {
        <div class="layout">
          <div class="stack-lg">
            <app-card>
              <div class="row" style="gap: var(--s-4)">
                <span class="avatar">{{ initials(therapist()?.displayName) }}</span>
                <div class="grow">
                  <h2>{{ therapist()?.displayName || 'Your therapist' }}</h2>
                  <p class="small muted">
                    {{ (therapist()?.specializations ?? []).map(humanise).join(' · ') }}
                  </p>
                  <p class="caption">Working together since {{ date(relationship.startedAt) }}</p>
                </div>
              </div>

              @if (therapist()?.bio) {
                <p class="muted" style="margin-top: var(--s-4)">{{ therapist()?.bio }}</p>
              }

              <div class="row wrap" style="margin-top: var(--s-4)">
                <app-button icon="MessageCircle" routerLink="/app/messages">Message</app-button>
                <app-button icon="CalendarDays" routerLink="/app/appointments">Book a session</app-button>
                <app-button variant="quiet" icon="Repeat" (click)="changing.set(true)">
                  Change therapist
                </app-button>
              </div>
            </app-card>

            <app-card>
              <app-card-head
                title="What they can see"
                icon="Eye"
                subtitle="Each of these is separate, and you can change it at any time."
              />
              <div class="stack">
                @for (scope of scopes; track scope.value) {
                  <div class="scope">
                    <div class="grow">
                      <p class="strong small">{{ scope.label }}</p>
                      <p class="caption">{{ scope.explains }}</p>
                    </div>
                    <app-toggle
                      [checked]="hasScope(scope.value)"
                      [label]="scope.label"
                      [changed]="scopeChanged(scope.value)"
                    />
                  </div>
                }
              </div>
              <div class="notice" style="margin-top: var(--s-4)">
                <app-icon name="Info" [size]="16" />
                <span>
                  Your journal is not in this list. Entries stay private unless you share a specific
                  one from the journal page.
                </span>
              </div>
            </app-card>
          </div>

          <app-card>
            <p class="eyebrow">Ending this</p>
            <p class="small muted" style="margin: var(--s-3) 0">
              You can end the relationship at any time. Their access stops immediately. Your own
              data stays with you, and their clinical notes stay with them.
            </p>
            <app-button variant="danger-quiet" icon="UserMinus" (click)="ending.set(true)">
              End relationship
            </app-button>
          </app-card>
        </div>
      } @else {
        <!-- no therapist yet -->
        @if (!run()) {
          <app-card>
            <app-empty
              icon="HeartHandshake"
              title="Let's find you someone"
              hint="We score every available therapist against what you told us and show you why each one came up."
            >
              <app-button variant="primary" size="lg" [busy]="matching()" (click)="findMatches()">
                Find matches
              </app-button>
            </app-empty>
          </app-card>
        } @else {
          <div class="row-between" style="margin-bottom: var(--s-4)">
            <p class="small muted">
              {{ run()!.recommendations.length }} suggestions · algorithm
              {{ run()!.algorithmVersion }}
            </p>
            <app-button size="sm" icon="RefreshCw" [busy]="matching()" (click)="findMatches()">
              Run again
            </app-button>
          </div>

          <div class="notice notice-accent" style="margin-bottom: var(--s-5)">
            <app-icon name="Info" [size]="18" />
            <span>{{ run()!.disclaimer }}</span>
          </div>

          <div class="stack">
            @for (match of run()!.recommendations; track match.therapistId) {
              <app-card>
                <div class="row" style="gap: var(--s-4); align-items: flex-start">
                  <span class="avatar">{{ initials(match.displayName) }}</span>
                  <div class="grow">
                    <div class="row-between">
                      <div>
                        <p class="strong">{{ match.displayName }}</p>
                        <p class="caption">
                          {{ (match.specializations ?? []).slice(0, 3).map(humanise).join(' · ') }}
                          @if (match.yearsExperience) {
                            · {{ match.yearsExperience }} years
                          }
                        </p>
                      </div>
                      <app-badge tone="accent">{{ percent(match.score) }} match</app-badge>
                    </div>

                    @if (match.reasons?.length) {
                      <ul class="reasons">
                        @for (reason of match.reasons; track reason) {
                          <li>
                            <app-icon name="Check" [size]="14" />
                            {{ reason }}
                          </li>
                        }
                      </ul>
                    }

                    <div class="row wrap" style="margin-top: var(--s-3)">
                      @if (match.lowestPriceMinor) {
                        <app-badge tone="neutral">
                          From {{ money(match.lowestPriceMinor, match.currency) }}
                        </app-badge>
                      }
                      @for (language of match.languages ?? []; track language) {
                        <app-badge tone="neutral">{{ language.toUpperCase() }}</app-badge>
                      }
                    </div>

                    <div class="row" style="margin-top: var(--s-4)">
                      <app-button variant="primary" (click)="choose(match)">Choose</app-button>
                      <app-button variant="quiet" (click)="explain.set(match)">
                        Why this match?
                      </app-button>
                    </div>
                  </div>
                </div>
              </app-card>
            }
          </div>
        }
      }
    </div>

    @if (explain(); as match) {
      <app-dialog
        title="Why {{ match.displayName }}?"
        subtitle="Each factor, its weight, and how this therapist scored."
        (dismissed)="explain.set(null)"
      >
        <div class="stack">
          @for (factor of factorList(match); track factor.name) {
            <div>
              <div class="row-between small">
                <span class="strong">{{ humanise(factor.name) }}</span>
                <span class="muted">
                  {{ percent(factor.score) }} · weight {{ percent(factor.weight) }}
                </span>
              </div>
              <span class="meter"><span class="fill" [style.width.%]="factor.score * 100"></span></span>
            </div>
          }
        </div>
        <p class="caption" style="margin-top: var(--s-5)">
          Scores are computed from what you told us, not from anything about other patients. A
          factor that could not be computed is left out and its weight shared among the rest.
        </p>
      </app-dialog>
    }

    @if (choosing(); as match) {
      <app-dialog
        title="Start with {{ match.displayName }}"
        subtitle="Choose what they can see. You can change this whenever you like."
        (dismissed)="choosing.set(null)"
      >
        <div class="stack">
          @for (scope of scopes; track scope.value) {
            <div class="scope">
              <div class="grow">
                <p class="strong small">{{ scope.label }}</p>
                <p class="caption">{{ scope.explains }}</p>
              </div>
              <app-toggle
                [checked]="draftScopes().includes(scope.value)"
                [label]="scope.label"
                [changed]="draftScopeChanged(scope.value)"
              />
            </div>
          }
        </div>
        <div footer>
          <app-button variant="quiet" (click)="choosing.set(null)">Cancel</app-button>
          <app-button variant="primary" [busy]="starting()" (click)="confirmChoice()">
            Start working together
          </app-button>
        </div>
      </app-dialog>
    }

    @if (changing()) {
      <app-dialog
        title="Change therapist"
        subtitle="We will suggest others. Your current therapist is not told your reason."
        (dismissed)="changing.set(false)"
      >
        <app-field
          label="Why are you looking for a change?"
          optional
          hint="This is private to you and the platform — your therapist never sees it."
        >
          <textarea [(ngModel)]="changeReason" name="reason" rows="3"></textarea>
        </app-field>
        <div footer>
          <app-button variant="quiet" (click)="changing.set(false)">Cancel</app-button>
          <app-button variant="primary" [busy]="starting()" (click)="requestChange()">
            Show me other therapists
          </app-button>
        </div>
      </app-dialog>
    }

    @if (ending()) {
      <app-confirm
        title="End this relationship?"
        message="Their access to your data stops immediately. Your journal, check-ins and goals stay with you."
        confirmLabel="End relationship"
        [busy]="starting()"
        (confirmed)="endRelationship()"
        (cancelled)="ending.set(false)"
      />
    }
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
    .avatar {
      width: 52px;
      height: 52px;
      border-radius: 50%;
      background: var(--accent-tint);
      color: var(--accent-ink);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-weight: 600;
      font-size: var(--t-lead);
      flex: none;
    }
    .scope {
      display: flex;
      align-items: center;
      gap: var(--s-4);
      padding: var(--s-3) var(--s-4);
      border: 1px solid var(--line);
      border-radius: var(--r-md);
    }
    .reasons {
      display: flex;
      flex-direction: column;
      gap: var(--s-1);
      margin-top: var(--s-3);
    }
    .reasons li {
      display: flex;
      align-items: center;
      gap: var(--s-2);
      font-size: var(--t-small);
      color: var(--ink-secondary);
    }
    .reasons app-icon {
      color: var(--positive);
    }
    .meter {
      display: block;
      height: 6px;
      border-radius: var(--r-pill);
      background: var(--surface-sunken);
      margin-top: var(--s-2);
      overflow: hidden;
    }
    .fill {
      display: block;
      height: 100%;
      background: var(--accent);
      border-radius: var(--r-pill);
    }
  `,
})
export class Care {
  private readonly api = inject(Api);
  private readonly toasts = inject(Toasts);

  protected readonly humanise = humanise;
  protected readonly initials = initials;
  protected readonly money = money;
  protected readonly date = date;
  protected readonly scopes = SCOPES;

  protected readonly loading = signal(true);
  protected readonly care = signal<MyCare | null>(null);
  protected readonly therapist = signal<TherapistProfile | null>(null);
  protected readonly run = signal<MatchRun | null>(null);
  protected readonly matching = signal(false);
  protected readonly starting = signal(false);

  protected readonly explain = signal<Recommendation | null>(null);
  protected readonly choosing = signal<Recommendation | null>(null);
  protected readonly changing = signal(false);
  protected readonly ending = signal(false);
  protected readonly draftScopes = signal<string[]>([]);
  protected changeReason = '';

  /** Set when a therapist change is in flight: the selection then goes through that request. */
  private changeRequestId: string | null = null;

  protected readonly active = computed(() => this.care()?.active);

  constructor() {
    this.load();
  }

  private load(): void {
    this.api.get<MyCare>('/care/relationships/me').subscribe({
      next: (care) => {
        this.care.set(care);
        this.draftScopes.set(care.defaultScopes ?? []);
        this.loading.set(false);
        const therapistId = care.active?.therapistId;
        if (therapistId) {
          this.api.get<TherapistProfile>(`/therapists/${therapistId}`).subscribe({
            next: (t) => this.therapist.set(t),
            error: () => {},
          });
        }
      },
      error: () => this.loading.set(false),
    });
  }

  protected percent(value: number | undefined): string {
    return `${Math.round((value ?? 0) * 100)}%`;
  }

  protected factorList(match: Recommendation): { name: string; weight: number; score: number }[] {
    return Object.entries(match.factors ?? {}).map(([name, f]) => ({
      name,
      weight: f.weight,
      score: f.score,
    }));
  }

  protected hasScope(scope: string): boolean {
    return (this.active()?.grantedScopes ?? []).includes(scope as never);
  }

  protected scopeChanged(scope: string): (value: boolean) => void {
    return (value) => {
      const relationship = this.active();
      if (!relationship) {
        return;
      }
      const current = new Set(relationship.grantedScopes ?? []);
      if (value) {
        current.add(scope as never);
      } else {
        current.delete(scope as never);
      }
      this.api
        .put(`/care/relationships/${relationship.relationshipId}/scopes`, {
          scopes: [...current],
        })
        .subscribe({
          next: () => {
            this.load();
            this.toasts.success(value ? 'Access granted.' : 'Access removed.');
          },
          error: (e) => this.toasts.error(describe(e)),
        });
    };
  }

  protected draftScopeChanged(scope: string): (value: boolean) => void {
    return (value) => {
      const current = this.draftScopes();
      this.draftScopes.set(
        value ? [...new Set([...current, scope])] : current.filter((s) => s !== scope),
      );
    };
  }

  protected findMatches(): void {
    this.matching.set(true);
    this.api.post<MatchRun>('/matching/runs', {}).subscribe({
      next: (run) => {
        this.run.set(run);
        this.matching.set(false);
      },
      error: (e) => {
        this.matching.set(false);
        this.toasts.error(describe(e));
      },
    });
  }

  protected choose(match: Recommendation): void {
    this.choosing.set(match);
  }

  protected confirmChoice(): void {
    const match = this.choosing();
    if (!match) {
      return;
    }
    this.starting.set(true);

    // A change of therapist goes through the change request, so the switch is atomic on the
    // backend: the old relationship ends and the new one starts in one call.
    const call = this.changeRequestId
      ? this.api.post(`/matching/change-requests/${this.changeRequestId}/select`, {
          therapistId: match.therapistId,
          scopes: this.draftScopes(),
        })
      : this.api.post('/care/relationships', {
          therapistId: match.therapistId,
          scopes: this.draftScopes(),
        });

    call.subscribe({
      next: () => {
        this.starting.set(false);
        this.choosing.set(null);
        this.changeRequestId = null;
        this.run.set(null);
        this.load();
        this.toasts.success(`You are now working with ${match.displayName}.`);
      },
      error: (e) => {
        this.starting.set(false);
        this.toasts.error(describe(e));
      },
    });
  }

  protected requestChange(): void {
    this.starting.set(true);
    this.api
      .post<{ request: { requestId: string }; run: MatchRun }>('/matching/change-requests', {
        reason: this.changeReason.trim() || undefined,
      })
      .subscribe({
        next: (response) => {
          this.starting.set(false);
          this.changing.set(false);
          this.changeRequestId = response.request.requestId;
          this.run.set(response.run);
          this.care.update((care) => (care ? { ...care, active: undefined } : care));
          this.changeReason = '';
        },
        error: (e) => {
          this.starting.set(false);
          this.toasts.error(describe(e));
        },
      });
  }

  protected endRelationship(): void {
    const relationship = this.active();
    if (!relationship) {
      return;
    }
    this.starting.set(true);
    this.api
      .post(`/care/relationships/${relationship.relationshipId}/end`, { reasonCode: 'PATIENT_ENDED' })
      .subscribe({
        next: () => {
          this.starting.set(false);
          this.ending.set(false);
          this.load();
          this.toasts.success('Relationship ended.');
        },
        error: (e) => {
          this.starting.set(false);
          this.ending.set(false);
          this.toasts.error(describe(e));
        },
      });
  }
}
