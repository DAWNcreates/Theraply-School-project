import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Api, ApiError, describe } from '../../core/api';
import { capital, date, dateTime, friendlyDay, humanise, patientLabel, time } from '../../core/format';
import type { CheckIn, Goal, JournalEntry, PatientProfile, Relationship, TherapySession } from '../../core/models';
import { Toasts } from '../../core/toast';
import { SCOPES, SCOPE_FOR_THERAPIST } from '../../core/vocab';
import { Avatar } from '../../ui/avatar';
import { Button } from '../../ui/button';
import { Dialog } from '../../ui/dialog';
import { Icon } from '../../ui/icon';
import { ChartPoint, LineChart } from '../../ui/line-chart';
import { Reveal } from '../../ui/motion';
import { Badge, Card, CardHead, Empty, Skeleton } from '../../ui/surfaces';
import { MoodFace } from '../../ui/visuals';
import { AssignWorksheet, ReviewWorksheet, WORKSHEET_STATUS, WorksheetAssignment, WorksheetTemplate, isOverdue, worksheetTone } from './worksheet-dialogs';
import { ATTENTION_WORDS, AttentionFlag } from './workspace';

interface AppointmentView {
  appointmentId: string;
  patientId: string;
  startsAt: string;
  endsAt: string;
  format: string;
  status: string;
}

interface PatientWorkspace {
  patientId: string;
  grantedScopes: string[];
  relationshipStartedAt: string;
  sessions: AppointmentView[];
  attention: AttentionFlag[];
  intakeVisible: boolean;
  moodVisible: boolean;
  goalsVisible: boolean;
  worksheetsVisible: boolean;
  sessionSummariesVisible: boolean;
  intake?: PatientProfile;
}

interface GoalReview {
  reviewId: string;
  therapistId: string;
  comment: string;
  createdAt: string;
}

interface Activity {
  activityId: string;
  title: string;
  kind: 'HABIT' | 'TASK';
  recurrence?: string;
  targetCount?: number;
  done?: number;
}

type Tab = 'overview' | 'mood' | 'goals' | 'worksheets' | 'journal' | 'sessions';
type Metric = 'mood' | 'anxiety' | 'stress' | 'energy' | 'sleepHours';

const METRICS: { value: Metric; label: string; max: number; unit: string }[] = [
  { value: 'mood', label: 'Humeur', max: 10, unit: '/10' },
  { value: 'anxiety', label: 'Anxiété', max: 10, unit: '/10' },
  { value: 'stress', label: 'Stress', max: 10, unit: '/10' },
  { value: 'energy', label: 'Énergie', max: 10, unit: '/10' },
  { value: 'sleepHours', label: 'Sommeil', max: 12, unit: ' h' },
];

const END_REASONS = [
  { value: 'TREATMENT_COMPLETED', label: 'Le suivi est arrivé à son terme' },
  { value: 'REFERRED_ELSEWHERE', label: 'Orientation vers un confrère' },
  { value: 'CAPACITY', label: 'Je n’ai plus de disponibilité' },
  { value: 'OTHER', label: 'Autre raison' },
];

const SCOPE_ICON: Record<string, string> = { INTAKE: 'ClipboardList', MOOD: 'HeartPulse', GOALS: 'Target', WORKSHEETS: 'FileText', SESSION_SUMMARIES: 'ScrollText' };

/**
 * Un patient, dans la limite de ce qu'il a choisi de partager.
 *
 * <p>Chaque onglet n'existe que si le patient a accordé l'accès, et le dit quand ce n'est pas le
 * cas : « non partagé » et « rien pour l'instant » sont deux faits différents, et la page les garde
 * séparés. Le journal fait exception : aucun accès ne le couvre, seulement les entrées partagées une
 * à une. Les notes privées ne sont pas sur cette page : elles vivent dans leur propre espace, pour
 * que rien ici ne puisse être pris pour quelque chose que le patient voit.
 */
@Component({
  selector: 'app-patient-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, Avatar, Button, Dialog, Icon, LineChart, Reveal, Badge, Card, CardHead, Empty, Skeleton, MoodFace, AssignWorksheet, ReviewWorksheet],
  template: `
    <div class="page">
      <a routerLink="/therapist/patients" class="back"><app-icon name="ArrowLeft" [size]="15" /> Patients</a>

      @if (loading()) {
        <app-skeleton [height]="200" />
      } @else if (!ws()) {
        <app-empty icon="UserX" title="Ce dossier n’est pas accessible" hint="Le patient n’est pas suivi par vous, ou il a mis fin à la relation de soin. L’accès est retiré immédiatement dans ce cas." />
      } @else {
        <section class="head hero" appReveal data-note="patient.head">
          <app-avatar [who]="patientId" [size]="96" [live]="true" />
          <div class="grow">
            <h1>{{ label(patientId) }}</h1>
            <p class="muted">Suivi depuis le {{ date(ws()!.relationshipStartedAt) }}@if (nextSession(); as n) { · prochaine séance {{ friendlyDay(n.startsAt).toLowerCase() }} à {{ time(n.startsAt) }} }</p>
            <div class="scopes" data-note="patient.scopes">
              @for (s of scopes; track s.value) {
                <span class="sc" [class.on]="has(s.value)" [title]="scopeName[s.value] + ' — ' + (has(s.value) ? 'partagé' : 'non partagé')">
                  <app-icon [name]="scopeIcon(s.value)" [size]="14" /> {{ scopeName[s.value] }}
                </span>
              }
            </div>
          </div>
          <div class="actions">
            <app-button variant="primary" icon="MessageCircle" routerLink="/therapist/messages" [queryParams]="{ patient: patientId }">Écrire</app-button>
            <app-button variant="secondary" icon="LockKeyhole" routerLink="/therapist/notes" [queryParams]="{ patient: patientId }">Note privée</app-button>
            <button type="button" class="end" (click)="ending.set(true)">Mettre fin au suivi</button>
          </div>
        </section>

        @if (ws()!.attention.length) {
          <div class="flags" appReveal="1" data-note="patient.flags">
            @for (f of ws()!.attention; track f.reason) {
              <div class="flag" [attr.data-tone]="words(f.reason).tone">
                <span class="fi"><app-icon [name]="words(f.reason).icon" [size]="18" /></span>
                <div><p class="strong small">{{ words(f.reason).label }}</p>@if (f.detail) { <p class="small">{{ f.detail }}</p> }</div>
              </div>
            }
          </div>
        }

        <nav class="tabs" role="tablist" appReveal="2" data-note="patient.tabs">
          @for (t of tabs; track t.value) {
            <button type="button" role="tab" [attr.aria-selected]="tab() === t.value" [class.on]="tab() === t.value" [class.locked]="!visible(t.value)" (click)="open(t.value)">
              <app-icon [name]="visible(t.value) ? t.icon : 'Lock'" [size]="15" /> {{ t.label }}
            </button>
          }
        </nav>

        <div class="panel">
          @if (!visible(tab())) {
            <div class="locked-panel">
              <span class="lock"><app-icon name="EyeOff" [size]="28" /></span>
              <h2>{{ firstName() }} ne partage pas « {{ tabLabel() }} ».</h2>
              <p class="muted">C’est un choix du patient, réglable à tout moment depuis son espace. Vous pouvez en parler en séance si cela vous semble utile — sans insister.</p>
            </div>
          } @else {
            @switch (tab()) {
              @case ('overview') {
                <div class="ov">
                  <app-card appReveal>
                    <app-card-head title="Ce qui l’amène" icon="ClipboardList" subtitle="Réponses au questionnaire d’accueil." />
                    @if (!ws()!.intakeVisible) {
                      <p class="caption"><app-icon name="EyeOff" [size]="13" /> Questionnaire d’accueil non partagé.</p>
                    } @else if (ws()!.intake; as p) {
                      <dl class="intake">
                        <div><dt>Âge</dt><dd>{{ p.ageRange ? humanise(p.ageRange) : '—' }}</dd></div>
                        <div><dt>Motifs</dt><dd class="chips">@for (c of p.concerns ?? []; track c) { <span class="chip-soft">{{ humanise(c) }}</span> }</dd></div>
                        <div><dt>Objectifs</dt><dd class="chips">@for (g of p.goals ?? []; track g) { <span class="tag">{{ humanise(g) }}</span> }</dd></div>
                        <div><dt>Formats</dt><dd>{{ list(p.preferredFormats) }}</dd></div>
                        <div><dt>Ton</dt><dd>{{ p.communicationStyle ? humanise(p.communicationStyle) : '—' }}</dd></div>
                        @if (p.goalNotes) { <div class="quote"><dt>Avec ses mots</dt><dd>« {{ p.goalNotes }} »</dd></div> }
                      </dl>
                    } @else {
                      <p class="caption">Pas encore de réponses.</p>
                    }
                  </app-card>
                  <div class="stack-lg">
                    <app-card appReveal="1">
                      <app-card-head title="Dernier bilan" icon="HeartPulse" />
                      @if (!ws()!.moodVisible) {
                        <p class="caption"><app-icon name="EyeOff" [size]="13" /> Bilans non partagés.</p>
                      } @else if (checkIns()[0]; as c) {
                        <div class="last">
                          <app-mood-face [value]="c.mood ?? 5" [size]="72" />
                          <div><p class="big">{{ c.mood }}<small>/10</small></p><p class="caption">{{ capital(friendlyDay(c.occurredAt)) }} · anxiété {{ c.anxiety ?? '—' }}/10 · sommeil {{ c.sleepHours ?? '—' }} h</p></div>
                        </div>
                        <button type="button" class="link" (click)="open('mood')">Voir la courbe <app-icon name="ArrowRight" [size]="14" /></button>
                      } @else { <p class="caption">Aucun bilan pour l’instant.</p> }
                    </app-card>
                    <app-card appReveal="2">
                      <app-card-head title="Séances" icon="Video" />
                      <ul class="mini-sessions">
                        @for (s of ws()!.sessions.slice(0, 4); track s.appointmentId) {
                          <li><span class="d">{{ shortDate(s.startsAt) }}</span><span class="grow small">{{ humanise(s.format) }} · {{ time(s.startsAt) }}</span><app-badge [tone]="s.status === 'COMPLETED' ? 'positive' : s.status === 'REQUESTED' ? 'caution' : 'accent'">{{ humanise(s.status) }}</app-badge></li>
                        }
                      </ul>
                    </app-card>
                  </div>
                </div>
              }
              @case ('mood') {
                <app-card [raised]="true" appReveal>
                  <div class="chart-head">
                    <div><h2>{{ metricDef().label }}</h2><p class="small muted">{{ trendLine() }}</p></div>
                    <div class="seg">
                      @for (m of metrics; track m.value) { <button type="button" [class.on]="metric() === m.value" (click)="metric.set(m.value)">{{ m.label }}</button> }
                    </div>
                  </div>
                  @if (chart().length) {
                    @for (k of [metric()]; track k) {
                      <app-line-chart [points]="chart()" [label]="metricDef().label + ' — ' + label(patientId)" [min]="0" [max]="metricDef().max" [unit]="metricDef().unit" />
                    }
                  } @else { <app-empty icon="Activity" title="Pas encore de bilan" /> }
                </app-card>
                <app-card appReveal="1" class="mt">
                  <app-card-head title="Bilans récents" icon="History" />
                  <ul class="cis">
                    @for (c of checkIns().slice(0, 8); track c.checkInId) {
                      <li>
                        <app-mood-face [value]="c.mood ?? 5" [size]="34" />
                        <span class="small strong">{{ capital(friendlyDay(c.occurredAt)) }}</span>
                        <span class="vals caption">humeur {{ c.mood ?? '—' }} · anxiété {{ c.anxiety ?? '—' }} · stress {{ c.stress ?? '—' }} · sommeil {{ c.sleepHours ?? '—' }} h</span>
                        @if (c.note) { <span class="note small">« {{ c.note }} »</span> }
                      </li>
                    }
                  </ul>
                </app-card>
              }
              @case ('goals') {
                <div class="stack">
                  @for (g of goals(); track g.goalId; let i = $index) {
                    <article class="goal" [class.open]="expanded() === g.goalId" [appReveal]="i">
                      <button type="button" class="g-head" (click)="toggleGoal(g)">
                        <span class="gi" [class.done]="g.status === 'ACHIEVED'"><app-icon [name]="g.status === 'ACHIEVED' ? 'Trophy' : 'Target'" [size]="18" /></span>
                        <span class="grow"><span class="strong block">{{ g.title }}</span><span class="caption">{{ g.category }}{{ g.targetDate ? ' · échéance ' + date(g.targetDate) : '' }}</span></span>
                        <app-badge [tone]="g.status === 'ACHIEVED' ? 'positive' : g.status === 'ACTIVE' ? 'accent' : 'neutral'">{{ humanise(g.status) }}</app-badge>
                        <app-icon name="ChevronDown" [size]="18" class="chev" />
                      </button>
                      @if (expanded() === g.goalId) {
                        <div class="g-body">
                          <ul class="acts">
                            @for (a of activities(); track a.activityId) {
                              <li><span class="small strong grow">{{ a.title }}</span><span class="dots">@for (d of range(a.targetCount ?? 1); track d) { <i [class.on]="d < (a.done ?? 0)"></i> }</span></li>
                            } @empty { <li class="caption">Pas encore de petit pas.</li> }
                          </ul>
                          @for (r of goalReviews(); track r.reviewId) { <p class="review"><app-icon name="MessageSquareQuote" [size]="14" /> {{ r.comment }} <span class="caption">· {{ date(r.createdAt) }}</span></p> }
                          <div class="comment">
                            <textarea rows="2" [(ngModel)]="goalComment" placeholder="Un encouragement, une remarque — {{ firstName() }} le lira." aria-label="Commentaire"></textarea>
                            <app-button size="sm" variant="primary" icon="Send" [busy]="saving()" [disabled]="!goalComment.trim()" (click)="commentOn(g)">Envoyer</app-button>
                          </div>
                        </div>
                      }
                    </article>
                  } @empty { <app-empty icon="Target" title="Aucun objectif pour l’instant" /> }
                </div>
              }
              @case ('worksheets') {
                <div class="row-between ws-head"><p class="muted small">{{ assignments().length }} fiche{{ assignments().length > 1 ? 's' : '' }}</p><app-button size="sm" variant="primary" icon="Plus" (click)="assigning.set(true)">Confier une fiche</app-button></div>
                <div class="stack-sm">
                  @for (a of assignments(); track a.assignmentId; let i = $index) {
                    <div class="ws" [appReveal]="i">
                      <span class="wi"><app-icon name="FileText" [size]="18" /></span>
                      <span class="grow"><span class="strong small block">{{ templateTitle(a) }}</span><span class="caption">Confiée le {{ date(a.assignedAt) }}{{ a.dueAt ? ' · échéance ' + date(a.dueAt) : '' }}</span></span>
                      @if (overdue(a)) { <app-badge tone="caution">En retard</app-badge> }
                      <app-badge [tone]="tone(a.status)">{{ status[a.status] }}</app-badge>
                      @if (a.status === 'SUBMITTED' || a.status === 'REVIEWED') { <app-button size="sm" [variant]="a.status === 'SUBMITTED' ? 'primary' : 'quiet'" (click)="reviewing.set(a)">{{ a.status === 'SUBMITTED' ? 'Relire' : 'Voir' }}</app-button> }
                    </div>
                  } @empty { <app-empty icon="ClipboardList" title="Aucune fiche confiée" /> }
                </div>
              }
              @case ('journal') {
                <div class="notice notice-accent j-note"><app-icon name="Info" [size]="16" /><span>Seules les entrées que {{ firstName() }} a choisi de partager, une par une, apparaissent ici. Aucun réglage ne donne accès au reste du journal.</span></div>
                <div class="stack">
                  @for (e of journal(); track e.entryId; let i = $index) {
                    <article class="entry" [appReveal]="i">
                      <app-mood-face [value]="e.mood ?? 5" [size]="40" />
                      <div class="grow"><p class="strong">{{ e.title || 'Sans titre' }} <span class="caption">· {{ dateTime(e.createdAt) }}</span></p><p class="body">{{ e.body }}</p></div>
                    </article>
                  } @empty { <app-empty icon="NotebookPen" title="Aucune entrée partagée" hint="C’est fréquent, et c’est très bien ainsi." /> }
                </div>
              }
              @case ('sessions') {
                <div class="stack">
                  @for (s of sessions(); track s.sessionId; let i = $index) {
                    <article class="session" [appReveal]="i">
                      <div class="s-date"><b>{{ dayNum(s.scheduledStart) }}</b><span>{{ month(s.scheduledStart) }}</span></div>
                      <div class="grow">
                        <p class="strong small">{{ humanise(s.mode) }} · {{ time(s.scheduledStart) }} @if (s.durationSeconds) { <span class="caption">· {{ minutes(s.durationSeconds) }} min</span> }</p>
                        @if (summaries()[s.sessionId]) { <p class="small muted">{{ summaries()[s.sessionId] }}</p> } @else if (s.status === 'ENDED') { <p class="caption">Pas de résumé partagé.</p> } @else { <p class="caption">À venir</p> }
                      </div>
                      <app-badge [tone]="s.status === 'ENDED' ? 'positive' : s.status === 'LIVE' ? 'critical' : 'accent'">{{ s.status === 'ENDED' ? 'Terminée' : s.status === 'LIVE' ? 'En cours' : 'Prévue' }}</app-badge>
                    </article>
                  } @empty { <app-empty icon="Video" title="Aucune séance" /> }
                </div>
              }
            }
          }
        </div>
      }
    </div>

    @if (assigning()) { <app-assign-worksheet [patientId]="patientId" (dismissed)="assigning.set(false)" (assigned)="onAssigned($event)" /> }
    @if (reviewing(); as a) { <app-review-worksheet [assignment]="a" [template]="templates()[a.templateId]" (dismissed)="reviewing.set(null)" (reviewed)="replaceAssignment($event)" /> }
    @if (ending()) {
      <app-dialog [title]="'Mettre fin au suivi de ' + firstName() + ' ?'" subtitle="L’accès au dossier est retiré immédiatement ; vos notes privées sont conservées selon la durée légale." (dismissed)="ending.set(false)">
        <div class="reasons" role="radiogroup" aria-label="Raison">
          @for (r of endReasons; track r.value) { <label class="reason" [class.on]="endReason === r.value"><input type="radio" name="reason" [value]="r.value" [(ngModel)]="endReason" /> {{ r.label }}</label> }
        </div>
        <div footer>
          <app-button variant="quiet" (click)="ending.set(false)">Annuler</app-button>
          <app-button variant="danger" [busy]="saving()" (click)="endCare()">Mettre fin au suivi</app-button>
        </div>
      </app-dialog>
    }
  `,
  styles: `
    .back { display: inline-flex; align-items: center; gap: 6px; font-weight: 600; color: var(--ink-secondary); margin-bottom: var(--s-4); }
    .head { display: flex; gap: var(--s-6); align-items: center; padding: var(--s-6) var(--s-8); }
    .head h1 { font-size: 34px; }
    .scopes { display: flex; flex-wrap: wrap; gap: 6px; margin-top: var(--s-3); }
    .sc { display: inline-flex; align-items: center; gap: 5px; font-size: 12px; font-weight: 650; padding: 4px 10px; border-radius: 999px; background: var(--glass); color: var(--ink-tertiary); text-decoration: line-through; text-decoration-color: color-mix(in srgb, var(--ink-tertiary) 50%, transparent); }
    .sc.on { background: var(--surface); color: var(--accent-ink); text-decoration: none; box-shadow: var(--shadow-sm); }
    .actions { display: grid; gap: 8px; justify-items: stretch; }
    .end { border: 0; background: none; color: var(--ink-tertiary); font-size: 13px; cursor: pointer; }
    .end:hover { color: var(--critical-ink); }
    .flags { display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: var(--s-3); margin: var(--s-5) 0 0; }
    .flag { display: flex; gap: 12px; align-items: flex-start; padding: 14px 16px; border-radius: 18px; }
    .flag[data-tone='critical'] { background: var(--critical-tint); color: var(--critical-ink); }
    .flag[data-tone='caution'] { background: var(--caution-tint); color: var(--caution); }
    .flag[data-tone='neutral'] { background: var(--surface-sunken); color: var(--ink-secondary); }
    .fi { width: 36px; height: 36px; border-radius: 12px; display: grid; place-items: center; background: var(--surface); flex: none; }
    .tabs { display: flex; gap: 4px; padding: 5px; border-radius: 16px; background: var(--surface-sunken); margin: var(--s-6) 0 var(--s-5); overflow-x: auto; }
    .tabs button { display: inline-flex; align-items: center; gap: 7px; white-space: nowrap; border: 0; background: none; padding: 10px 16px; border-radius: 12px; font-weight: 650; color: var(--ink-secondary); cursor: pointer; transition: all .3s var(--ease); }
    .tabs button.on { background: var(--surface); color: var(--accent-ink); box-shadow: var(--shadow-sm); }
    .tabs button.locked { color: var(--ink-tertiary); }
    .panel { animation: fade .35s; }
    .locked-panel { display: grid; justify-items: center; text-align: center; gap: 10px; padding: var(--s-12) var(--s-6); border-radius: 26px; background: repeating-linear-gradient(135deg, var(--bg-sunken) 0 12px, var(--surface) 12px 24px); border: 1px dashed var(--line-strong); }
    .locked-panel p { max-width: 520px; }
    .lock { width: 64px; height: 64px; border-radius: 50%; background: var(--surface); display: grid; place-items: center; color: var(--ink-tertiary); box-shadow: var(--shadow-md); }
    .ov { display: grid; grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr); gap: var(--s-5); align-items: start; }
    .intake { display: grid; gap: 10px; margin: 0; }
    .intake div { display: grid; grid-template-columns: 100px 1fr; gap: 10px; align-items: start; }
    dt { font-size: 12.5px; font-weight: 700; color: var(--ink-tertiary); padding-top: 3px; }
    dd { margin: 0; }
    .chips { display: flex; flex-wrap: wrap; gap: 6px; }
    .tag { font-size: 12.5px; font-weight: 600; padding: 3px 10px; border-radius: 999px; background: var(--surface-sunken); }
    .quote dd { font-style: italic; color: var(--ink-secondary); }
    .last { display: flex; gap: 14px; align-items: center; }
    .big { font-size: 34px; font-weight: 700; line-height: 1; }
    .big small { font-size: 15px; color: var(--ink-tertiary); }
    .link { margin-top: 10px; display: inline-flex; align-items: center; gap: 4px; border: 0; background: none; color: var(--accent-ink); font-weight: 650; cursor: pointer; padding: 0; }
    .mini-sessions { display: grid; gap: 4px; }
    .mini-sessions li { display: flex; align-items: center; gap: 10px; padding: 6px 4px; }
    .d { width: 58px; font-weight: 700; font-size: 13px; color: var(--ink-secondary); }
    .chart-head { display: flex; justify-content: space-between; gap: var(--s-4); flex-wrap: wrap; align-items: flex-start; margin-bottom: var(--s-5); }
    .chart-head h2 { font-size: 20px; }
    .seg { display: inline-flex; flex-wrap: wrap; gap: 4px; padding: 4px; border-radius: 14px; background: var(--surface-sunken); }
    .seg button { border: 0; background: none; padding: 7px 12px; border-radius: 10px; font-size: 13px; font-weight: 600; color: var(--ink-secondary); cursor: pointer; }
    .seg button.on { background: var(--surface); color: var(--accent-ink); box-shadow: var(--shadow-sm); }
    .mt { margin-top: var(--s-5); display: block; }
    .cis { display: grid; gap: 4px; }
    .cis li { display: grid; grid-template-columns: 34px 120px 1fr; gap: 4px 12px; align-items: center; padding: 8px; border-radius: 12px; }
    .cis li:hover { background: var(--surface-hover); }
    .note { grid-column: 2 / -1; color: var(--ink-secondary); font-style: italic; }
    .goal { border-radius: 20px; background: var(--surface); border: 1px solid var(--line); overflow: hidden; }
    .goal.open { border-color: var(--accent-line); box-shadow: var(--shadow-md); }
    .g-head { width: 100%; display: flex; align-items: center; gap: 12px; padding: 14px 16px; border: 0; background: none; text-align: left; cursor: pointer; color: inherit; }
    .gi { width: 40px; height: 40px; border-radius: 13px; display: grid; place-items: center; background: var(--accent-tint); color: var(--accent-ink); }
    .gi.done { background: linear-gradient(135deg, #ffcf5a, #ff9a5a); color: #fff; }
    .block { display: block; }
    .chev { color: var(--ink-tertiary); transition: transform .35s var(--ease-spring); }
    .open .chev { transform: rotate(180deg); }
    .g-body { padding: 0 16px 16px 68px; display: grid; gap: 10px; animation: rise .35s var(--ease-out); }
    .acts { display: grid; gap: 6px; }
    .acts li { display: flex; align-items: center; gap: 10px; padding: 8px 12px; border-radius: 12px; background: var(--bg-sunken); }
    .dots { display: flex; gap: 4px; }
    .dots i { width: 8px; height: 8px; border-radius: 50%; background: var(--line); }
    .dots i.on { background: var(--grad); }
    .review { display: flex; gap: 6px; align-items: flex-start; font-size: 13.5px; font-style: italic; color: var(--ink-secondary); }
    .comment { display: flex; gap: 8px; align-items: flex-end; }
    .comment textarea { flex: 1; border: 1.5px solid var(--line-strong); border-radius: 14px; padding: 10px 12px; resize: vertical; background: var(--surface); }
    .comment textarea:focus { outline: none; border-color: var(--accent); }
    .ws-head { margin-bottom: var(--s-3); }
    .ws { display: flex; align-items: center; gap: 12px; padding: 12px 14px; border-radius: 16px; background: var(--surface); border: 1px solid var(--line); }
    .wi { width: 38px; height: 38px; border-radius: 12px; display: grid; place-items: center; background: var(--grad); color: #fff; }
    .j-note { margin-bottom: var(--s-4); }
    .entry { display: flex; gap: 14px; padding: var(--s-5); border-radius: 20px; background: var(--surface); border: 1px solid var(--line); }
    .body { margin-top: 6px; line-height: 1.7; white-space: pre-wrap; }
    .session { display: flex; gap: 14px; align-items: center; padding: 14px 16px; border-radius: 18px; background: var(--surface); border: 1px solid var(--line); }
    .s-date { width: 54px; height: 58px; border-radius: 14px; background: var(--grad-soft); border: 1px solid var(--accent-line); display: grid; place-content: center; text-align: center; flex: none; }
    .s-date b { font-size: 20px; line-height: 1; }
    .s-date span { font-size: 11px; text-transform: uppercase; color: var(--ink-tertiary); font-weight: 700; }
    .reasons { display: grid; gap: 8px; }
    .reason { display: flex; gap: 10px; align-items: center; padding: 12px 14px; border-radius: 14px; border: 1.5px solid var(--line); cursor: pointer; }
    .reason.on { border-color: var(--accent); background: var(--accent-wash); }
    .reason input { accent-color: var(--accent); }
    @media (max-width: 1000px) { .head { flex-direction: column; align-items: flex-start; } .ov { grid-template-columns: 1fr; } .actions { grid-auto-flow: column; } }
  `,
})
export class PatientDetail {
  private readonly api = inject(Api);
  private readonly router = inject(Router);
  private readonly toasts = inject(Toasts);
  protected readonly patientId = inject(ActivatedRoute).snapshot.paramMap.get('patientId') ?? '';

  protected readonly date = date;
  protected readonly dateTime = dateTime;
  protected readonly time = time;
  protected readonly friendlyDay = friendlyDay;
  protected readonly capital = capital;
  protected readonly humanise = humanise;
  protected readonly label = patientLabel;
  protected readonly scopes = SCOPES;
  protected readonly scopeName = SCOPE_FOR_THERAPIST;
  protected readonly metrics = METRICS;
  protected readonly endReasons = END_REASONS;
  protected readonly tone = worksheetTone;
  protected readonly overdue = isOverdue;
  protected readonly status = WORKSHEET_STATUS;

  protected readonly tabs: { value: Tab; label: string; icon: string }[] = [
    { value: 'overview', label: 'Vue d’ensemble', icon: 'LayoutDashboard' },
    { value: 'mood', label: 'Bilans', icon: 'HeartPulse' },
    { value: 'goals', label: 'Objectifs', icon: 'Target' },
    { value: 'worksheets', label: 'Fiches', icon: 'FileText' },
    { value: 'journal', label: 'Journal partagé', icon: 'NotebookPen' },
    { value: 'sessions', label: 'Séances', icon: 'Video' },
  ];

  protected readonly ws = signal<PatientWorkspace | null>(null);
  protected readonly loading = signal(true);
  protected readonly tab = signal<Tab>('overview');
  protected readonly saving = signal(false);
  protected readonly metric = signal<Metric>('mood');
  protected readonly checkIns = signal<CheckIn[]>([]);
  protected readonly goals = signal<Goal[]>([]);
  protected readonly expanded = signal<string | null>(null);
  protected readonly activities = signal<Activity[]>([]);
  protected readonly goalReviews = signal<GoalReview[]>([]);
  protected goalComment = '';
  protected readonly assignments = signal<WorksheetAssignment[]>([]);
  protected readonly templates = signal<Record<string, WorksheetTemplate>>({});
  protected readonly assigning = signal(false);
  protected readonly reviewing = signal<WorksheetAssignment | null>(null);
  protected readonly journal = signal<JournalEntry[]>([]);
  protected readonly sessions = signal<TherapySession[]>([]);
  protected readonly summaries = signal<Record<string, string>>({});
  protected readonly ending = signal(false);
  protected endReason = 'TREATMENT_COMPLETED';
  private readonly loaded = new Set<Tab>();

  protected readonly firstName = computed(() => patientLabel(this.patientId).split(' ')[0]);
  protected readonly tabLabel = computed(() => this.tabs.find((t) => t.value === this.tab())?.label.toLowerCase() ?? '');
  protected readonly metricDef = computed(() => METRICS.find((m) => m.value === this.metric()) ?? METRICS[0]);
  protected readonly nextSession = computed(() => (this.ws()?.sessions ?? []).filter((s) => new Date(s.startsAt).getTime() > Date.now() && s.status !== 'CANCELLED').sort((a, b) => a.startsAt.localeCompare(b.startsAt))[0]);

  protected readonly chart = computed<ChartPoint[]>(() => {
    const key = this.metric();
    return [...this.checkIns()]
      .filter((c) => typeof c[key] === 'number')
      .sort((a, b) => a.occurredAt.localeCompare(b.occurredAt))
      .slice(-30)
      .map((c) => ({ label: new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' }).format(new Date(c.occurredAt)), value: c[key] as number, note: c.note }));
  });

  protected readonly trendLine = computed(() => {
    const v = this.chart().map((p) => p.value as number);
    if (v.length < 6) return 'Trop peu de bilans pour une tendance.';
    const half = Math.floor(v.length / 2), avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
    const d = avg(v.slice(half)) - avg(v.slice(0, half));
    const f = Math.abs(d).toLocaleString('fr-FR', { maximumFractionDigits: 1 });
    return Math.abs(d) < 0.4 ? `Stable sur les ${v.length} derniers bilans.` : `${d > 0 ? 'En hausse' : 'En baisse'} de ${f} entre la première et la seconde moitié des ${v.length} derniers bilans.`;
  });

  constructor() {
    this.api.get<PatientWorkspace>(`/workspace/patients/${this.patientId}`).subscribe({
      next: (ws) => {
        this.ws.set(ws);
        this.loading.set(false);
        this.open('overview');
      },
      error: (e) => {
        this.loading.set(false);
        if (!(e instanceof ApiError && (e.status === 404 || e.status === 403))) this.toasts.error(describe(e));
      },
    });
  }

  protected has(scope: string): boolean {
    return (this.ws()?.grantedScopes ?? []).includes(scope);
  }

  protected scopeIcon(scope: string): string {
    return SCOPE_ICON[scope] ?? 'Eye';
  }

  protected list(values?: string[]): string {
    return values?.length ? values.map(humanise).join(', ') : '—';
  }

  protected range(n: number): number[] {
    return Array.from({ length: Math.min(n, 10) }, (_, i) => i);
  }

  protected shortDate(iso: string): string {
    return new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' }).format(new Date(iso));
  }

  protected dayNum(iso: string): number {
    return new Date(iso).getDate();
  }

  protected month(iso: string): string {
    return new Intl.DateTimeFormat('fr-FR', { month: 'short' }).format(new Date(iso)).replace('.', '');
  }

  protected visible(tab: Tab): boolean {
    const ws = this.ws();
    if (!ws) return false;
    return ({ mood: ws.moodVisible, goals: ws.goalsVisible, worksheets: ws.worksheetsVisible } as Record<string, boolean>)[tab] ?? true;
  }

  protected open(tab: Tab): void {
    this.tab.set(tab);
    const idv = this.patientId;
    const need: Tab[] = tab === 'overview' ? ['mood'] : [tab];
    for (const t of need) {
      if (this.loaded.has(t) || !this.visible(t)) continue;
      this.loaded.add(t);
      switch (t) {
        case 'mood':
          this.api.get<CheckIn[]>(`/patients/${idv}/checkins`).subscribe({ next: (l) => this.checkIns.set([...l].sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))), error: () => {} });
          break;
        case 'goals':
          this.api.get<Goal[]>(`/patients/${idv}/goals`).subscribe({ next: (g) => this.goals.set(g), error: () => {} });
          break;
        case 'worksheets':
          this.api.get<WorksheetTemplate[]>('/worksheets/templates', { language: 'fr' }).subscribe({ next: (l) => this.templates.set(Object.fromEntries(l.map((x) => [x.templateId, x]))), error: () => {} });
          this.api.get<WorksheetAssignment[]>(`/worksheets/patients/${idv}/assignments`).subscribe({ next: (l) => this.assignments.set([...l].sort((a, b) => b.assignedAt.localeCompare(a.assignedAt))), error: () => {} });
          break;
        case 'journal':
          this.api.get<JournalEntry[]>(`/journal/patients/${idv}/shared`).subscribe({ next: (l) => this.journal.set([...l].sort((a, b) => b.createdAt.localeCompare(a.createdAt))), error: () => {} });
          break;
        case 'sessions':
          this.api.get<TherapySession[]>('/sessions').subscribe({
            next: (list) => {
              const mine = list.filter((s) => s.patientId === idv).sort((a, b) => b.scheduledStart.localeCompare(a.scheduledStart));
              this.sessions.set(mine);
              for (const s of mine.filter((x) => x.status === 'ENDED')) {
                this.api.get<{ content: string }>(`/sessions/${s.sessionId}/summary`).subscribe({ next: (r) => r?.content && this.summaries.update((m) => ({ ...m, [s.sessionId]: r.content })), error: () => {} });
              }
            },
            error: () => {},
          });
          break;
      }
    }
  }

  protected toggleGoal(goal: Goal): void {
    if (this.expanded() === goal.goalId) {
      this.expanded.set(null);
      return;
    }
    this.expanded.set(goal.goalId);
    this.activities.set([]);
    this.goalReviews.set([]);
    this.goalComment = '';
    this.api.get<Activity[]>(`/goals/${goal.goalId}/activities`).subscribe({ next: (a) => this.activities.set(a), error: () => {} });
    this.api.get<GoalReview[]>(`/goals/${goal.goalId}/reviews`).subscribe({ next: (r) => this.goalReviews.set(r), error: () => {} });
  }

  protected commentOn(goal: Goal): void {
    this.saving.set(true);
    this.api.post<GoalReview>(`/goals/${goal.goalId}/reviews`, { comment: this.goalComment.trim() }).subscribe({
      next: (r) => {
        this.saving.set(false);
        this.goalReviews.update((list) => [...list, r]);
        this.goalComment = '';
        this.toasts.success(`Commentaire envoyé à ${this.firstName()}.`);
      },
      error: (e) => {
        this.saving.set(false);
        this.toasts.error(describe(e));
      },
    });
  }

  protected templateTitle(a: WorksheetAssignment): string {
    return this.templates()[a.templateId]?.title ?? 'Fiche';
  }

  protected onAssigned(a: WorksheetAssignment): void {
    this.assigning.set(false);
    this.assignments.update((list) => [a, ...list]);
  }

  protected replaceAssignment(u: WorksheetAssignment): void {
    this.assignments.update((list) => list.map((a) => (a.assignmentId === u.assignmentId ? u : a)));
  }

  protected minutes(seconds: number): number {
    return Math.round(seconds / 60);
  }

  protected words(reason: string) {
    return ATTENTION_WORDS[reason] ?? { label: humanise(reason), icon: 'Flag', tone: 'neutral' as const };
  }

  protected endCare(): void {
    this.saving.set(true);
    this.api.get<{ history?: Relationship[] }>('/care/relationships/me').subscribe({
      next: (care) => {
        const rel = (care.history ?? []).find((r) => r.patientId === this.patientId && r.status === 'ACTIVE');
        if (!rel) {
          this.saving.set(false);
          this.toasts.error('Ce suivi est déjà terminé.');
          return;
        }
        this.api.post(`/care/relationships/${rel.relationshipId}/end`, { reasonCode: this.endReason }).subscribe({
          next: () => {
            this.saving.set(false);
            this.toasts.success('Le suivi est terminé. L’accès au dossier est retiré.');
            void this.router.navigateByUrl('/therapist/patients');
          },
          error: (e) => {
            this.saving.set(false);
            this.toasts.error(describe(e));
          },
        });
      },
      error: (e) => {
        this.saving.set(false);
        this.toasts.error(describe(e));
      },
    });
  }
}
