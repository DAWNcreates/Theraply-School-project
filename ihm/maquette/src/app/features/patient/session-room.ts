import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Api, describe } from '../../core/api';
import { Auth } from '../../core/auth';
import { capital, friendlyDay, humanise, time } from '../../core/format';
import { NAMES } from '../../core/mock/data';
import type { Appointment, JournalEntry, TherapySession } from '../../core/models';
import { Toasts } from '../../core/toast';
import { Avatar } from '../../ui/avatar';
import { Button } from '../../ui/button';
import { Confirm } from '../../ui/dialog';
import { Icon } from '../../ui/icon';
import { Reveal } from '../../ui/motion';
import { Card, CardHead, Empty, Skeleton } from '../../ui/surfaces';
import { Breathing, MoodFace } from '../../ui/visuals';

type Stage = 'lobby' | 'room' | 'after';
type Check = 'pending' | 'checking' | 'ok';

interface Topic {
  text: string;
  done: boolean;
}

/** The room opens fifteen minutes before the start, as on the therapist's side. */
const OPENS_BEFORE_MS = 15 * 60_000;

/**
 * La séance, côté patient : la salle d'attente, la séance, puis l'après.
 *
 * <p>La salle d'attente sert à arriver : vérifier le micro (et la caméra) sans stress, noter ce
 * dont on veut parler — la mémoire de travail d'une personne anxieuse est déjà pleine, la liste la
 * garde à sa place — et, si besoin, respirer une minute. Pendant la séance, la liste reste à portée
 * de main et se coche. Une séance audio n'est pas une séance vidéo sans image : c'est un autre écran,
 * aux grandes commandes nommées, pensé pour quelqu'un comme Habib qui préfère entendre une voix.
 * Après la séance, rien d'obligatoire : un visage pour dire comment on se sent, ce qui n'a pas été
 * dit, et où lire le résumé.
 */
@Component({
  selector: 'app-session-room',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgTemplateOutlet, FormsModule, RouterLink, Avatar, Button, Confirm, Icon, Reveal, Card, CardHead, Empty, Skeleton, Breathing, MoodFace],
  template: `
    <div class="page">
      @if (loading()) {
        <div class="stack-lg"><app-skeleton [height]="80" /><app-skeleton [height]="420" /></div>
      } @else if (!session()) {
        <app-card>
          <app-empty icon="CalendarX" title="Cette séance est introuvable" hint="Elle a peut-être été déplacée ou annulée.">
            <app-button variant="primary" routerLink="/app/appointments">Voir mes rendez-vous</app-button>
          </app-empty>
        </app-card>
      } @else {
        @let s = session()!;

        <!-- ============================================================ waiting room -->
        @if (stage() === 'lobby') {
          <header class="page-head" appReveal>
            <div>
              <a class="back" routerLink="/app/appointments"><app-icon name="ArrowLeft" [size]="15" /> Rendez-vous</a>
              <h1>Salle d’attente</h1>
              <p>Séance {{ formatLabel() }} avec {{ therapist() }} · {{ capital(friendlyDay(s.scheduledStart)) }} à {{ time(s.scheduledStart) }} · 50 min</p>
            </div>
          </header>

          <div class="lobby">
            <div class="stack-lg">
              <!-- the door: when it opens, and who is behind it -->
              <section class="door" [class.open]="isOpen()" appReveal="1">
                <div class="door-who">
                  <app-avatar [who]="s.therapistId" [size]="92" [live]="isOpen()" [expr]="isOpen() ? 'happy' : 'smile'" />
                  <div>
                    @if (isOpen()) {
                      <p class="state"><span class="live-dot"></span> La salle est ouverte</p>
                      <h2>{{ therapistFirst() }} vous attend.</h2>
                      <p class="muted">Entrez quand vous êtes prêt·e. Rien ne commence sans vous.</p>
                    } @else {
                      <p class="state closed"><app-icon name="Clock" [size]="14" /> Ouverture à {{ time(openAt()) }}</p>
                      <h2>La salle ouvre {{ untilOpen() }}.</h2>
                      <p class="muted">Quinze minutes avant la séance. D’ici là, vous pouvez tout préparer ici.</p>
                    }
                    <div class="door-act">
                  <app-button variant="primary" size="lg" [icon]="s.mode === 'AUDIO' ? 'Phone' : 'Video'" [disabled]="!isOpen() || s.mode === 'TEXT'" [busy]="busy()" (click)="enter()">
                    {{ isOpen() ? 'Entrer dans la salle' : 'Pas encore ouverte' }}
                  </app-button>
                  @if (!isOpen()) {
                    <button type="button" class="demo" (click)="openNow()"><app-icon name="FastForward" [size]="14" /> Démonstration : ouvrir la salle maintenant</button>
                  }
                    </div>
                  </div>
                </div>
              </section>

              @if (s.mode === 'TEXT') {
                <app-card appReveal="2">
                  <app-card-head title="Une séance par écrit" icon="MessageSquareText" subtitle="Elle se déroule dans vos messages avec {{ therapistFirst() }}, en direct, pendant 50 minutes." />
                  <app-button variant="primary" icon="MessageCircle" routerLink="/app/messages">Ouvrir les messages</app-button>
                </app-card>
              } @else {
                <!-- device check: one line per device, each says what it checked -->
                <section class="check" appReveal="2">
                  @if (s.mode === 'VIDEO') {
                    <div class="mirror" [class.off]="camOff()">
                      @if (camOff()) {
                        <span class="cam-off"><app-icon name="VideoOff" [size]="28" /> Caméra coupée</span>
                      } @else {
                        <app-avatar [who]="meId" [size]="150" expr="calm" />
                        <span class="you">Vous</span>
                      }
                      <div class="mirror-ctl">
                        <button type="button" [class.off]="muted()" (click)="muted.set(!muted())" [attr.aria-label]="muted() ? 'Activer le micro' : 'Couper le micro'"><app-icon [name]="muted() ? 'MicOff' : 'Mic'" [size]="18" /></button>
                        <button type="button" [class.off]="camOff()" (click)="camOff.set(!camOff())" [attr.aria-label]="camOff() ? 'Activer la caméra' : 'Couper la caméra'"><app-icon [name]="camOff() ? 'VideoOff' : 'Video'" [size]="18" /></button>
                      </div>
                    </div>
                  }
                  <div class="tests">
                    <h2>{{ s.mode === 'AUDIO' ? 'Vous entendez bien ?' : 'Tout est prêt ?' }}</h2>
                    <ul class="checks">
                      <li [attr.data-state]="checks().mic">
                        <span class="ck"><app-icon [name]="checks().mic === 'ok' ? 'Check' : 'Mic'" [size]="15" /></span>
                        <span class="grow"><b>Micro</b><span class="caption">{{ muted() ? 'Coupé — vous pourrez l’activer dans la salle.' : 'Parlez : la barre bouge si l’on vous entend.' }}</span></span>
                        <span class="meter" aria-hidden="true"><i [style.width.%]="muted() ? 0 : level()"></i></span>
                      </li>
                      <li [attr.data-state]="checks().speaker">
                        <span class="ck"><app-icon [name]="checks().speaker === 'ok' ? 'Check' : 'Volume2'" [size]="15" /></span>
                        <span class="grow"><b>Son</b><span class="caption">{{ checks().speaker === 'ok' ? 'Le son test a été joué.' : 'Écoutez un son court pour régler le volume.' }}</span></span>
                        <app-button size="sm" variant="secondary" icon="Play" (click)="playTone()">Son test</app-button>
                      </li>
                      @if (s.mode === 'VIDEO') {
                        <li [attr.data-state]="checks().camera">
                          <span class="ck"><app-icon [name]="checks().camera === 'ok' ? 'Check' : 'Video'" [size]="15" /></span>
                          <span class="grow"><b>Caméra</b><span class="caption">{{ camOff() ? 'Coupée : ' + therapistFirst() + ' vous entendra sans vous voir.' : 'Vous vous voyez à gauche, comme ' + therapistFirst() + ' vous verra.' }}</span></span>
                        </li>
                      }
                      <li [attr.data-state]="checks().network">
                        <span class="ck"><app-icon [name]="checks().network === 'ok' ? 'Check' : 'Wifi'" [size]="15" /></span>
                        <span class="grow"><b>Connexion</b><span class="caption">{{ checks().network === 'ok' ? 'Bonne : la séance sera fluide.' : 'Vérification…' }}</span></span>
                      </li>
                    </ul>
                    <p class="caption private"><app-icon name="ShieldCheck" [size]="13" /> La séance n’est jamais enregistrée. {{ s.mode === 'AUDIO' ? 'La voix' : 'L’image et la voix' }} passent directement entre vous et {{ therapistFirst() }}.</p>
                  </div>
                </section>
              }
            </div>

            <aside class="stack-lg side">
              <ng-container *ngTemplateOutlet="topicsTpl" />
              <app-card appReveal="4">
                <app-card-head title="Une minute pour arriver" icon="Wind" subtitle="Si le cœur bat un peu vite avant de commencer." />
                @if (breathing()) {
                  <app-breathing [autostart]="true" />
                } @else {
                  <app-button variant="tinted" icon="Wind" (click)="breathing.set(true)">Respirer avec le guide</app-button>
                }
              </app-card>
            </aside>
          </div>
        }

        <!-- ============================================================ the session -->
        @if (stage() === 'room') {
          <section class="room" [class.audio]="s.mode === 'AUDIO'">
            @if (s.mode === 'AUDIO') {
              <!-- audio: a voice, a name, a clock, three big named buttons -->
              <div class="call">
                <div class="rings" [class.talking]="talking() === 'them'"><i></i><i></i>
                  <app-avatar [who]="s.therapistId" [size]="168" [expr]="talking() === 'them' ? 'happy' : 'calm'" />
                </div>
                <h2>{{ therapist() }}</h2>
                <p class="call-time">Séance audio · {{ elapsed() }}</p>
                <p class="call-who" aria-live="polite">{{ talking() === 'them' ? therapistFirst() + ' parle' : talking() === 'me' ? 'Vous parlez' : '…' }}</p>
                <div class="big-ctl">
                  <button type="button" [class.off]="muted()" (click)="muted.set(!muted())">
                    <span class="bc"><app-icon [name]="muted() ? 'MicOff' : 'Mic'" [size]="30" /></span>
                    <span>{{ muted() ? 'Micro coupé' : 'Micro' }}</span>
                  </button>
                  <button type="button" [class.on]="speaker()" (click)="speaker.set(!speaker())">
                    <span class="bc"><app-icon [name]="speaker() ? 'Volume2' : 'Volume1'" [size]="30" /></span>
                    <span>{{ speaker() ? 'Haut-parleur' : 'Écouteur' }}</span>
                  </button>
                  <button type="button" class="hang" (click)="leaving.set(true)">
                    <span class="bc"><app-icon name="PhoneOff" [size]="30" /></span>
                    <span>Raccrocher</span>
                  </button>
                </div>
              </div>
            } @else {
              <!-- video: the therapist, large; you, small; the controls on the image -->
              <div class="stage">
                <div class="remote">
                  <div class="waves" [class.talking]="talking() === 'them'"><i></i><i></i><i></i></div>
                  <app-avatar [who]="s.therapistId" [size]="200" [expr]="talking() === 'them' ? 'happy' : 'calm'" />
                  <span class="tag"><span class="live-dot"></span> {{ therapist() }}</span>
                </div>
                <div class="self" [class.off]="camOff()">
                  @if (camOff()) { <app-icon name="VideoOff" [size]="22" /> } @else { <app-avatar [who]="meId" [size]="78" [expr]="talking() === 'me' ? 'smile' : 'calm'" /> }
                  <span class="caption">Vous{{ muted() ? ' · micro coupé' : '' }}</span>
                </div>
                <div class="hud">
                  <span class="timer"><span class="live-dot"></span> En cours · {{ elapsed() }}</span>
                  <span class="net" title="Connexion bonne"><i></i><i></i><i></i></span>
                </div>
                <div class="controls">
                  <button type="button" [class.off]="muted()" (click)="muted.set(!muted())" [attr.aria-label]="muted() ? 'Activer le micro' : 'Couper le micro'"><app-icon [name]="muted() ? 'MicOff' : 'Mic'" [size]="20" /></button>
                  <button type="button" [class.off]="camOff()" (click)="camOff.set(!camOff())" [attr.aria-label]="camOff() ? 'Activer la caméra' : 'Couper la caméra'"><app-icon [name]="camOff() ? 'VideoOff' : 'Video'" [size]="20" /></button>
                  <span class="sep"></span>
                  <button type="button" class="leave" (click)="leaving.set(true)"><app-icon name="PhoneOff" [size]="18" /> Quitter la séance</button>
                </div>
              </div>
            }
            <aside class="room-side">
              <ng-container *ngTemplateOutlet="topicsTpl" />
              <div class="mine">
                <p class="strong"><app-icon name="PenLine" [size]="15" /> Ce que je veux retenir</p>
                <textarea [(ngModel)]="note" rows="5" placeholder="Un mot, un exercice, une phrase qui vous a parlé."></textarea>
                <p class="caption"><app-icon name="Lock" [size]="12" /> Pour vous seul·e. Vous pourrez le garder dans votre journal.</p>
              </div>
            </aside>
          </section>
        }

        <!-- ============================================================ after -->
        @if (stage() === 'after') {
          <section class="after">
            <header class="after-head" appReveal>
              <app-avatar [who]="s.therapistId" [size]="64" expr="happy" />
              <div>
                <h1>Merci, {{ myFirst() }}.</h1>
                <p class="muted">Vous avez quitté la séance avec {{ therapist() }} après {{ spentLabel() }}.</p>
              </div>
            </header>

            <div class="after-grid">
              <app-card appReveal="1">
                <app-card-head title="Comment vous sentez-vous maintenant ?" icon="Heart" subtitle="Facultatif. Votre humeur s’ajoute à vos bilans." />
                <div class="faces" role="radiogroup" aria-label="Humeur après la séance">
                  @for (f of faces; track f.value) {
                    <button type="button" role="radio" class="face" [class.on]="feeling() === f.value" [attr.aria-checked]="feeling() === f.value" (click)="feel(f.value)">
                      <app-mood-face [value]="f.value" [size]="56" />
                      <span>{{ f.label }}</span>
                    </button>
                  }
                </div>
              </app-card>

              <app-card appReveal="2">
                <app-card-head title="Ce dont vous vouliez parler" icon="ListChecks" />
                @if (topics().length) {
                  <ul class="recap">
                    @for (t of topics(); track t.text) {
                      <li [class.done]="t.done"><app-icon [name]="t.done ? 'CircleCheck' : 'Circle'" [size]="16" /> {{ t.text }}</li>
                    }
                  </ul>
                  @if (left().length) {
                    <p class="small muted">{{ left().length }} sujet{{ left().length > 1 ? 's' : '' }} non abordé{{ left().length > 1 ? 's' : '' }} : vous pouvez l’écrire à {{ therapistFirst() }}, ou le garder pour la prochaine fois.</p>
                    <app-button size="sm" variant="secondary" icon="MessageCircle" routerLink="/app/messages">Écrire à {{ therapistFirst() }}</app-button>
                  }
                } @else {
                  <p class="small muted">Vous n’aviez rien noté cette fois. La prochaine fois, la salle d’attente vous le proposera.</p>
                }
              </app-card>

              @if (note.trim()) {
                <app-card appReveal="3">
                  <app-card-head title="Ce que vous vouliez retenir" icon="PenLine" />
                  <blockquote class="kept">{{ note }}</blockquote>
                  @if (kept()) {
                    <p class="small ok"><app-icon name="Check" [size]="14" /> Gardé dans votre journal, privé.</p>
                  } @else {
                    <app-button size="sm" variant="tinted" icon="NotebookPen" [busy]="busy()" (click)="keep()">Garder dans mon journal</app-button>
                  }
                </app-card>
              }

              <app-card appReveal="4" [accent]="true">
                <app-card-head title="Et maintenant" icon="Sparkles" />
                <ul class="next">
                  <li><app-icon name="FileText" [size]="16" /><span>{{ therapistFirst() }} vous enverra un court résumé. Vous le lirez dans <a routerLink="/app/appointments">Rendez-vous</a>, sous « Séances passées ».</span></li>
                  @if (nextAppointment(); as n) {
                    <li><app-icon name="CalendarCheck" [size]="16" /><span>Prochaine séance : {{ friendlyDay(n.startsAt).toLowerCase() }} à {{ time(n.startsAt) }}.</span></li>
                  } @else {
                    <li><app-icon name="CalendarPlus" [size]="16" /><span>Pas encore de prochaine séance. <a routerLink="/app/appointments">Choisir un créneau</a>.</span></li>
                  }
                </ul>
                <div class="row wrap">
                  <app-button variant="primary" icon="House" routerLink="/app">Retour à Aujourd’hui</app-button>
                  <app-button variant="quiet" [icon]="s.mode === 'AUDIO' ? 'Phone' : 'Video'" (click)="rejoin()">Revenir dans la salle</app-button>
                </div>
              </app-card>
            </div>
          </section>
        }
      }
    </div>

    <!-- the list of topics: written in the waiting room, ticked during the session -->
    <ng-template #topicsTpl>
      <section class="topics">
        <p class="strong"><app-icon name="ListChecks" [size]="15" /> Ce dont je veux parler</p>
        @if (stage() === 'lobby') { <p class="caption">Notez-le maintenant : vous n’aurez pas à vous en souvenir pendant la séance.</p> }
        <ul>
          @for (t of topics(); track t.text; let i = $index) {
            <li [class.done]="t.done">
              <button type="button" class="tick" (click)="toggle(i)" [attr.aria-pressed]="t.done" [attr.aria-label]="(t.done ? 'Décocher : ' : 'Cocher : ') + t.text"><app-icon [name]="t.done ? 'Check' : 'Circle'" [size]="14" /></button>
              <span class="grow">{{ t.text }}</span>
              @if (stage() === 'lobby') { <button type="button" class="rm" (click)="remove(i)" [attr.aria-label]="'Retirer : ' + t.text"><app-icon name="X" [size]="13" /></button> }
            </li>
          }
        </ul>
        @if (stage() === 'lobby') {
          <form class="add" (submit)="$event.preventDefault(); add()">
            <input [(ngModel)]="draft" name="topic" placeholder="Ajouter un sujet" aria-label="Ajouter un sujet" maxlength="120" />
            <app-button size="sm" variant="secondary" icon="Plus" type="submit" [disabled]="!draft.trim()">Ajouter</app-button>
          </form>
          @if (suggestions().length) {
            <div class="sugg">
              <span class="caption">D’après votre journal :</span>
              @for (x of suggestions(); track x) { <button type="button" class="chip" (click)="addText(x)"><app-icon name="Plus" [size]="12" /> {{ x }}</button> }
            </div>
          }
        }
      </section>
    </ng-template>

    @if (leaving()) {
      <app-confirm [title]="session()?.mode === 'AUDIO' ? 'Raccrocher ?' : 'Quitter la séance ?'"
        [message]="therapistFirst() + ' reste dans la salle.'"
        consequence="Vous pourrez revenir tant que la séance n’est pas terminée."
        [confirmLabel]="session()?.mode === 'AUDIO' ? 'Raccrocher' : 'Quitter'" [destructive]="false" (confirmed)="leave()" (cancelled)="leaving.set(false)" />
    }
  `,
  styles: `
    .back { display: inline-flex; align-items: center; gap: 6px; font-size: var(--t-small); font-weight: 650; color: var(--ink-secondary); text-decoration: none; margin-bottom: 6px; }
    .back:hover { color: var(--accent-ink); }

    /* ---------------------------------------------------------------- waiting room */
    .lobby { display: grid; grid-template-columns: minmax(0, 1fr) 360px; gap: var(--s-6); align-items: start; }
    .door { display: block; padding: var(--s-6) var(--s-8); border-radius: 28px; background: var(--surface); border: 1px solid var(--line); box-shadow: var(--shadow-md); transition: border-color .5s, box-shadow .5s, background .5s; }
    .door.open { border: 2px solid var(--accent); background: var(--grad-soft); box-shadow: 0 0 0 6px color-mix(in srgb, var(--accent) 10%, transparent), var(--shadow-lg); }
    .door-who { display: flex; align-items: flex-start; gap: var(--s-6); min-width: 0; }
    .door h2 { font-size: 24px; margin: 4px 0; }
    .state { display: inline-flex; align-items: center; gap: 8px; font-size: var(--t-small); font-weight: 700; color: var(--positive); }
    .state.closed { color: var(--accent-ink); }
    .door-act { display: flex; align-items: center; gap: var(--s-4); flex-wrap: wrap; margin-top: var(--s-5); }
    .demo { display: inline-flex; align-items: center; gap: 6px; border: 1px dashed var(--line-strong); background: transparent; color: var(--ink-tertiary); font-size: 12.5px; font-weight: 600; padding: 6px 10px; border-radius: 10px; cursor: pointer; }
    .demo:hover { color: var(--accent-ink); border-color: var(--accent-line); }

    .check { display: grid; grid-template-columns: minmax(0, 0.9fr) minmax(0, 1.1fr); gap: var(--s-5); padding: var(--s-5); border-radius: 28px; background: var(--surface); border: 1px solid var(--line); box-shadow: var(--shadow-sm); }
    .check:has(.mirror) { }
    .check:not(:has(.mirror)) { grid-template-columns: 1fr; }
    .mirror { position: relative; min-height: 300px; border-radius: 22px; overflow: hidden; display: grid; place-items: center; align-content: center; gap: 10px; background: radial-gradient(circle at 50% 40%, #3b2c74, #1b1536 72%); color: #fff; }
    .mirror.off { background: #1b1536; }
    .you { padding: 4px 12px; border-radius: 999px; background: rgba(255,255,255,.12); font-weight: 650; font-size: 13px; }
    .cam-off { display: grid; justify-items: center; gap: 8px; color: rgba(255,255,255,.75); font-weight: 600; }
    .mirror-ctl { position: absolute; bottom: 14px; left: 50%; transform: translateX(-50%); display: flex; gap: 8px; }
    .mirror-ctl button { width: 44px; height: 44px; border-radius: 14px; border: 0; background: rgba(255,255,255,.14); color: #fff; display: grid; place-items: center; cursor: pointer; transition: background .2s; }
    .mirror-ctl button:hover { background: rgba(255,255,255,.24); }
    .mirror-ctl button.off { background: #e5485d; }
    .tests { display: grid; gap: var(--s-3); align-content: start; }
    .tests h2 { font-size: 20px; }
    .checks { display: grid; gap: 6px; }
    .checks li { display: flex; align-items: center; gap: 12px; padding: 10px 12px; border-radius: 14px; background: var(--bg-sunken); transition: background .4s; }
    .checks li[data-state='ok'] { background: var(--positive-tint); }
    .checks .grow { display: grid; line-height: 1.35; }
    .ck { width: 30px; height: 30px; border-radius: 10px; display: grid; place-items: center; flex: none; background: var(--surface); color: var(--ink-tertiary); transition: all .4s var(--ease-spring); }
    li[data-state='checking'] .ck { color: var(--accent); animation: breathe 1.2s infinite; }
    li[data-state='ok'] .ck { background: var(--positive); color: #fff; }
    .meter { width: 90px; height: 8px; border-radius: 4px; background: var(--surface); overflow: hidden; flex: none; }
    .meter i { display: block; height: 100%; border-radius: 4px; background: linear-gradient(90deg, var(--positive), #6fe0a8); transition: width .12s linear; }
    .private { display: flex; gap: 6px; align-items: flex-start; margin-top: 4px; }

    .side { position: sticky; top: 90px; }
    .topics { display: grid; gap: 8px; padding: var(--s-5); border-radius: 24px; background: var(--surface); border: 1px solid var(--accent-line); box-shadow: var(--shadow-sm); }
    .topics ul { display: grid; gap: 4px; }
    .topics li { display: flex; align-items: center; gap: 10px; padding: 8px 8px 8px 6px; border-radius: 12px; background: var(--accent-wash); font-weight: 550; transition: opacity .3s; }
    .topics li.done { opacity: .6; }
    .topics li.done .grow { text-decoration: line-through; text-decoration-color: var(--accent-line); }
    .tick { width: 28px; height: 28px; border-radius: 9px; border: 1.5px solid var(--accent-line); background: var(--surface); color: var(--accent); display: grid; place-items: center; cursor: pointer; flex: none; transition: all .3s var(--ease-spring); }
    .done .tick { background: var(--accent); border-color: var(--accent); color: #fff; }
    .rm { border: 0; background: none; color: var(--ink-tertiary); cursor: pointer; display: grid; place-items: center; width: 26px; height: 26px; border-radius: 8px; }
    .rm:hover { background: var(--surface); color: var(--critical); }
    .add { display: flex; gap: 8px; }
    .add input { flex: 1; min-width: 0; height: 38px; padding: 0 12px; border-radius: 12px; border: 1.5px solid var(--line-strong); background: var(--surface); }
    .add input:focus { outline: none; border-color: var(--accent); box-shadow: var(--ring); }
    .sugg { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
    .chip { display: inline-flex; align-items: center; gap: 4px; padding: 5px 10px; border-radius: 999px; border: 1px solid var(--line-strong); background: var(--surface); font-size: 12.5px; font-weight: 600; cursor: pointer; color: var(--ink-secondary); }
    .chip:hover { border-color: var(--accent); color: var(--accent-ink); }

    /* ---------------------------------------------------------------- video */
    .room { display: grid; grid-template-columns: minmax(0, 1fr) 320px; gap: var(--s-5); align-items: start; }
    .room-side { display: grid; gap: var(--s-4); }
    .mine { display: grid; gap: 8px; padding: var(--s-5); border-radius: 24px; background: var(--surface); border: 1px solid var(--line); }
    .mine textarea { border: 1.5px solid var(--line-strong); border-radius: 14px; padding: 12px; resize: vertical; background: var(--bg-sunken); line-height: 1.6; }
    .stage { position: relative; min-height: 600px; border-radius: 28px; overflow: hidden; background: radial-gradient(circle at 50% 40%, #3b2c74, #1b1536 70%); display: grid; place-items: center; box-shadow: var(--shadow-lg); }
    .remote { position: relative; display: grid; justify-items: center; gap: 16px; }
    .waves { position: absolute; top: 100px; left: 50%; width: 0; height: 0; }
    .waves i { position: absolute; left: -110px; top: -110px; width: 220px; height: 220px; border-radius: 50%; border: 2px solid rgba(200, 182, 255, .5); opacity: 0; }
    .waves.talking i { animation: wave 2.2s ease-out infinite; }
    .waves i:nth-child(2) { animation-delay: .7s !important; } .waves i:nth-child(3) { animation-delay: 1.4s !important; }
    @keyframes wave { from { transform: scale(.9); opacity: .8; } to { transform: scale(1.8); opacity: 0; } }
    .tag { display: inline-flex; align-items: center; gap: 8px; padding: 6px 14px; border-radius: 999px; background: rgba(255,255,255,.12); color: #fff; font-weight: 650; }
    .self { position: absolute; right: 18px; bottom: 96px; width: 120px; height: 130px; display: grid; place-items: center; align-content: center; gap: 4px; border-radius: 18px; background: rgba(255,255,255,.1); border: 1px solid rgba(255,255,255,.14); color: #fff; }
    .self.off { background: rgba(0,0,0,.35); }
    .self .caption { color: rgba(255,255,255,.75); }
    .hud { position: absolute; top: 16px; left: 18px; right: 18px; display: flex; justify-content: space-between; color: #fff; }
    .timer { display: inline-flex; align-items: center; gap: 8px; padding: 6px 12px; border-radius: 999px; background: rgba(0,0,0,.3); font-variant-numeric: tabular-nums; font-weight: 650; }
    .net { display: inline-flex; align-items: flex-end; gap: 3px; padding: 8px 10px; border-radius: 10px; background: rgba(0,0,0,.3); }
    .net i { width: 4px; border-radius: 2px; background: #6fe0a8; }
    .net i:nth-child(1) { height: 6px; } .net i:nth-child(2) { height: 10px; } .net i:nth-child(3) { height: 14px; }
    .controls { position: absolute; bottom: 18px; left: 50%; transform: translateX(-50%); display: flex; align-items: center; gap: 8px; padding: 8px; border-radius: 22px; background: rgba(20, 14, 44, .7); }
    .controls button { height: 48px; min-width: 48px; border-radius: 15px; border: 0; background: rgba(255,255,255,.12); color: #fff; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; gap: 8px; padding: 0 12px; font-weight: 650; transition: background .2s, transform .2s var(--ease-spring); }
    .controls button:hover { background: rgba(255,255,255,.22); transform: translateY(-2px); }
    .controls button.off { background: #e5485d; }
    .controls .leave { background: #e5485d; white-space: nowrap; padding: 0 16px; }
    .controls .leave:hover { background: #d63f4f; }
    .sep { width: 1px; height: 26px; background: rgba(255,255,255,.2); }

    /* ---------------------------------------------------------------- audio */
    .call { min-height: 600px; border-radius: 28px; display: grid; justify-items: center; align-content: center; gap: 10px; padding: var(--s-8) var(--s-6); background: linear-gradient(165deg, #5b3e9e, #9c7fd6); color: #fff; box-shadow: var(--shadow-lg); text-align: center; }
    .rings { position: relative; display: grid; place-items: center; margin-bottom: var(--s-5); }
    .rings :is(app-avatar) { position: relative; border-radius: 50%; box-shadow: 0 0 0 5px #fff; }
    .rings i { position: absolute; inset: -22px; border-radius: 50%; border: 2px solid rgba(255,255,255,.35); }
    .rings i + i { inset: -46px; border-color: rgba(255,255,255,.16); }
    .rings.talking i { animation: ring 2.4s ease-in-out infinite; }
    .rings.talking i + i { animation-delay: .5s; }
    @keyframes ring { 50% { transform: scale(1.07); border-color: rgba(255,255,255,.55); } }
    .call h2 { font-size: 32px; color: #fff; }
    .call-time { font-size: 20px; font-weight: 650; font-variant-numeric: tabular-nums; opacity: .92; }
    .call-who { min-height: 1.5em; font-size: 16px; opacity: .8; }
    .big-ctl { display: flex; gap: var(--s-8); margin-top: var(--s-6); flex-wrap: wrap; justify-content: center; }
    .big-ctl button { display: grid; justify-items: center; gap: 10px; border: 0; background: none; color: #fff; font-size: 16px; font-weight: 650; cursor: pointer; }
    .bc { width: 84px; height: 84px; border-radius: 50%; display: grid; place-items: center; background: rgba(255,255,255,.2); transition: transform .25s var(--ease-spring), background .25s; }
    .big-ctl button:hover .bc { transform: scale(1.06); background: rgba(255,255,255,.3); }
    .big-ctl button.off .bc { background: #fff; color: #5b3e9e; }
    .big-ctl button.on .bc { background: rgba(255,255,255,.34); }
    .big-ctl .hang .bc { background: #e25c73; }
    .big-ctl .hang:hover .bc { background: #d63f4f; }
    .room.audio .topics li { font-size: 17px; }

    /* ---------------------------------------------------------------- after */
    .after { display: grid; gap: var(--s-6); }
    .after-head { display: flex; align-items: center; gap: var(--s-5); padding: var(--s-6) var(--s-8); border-radius: 28px; background: var(--grad-soft); border: 1px solid var(--accent-line); }
    .after-head h1 { font-size: clamp(28px, 3.4vw, 38px); }
    .after-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--s-5); align-items: start; }
    .faces { display: flex; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
    .face { display: grid; justify-items: center; gap: 6px; padding: 10px 8px; border-radius: 18px; border: 2px solid transparent; background: none; cursor: pointer; font-size: 12.5px; font-weight: 650; color: var(--ink-secondary); transition: all .3s var(--ease-spring); }
    .face:hover { background: var(--surface-hover); transform: translateY(-2px); }
    .face.on { border-color: var(--accent); background: var(--accent-wash); color: var(--accent-ink); }
    .recap { display: grid; gap: 6px; margin-bottom: var(--s-3); }
    .recap li { display: flex; align-items: center; gap: 8px; color: var(--ink-secondary); }
    .recap li.done { color: var(--positive); }
    .kept { margin: 0 0 var(--s-3); padding: 12px 16px; border-radius: 14px; background: var(--bg-sunken); white-space: pre-wrap; line-height: 1.6; }
    .ok { display: inline-flex; gap: 6px; align-items: center; color: var(--positive); font-weight: 650; }
    .next { display: grid; gap: 10px; margin-bottom: var(--s-4); }
    .next li { display: flex; gap: 10px; align-items: flex-start; color: var(--ink-secondary); }
    .next li app-icon { color: var(--accent); margin-top: 2px; }

    @media (max-width: 1100px) {
      .lobby, .room { grid-template-columns: 1fr; }
      .side { position: static; }
      .check { grid-template-columns: 1fr; }
    }
    @media (max-width: 760px) {
      .after-grid { grid-template-columns: 1fr; }
      .door { padding: var(--s-5); }
      .door-who { flex-direction: column; }
      .stage, .call { min-height: 520px; }
      .self { width: 92px; height: 104px; bottom: 90px; right: 12px; }
      .controls .leave { padding: 0 12px; }
      .big-ctl { gap: var(--s-5); }
      .bc { width: 72px; height: 72px; }
    }
  `,
})
export class SessionRoom implements OnInit {
  private readonly api = inject(Api);
  private readonly toasts = inject(Toasts);
  protected readonly meId = inject(Auth).me()?.id ?? 'neutral';

  /** From the route: /app/session/:appointmentId. */
  readonly appointmentId = input.required<string>();

  protected readonly time = time;
  protected readonly friendlyDay = friendlyDay;
  protected readonly capital = capital;
  protected readonly faces = [
    { value: 2, label: 'Lourd' },
    { value: 4, label: 'Fatigué·e' },
    { value: 6, label: 'Mitigé' },
    { value: 8, label: 'Soulagé·e' },
    { value: 10, label: 'Léger·e' },
  ];

  protected readonly loading = signal(true);
  protected readonly session = signal<TherapySession | null>(null);
  protected readonly appointments = signal<Appointment[]>([]);
  protected readonly entries = signal<JournalEntry[]>([]);
  protected readonly stage = signal<Stage>('lobby');
  protected readonly busy = signal(false);
  protected readonly muted = signal(false);
  protected readonly camOff = signal(false);
  protected readonly speaker = signal(true);
  protected readonly breathing = signal(false);
  protected readonly leaving = signal(false);
  protected readonly talking = signal<'them' | 'me' | 'none'>('them');
  protected readonly level = signal(0);
  protected readonly feeling = signal<number | null>(null);
  protected readonly kept = signal(false);
  protected readonly topics = signal<Topic[]>([]);
  protected readonly checks = signal<{ mic: Check; speaker: Check; camera: Check; network: Check }>({ mic: 'pending', speaker: 'pending', camera: 'pending', network: 'pending' });
  private readonly now = signal(Date.now());
  private joinedAt = 0;
  private spentSeconds = 0;
  protected note = '';
  protected draft = '';

  protected readonly therapist = computed(() => NAMES[this.session()?.therapistId ?? ''] ?? 'Votre thérapeute');
  protected readonly therapistFirst = computed(() => this.therapist().split(' ')[0]);
  protected readonly myFirst = computed(() => (NAMES[this.meId] ?? '').split(' ')[0] || 'à vous');
  protected readonly formatLabel = computed(() => humanise(this.session()?.mode ?? '').toLowerCase());
  protected readonly openAt = computed(() => new Date(new Date(this.session()?.scheduledStart ?? 0).getTime() - OPENS_BEFORE_MS).toISOString());
  protected readonly isOpen = computed(() => {
    const s = this.session();
    if (!s) return false;
    return !!s.demoOpen || s.status === 'LIVE' || this.now() >= new Date(this.openAt()).getTime();
  });
  protected readonly untilOpen = computed(() => {
    const ms = new Date(this.openAt()).getTime() - this.now();
    const m = Math.ceil(ms / 60_000);
    if (m < 60) return `dans ${m} minute${m > 1 ? 's' : ''}`;
    const h = Math.round(m / 60);
    if (h < 24) return `dans ${h} heure${h > 1 ? 's' : ''}`;
    return `${friendlyDay(this.openAt()).toLowerCase()} à ${time(this.openAt())}`;
  });
  protected readonly elapsed = computed(() => {
    const s = Math.max(0, Math.floor((this.now() - this.joinedAt) / 1000));
    return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  });
  protected readonly left = computed(() => this.topics().filter((t) => !t.done));
  protected readonly nextAppointment = computed(() => {
    const s = this.session();
    return this.appointments()
      .filter((a) => a.appointmentId !== s?.appointmentId && ['CONFIRMED', 'REQUESTED'].includes(a.status) && new Date(a.startsAt).getTime() > this.now())
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt))[0];
  });
  /** Suggestions come from the person's own recent writing, never invented for them. */
  protected readonly suggestions = computed(() => {
    const taken = new Set(this.topics().map((t) => t.text));
    return this.entries()
      .slice(0, 3)
      .map((e) => `Mon entrée « ${e.title} »`)
      .filter((x) => !taken.has(x));
  });

  constructor() {
    const tick = setInterval(() => {
      this.now.set(Date.now());
      if (this.stage() === 'room') {
        const r = Math.random();
        this.talking.set(r > 0.45 ? 'them' : r > 0.15 ? 'me' : 'none');
      }
    }, 1000);
    const meter = setInterval(() => {
      if (this.stage() === 'lobby') this.level.set(this.muted() ? 0 : Math.round(18 + Math.abs(Math.sin(Date.now() / 260)) * 55 + Math.random() * 20));
    }, 140);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(tick);
      clearInterval(meter);
    });
  }

  ngOnInit(): void {
    this.topics.set(this.readTopics());
    this.api.get<TherapySession[]>('/sessions').subscribe({
      next: (list) => {
        this.session.set(list.find((x) => x.appointmentId === this.appointmentId()) ?? null);
        this.loading.set(false);
        this.runChecks();
      },
      error: (e) => {
        this.loading.set(false);
        this.toasts.error(describe(e));
      },
    });
    this.api.get<Appointment[]>('/appointments').subscribe({ next: (l) => this.appointments.set(l), error: () => {} });
    this.api.get<JournalEntry[]>('/journal/entries').subscribe({ next: (l) => this.entries.set(l), error: () => {} });
  }

  /** The checks run one after another, so the person sees each device being looked at. */
  private runChecks(): void {
    const order: ('network' | 'mic' | 'camera')[] = ['network', 'mic', 'camera'];
    order.forEach((key, i) => {
      setTimeout(() => this.checks.update((c) => ({ ...c, [key]: 'checking' })), 300 + i * 700);
      setTimeout(() => this.checks.update((c) => ({ ...c, [key]: 'ok' })), 900 + i * 700);
    });
  }

  /** A real, short sound: the volume test works, it is not a picture of one. */
  protected playTone(): void {
    try {
      const ctx = new AudioContext();
      const osc = ctx.createOscillator(), gain = ctx.createGain();
      osc.frequency.value = 523;
      gain.gain.setValueAtTime(0.0001, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.18, ctx.currentTime + 0.05);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.9);
      osc.connect(gain).connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.95);
      osc.onended = () => void ctx.close();
    } catch {
      /* no audio output: the check still records that the person tried */
    }
    this.checks.update((c) => ({ ...c, speaker: 'ok' }));
  }

  protected openNow(): void {
    const s = this.session();
    if (!s) return;
    this.api.post<TherapySession>(`/sessions/${s.sessionId}/demo-open`).subscribe({
      next: (u) => {
        this.session.set({ ...s, ...u, demoOpen: true });
        this.toasts.info(`La salle est ouverte. ${this.therapistFirst()} vous attend.`);
      },
      error: (e) => this.toasts.error(describe(e)),
    });
  }

  protected enter(): void {
    const s = this.session();
    if (!s) return;
    this.busy.set(true);
    this.api.post(`/sessions/${s.sessionId}/join`).subscribe({
      next: () => {
        this.busy.set(false);
        this.joinedAt = Date.now();
        this.now.set(Date.now());
        this.breathing.set(false);
        this.stage.set('room');
        window.scrollTo({ top: 0 });
      },
      error: (e) => {
        this.busy.set(false);
        this.toasts.error(describe(e));
      },
    });
  }

  protected leave(): void {
    const s = this.session();
    this.leaving.set(false);
    this.spentSeconds += Math.floor((Date.now() - this.joinedAt) / 1000);
    if (s) this.api.post(`/sessions/${s.sessionId}/leave`).subscribe({ error: () => {} });
    this.stage.set('after');
    window.scrollTo({ top: 0 });
  }

  protected rejoin(): void {
    this.joinedAt = Date.now() - this.spentSeconds * 1000;
    this.now.set(Date.now());
    this.stage.set('room');
    window.scrollTo({ top: 0 });
  }

  protected spentLabel(): string {
    const m = Math.max(1, Math.round(this.spentSeconds / 60));
    return `${m} minute${m > 1 ? 's' : ''}`;
  }

  protected feel(value: number): void {
    this.feeling.set(value);
    this.api.post('/checkins', { mood: value, note: 'Après la séance' }).subscribe({
      next: () => this.toasts.success('Noté dans vos bilans.'),
      error: (e) => this.toasts.error(describe(e)),
    });
  }

  protected keep(): void {
    const s = this.session();
    if (!s || !this.note.trim()) return;
    this.busy.set(true);
    this.api.post('/journal/entries', { title: `Après la séance avec ${this.therapistFirst()}`, body: this.note.trim(), mood: this.feeling() ?? undefined, tags: ['séance'] }).subscribe({
      next: () => {
        this.busy.set(false);
        this.kept.set(true);
      },
      error: (e) => {
        this.busy.set(false);
        this.toasts.error(describe(e));
      },
    });
  }

  // ---------------------------------------------------------------- topics, kept for this tab
  protected add(): void {
    this.addText(this.draft);
    this.draft = '';
  }

  protected addText(text: string): void {
    const t = text.trim();
    if (!t || this.topics().some((x) => x.text === t)) return;
    this.saveTopics([...this.topics(), { text: t, done: false }]);
  }

  protected remove(i: number): void {
    this.saveTopics(this.topics().filter((_, j) => j !== i));
  }

  protected toggle(i: number): void {
    this.saveTopics(this.topics().map((t, j) => (j === i ? { ...t, done: !t.done } : t)));
  }

  private key(): string {
    return 'maquette.sujets.' + this.appointmentId();
  }

  private readTopics(): Topic[] {
    try {
      return JSON.parse(sessionStorage.getItem(this.key()) ?? '[]') as Topic[];
    } catch {
      return [];
    }
  }

  private saveTopics(list: Topic[]): void {
    this.topics.set(list);
    try {
      sessionStorage.setItem(this.key(), JSON.stringify(list));
    } catch {
      /* storage unavailable: the list lives as long as the page */
    }
  }
}
