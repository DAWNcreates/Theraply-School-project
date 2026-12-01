import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Api } from '../../core/api';
import { date, humanise, patientLabel } from '../../core/format';
import { SCOPES } from '../../core/vocab';
import { Badge, Card, Empty, Skeleton } from '../../ui/surfaces';
import { Icon } from '../../ui/icon';
import { ATTENTION_WORDS, PatientSummary } from './workspace';

type Filter = 'all' | 'attention';

/**
 * The caseload.
 *
 * <p>One row per patient in active care. What each row shows is exactly what the patient chose to
 * share — the scopes are listed, so a therapist can see at a glance why a section of someone's
 * workspace is missing without opening it.
 */
@Component({
  selector: 'app-therapist-patients',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, Card, Badge, Empty, Skeleton, Icon],
  template: `
    <div class="page">
      <div class="page-head">
        <div>
          <h1>Patients</h1>
          <p>Everyone currently in your care, and what each of them shares with you.</p>
        </div>
      </div>

      <div class="toolbar">
        <div class="segmented" role="tablist">
          <button role="tab" [class.on]="filter() === 'all'" (click)="filter.set('all')">
            All <span class="count">{{ patients().length }}</span>
          </button>
          <button
            role="tab"
            [class.on]="filter() === 'attention'"
            (click)="filter.set('attention')"
          >
            Worth a look <span class="count">{{ flagged() }}</span>
          </button>
        </div>
        <input
          class="search"
          type="search"
          [ngModel]="query()"
          (ngModelChange)="query.set($event)"
          placeholder="Find by reference"
          aria-label="Find a patient by reference"
        />
      </div>

      @if (loading()) {
        <div class="stack">
          <app-skeleton [height]="72" />
          <app-skeleton [height]="72" />
          <app-skeleton [height]="72" />
        </div>
      } @else if (!patients().length) {
        <app-card>
          <app-empty
            icon="Users"
            title="No patients yet"
            hint="When a patient chooses you as their therapist, they appear here."
          />
        </app-card>
      } @else if (!visible().length) {
        <app-card>
          <app-empty
            icon="SearchX"
            title="Nobody matches"
            hint="Try another reference or filter."
          />
        </app-card>
      } @else {
        <app-card [pad]="false">
          <ul class="list">
            @for (patient of visible(); track patient.patientId) {
              <li>
                <a [routerLink]="['/therapist/patients', patient.patientId]">
                  <span class="avatar">{{ patient.patientId.slice(0, 2).toUpperCase() }}</span>
                  <div class="grow">
                    <p class="strong">{{ label(patient.patientId) }}</p>
                    <p class="caption">
                      In your care since {{ date(patient.relationshipStartedAt) }}
                    </p>
                    <div class="row wrap chips">
                      @for (scope of scopes; track scope.value) {
                        <span
                          class="scope"
                          [class.off]="!(patient.grantedScopes ?? []).includes(scope.value)"
                        >
                          <app-icon
                            [name]="
                              (patient.grantedScopes ?? []).includes(scope.value)
                                ? 'Check'
                                : 'Minus'
                            "
                            [size]="11"
                          />
                          {{ humanise(scope.value) }}
                        </span>
                      }
                    </div>
                  </div>
                  <div class="flags">
                    @for (flag of patient.attention ?? []; track flag.reason) {
                      <app-badge [tone]="words(flag.reason).tone">
                        <app-icon [name]="words(flag.reason).icon" [size]="12" />
                        {{ words(flag.reason).label }}
                      </app-badge>
                    }
                  </div>
                  <app-icon name="ChevronRight" [size]="16" />
                </a>
              </li>
            }
          </ul>
        </app-card>
        <p class="caption" style="margin-top: var(--s-3)">
          Flags are fixed rules — a missed check-in, an overdue worksheet, an open safety flag — not
          a judgement about how anyone is doing.
        </p>
      }
    </div>
  `,
  styles: `
    .toolbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--s-3);
      margin-bottom: var(--s-4);
      flex-wrap: wrap;
    }
    .segmented {
      display: inline-flex;
      padding: 3px;
      background: var(--surface-sunken);
      border-radius: var(--r-pill);
    }
    .segmented button {
      border: 0;
      background: transparent;
      padding: 6px var(--s-4);
      border-radius: var(--r-pill);
      font-size: var(--t-small);
      font-weight: 500;
      color: var(--ink-secondary);
      cursor: pointer;
    }
    .segmented button.on {
      background: var(--surface);
      color: var(--ink);
      box-shadow: var(--shadow-sm);
    }
    .count {
      color: var(--ink-tertiary);
      margin-left: 2px;
    }
    .search {
      height: 36px;
      width: min(260px, 100%);
      border: 1px solid var(--line-strong);
      border-radius: var(--r-pill);
      padding: 0 var(--s-4);
      background: var(--surface);
    }
    .search:focus {
      outline: none;
      border-color: var(--accent);
      box-shadow: var(--ring);
    }
    .list li + li {
      border-top: 1px solid var(--line);
    }
    .list a {
      display: flex;
      align-items: center;
      gap: var(--s-4);
      padding: var(--s-4) var(--s-5);
      color: inherit;
    }
    .list a:hover {
      background: var(--surface-hover);
      text-decoration: none;
    }
    .avatar {
      width: 40px;
      height: 40px;
      border-radius: 50%;
      background: var(--accent-tint);
      color: var(--accent-ink);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-size: 12px;
      font-weight: 700;
      flex: none;
    }
    .chips {
      gap: var(--s-1);
      margin-top: var(--s-2);
    }
    .scope {
      display: inline-flex;
      align-items: center;
      gap: 3px;
      font-size: 11px;
      color: var(--accent-ink);
      background: var(--accent-wash);
      border-radius: var(--r-xs);
      padding: 1px 6px;
    }
    .scope.off {
      color: var(--ink-tertiary);
      background: var(--surface-sunken);
    }
    .flags {
      display: flex;
      flex-direction: column;
      align-items: flex-end;
      gap: var(--s-1);
    }
    @media (max-width: 640px) {
      .flags {
        display: none;
      }
    }
  `,
})
export class TherapistPatients {
  private readonly api = inject(Api);

  protected readonly date = date;
  protected readonly humanise = humanise;
  protected readonly label = patientLabel;
  protected readonly scopes = SCOPES;

  protected readonly patients = signal<PatientSummary[]>([]);
  protected readonly loading = signal(true);
  protected readonly filter = signal<Filter>('all');
  protected readonly query = signal('');

  protected readonly flagged = computed(
    () => this.patients().filter((p) => (p.attention ?? []).length > 0).length,
  );

  protected readonly visible = computed(() => {
    const q = this.query()
      .trim()
      .toLowerCase()
      .replace(/^patient\s*/, '');
    return this.patients()
      .filter((p) => this.filter() === 'all' || (p.attention ?? []).length > 0)
      .filter((p) => !q || p.patientId.toLowerCase().startsWith(q))
      .sort((a, b) => (b.attention?.length ?? 0) - (a.attention?.length ?? 0));
  });

  constructor() {
    this.api.get<PatientSummary[]>('/workspace/patients').subscribe({
      next: (list) => {
        this.patients.set(list);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }

  protected words(reason: string) {
    return (
      ATTENTION_WORDS[reason] ?? { label: humanise(reason), icon: 'Flag', tone: 'neutral' as const }
    );
  }
}
