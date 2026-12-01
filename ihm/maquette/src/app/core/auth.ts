import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import {
  BehaviorSubject,
  Observable,
  catchError,
  filter,
  map,
  switchMap,
  take,
  tap,
  throwError,
} from 'rxjs';
import { Api } from './api';

export type Role = 'PATIENT' | 'THERAPIST' | 'ADMIN';

export interface TokenResponse {
  accessToken: string;
  refreshToken: string;
  tokenType: string;
  accessTokenExpiresAt: string;
}

export interface Me {
  id: string;
  email: string;
  role: Role;
  status: 'PENDING' | 'ACTIVE' | 'SUSPENDED' | 'DELETED';
  locale: string;
  timeZone: string;
  country: string;
  phoneNumber?: string;
  phoneVerified?: boolean;
  dateOfBirth?: string;
  lastLoginAt?: string;
}

const ACCESS_KEY = 'theraply.access';
const REFRESH_KEY = 'theraply.refresh';

/**
 * Who is signed in, and how the app proves it.
 *
 * <p>Tokens are kept in `localStorage`. That is a real trade: it survives a reload, which is what
 * people expect, but it is readable by any script that manages to run on the page. The safer
 * option — a refresh token in an httpOnly cookie — is not available, because the API returns the
 * refresh token in the response body by design. The mitigations that matter are therefore on the
 * other side: a 15-minute access token, refresh-token rotation with family revocation, and a
 * strict CSP.
 */
@Injectable({ providedIn: 'root' })
export class Auth {
  private readonly api = inject(Api);
  private readonly router = inject(Router);

  private readonly accessToken = signal<string | null>(localStorage.getItem(ACCESS_KEY));
  private readonly refreshToken = signal<string | null>(localStorage.getItem(REFRESH_KEY));

  readonly me = signal<Me | null>(null);
  readonly signedIn = computed(() => this.accessToken() !== null);
  readonly role = computed<Role | null>(() => this.me()?.role ?? null);

  /** True once the first `/me` call has settled, so guards do not redirect prematurely. */
  readonly ready = signal(false);

  /** In-flight refresh, so ten parallel 401s cause one refresh rather than ten. */
  private refreshing: BehaviorSubject<string | null> | null = null;

  token(): string | null {
    return this.accessToken();
  }

  /** Loads the signed-in user, if there is one. Called once at startup. */
  restore(): Observable<Me | null> {
    if (!this.accessToken()) {
      this.ready.set(true);
      return new Observable((s) => {
        s.next(null);
        s.complete();
      });
    }
    return this.api.get<Me>('/me').pipe(
      tap((me) => {
        this.me.set(me);
        this.ready.set(true);
      }),
      catchError(() => {
        this.clear();
        this.ready.set(true);
        return new Observable<Me | null>((s) => {
          s.next(null);
          s.complete();
        });
      }),
    );
  }

  login(email: string, password: string): Observable<Me> {
    return this.api
      .post<TokenResponse>('/auth/login', { email, password })
      .pipe(switchMap((tokens) => this.accept(tokens)));
  }

  register(body: {
    email: string;
    password: string;
    role: 'PATIENT' | 'THERAPIST';
    locale: string;
    timeZone: string;
    country: string;
    dateOfBirth: string;
    acceptedConsents: string[];
  }): Observable<Me> {
    return this.api
      .post<TokenResponse>('/auth/register', body)
      .pipe(switchMap((tokens) => this.accept(tokens)));
  }

  logout(): void {
    const refresh = this.refreshToken();
    if (refresh) {
      // Best effort: the local session ends either way.
      this.api.post('/auth/logout', { refreshToken: refresh }).subscribe({ error: () => {} });
    }
    this.clear();
    void this.router.navigate(['/sign-in']);
  }

  /** Exchanges the refresh token for a new access token; shared by every waiting request. */
  refresh(): Observable<string> {
    if (this.refreshing) {
      return this.refreshing.pipe(
        filter((token): token is string => token !== null),
        take(1),
      );
    }
    const refresh = this.refreshToken();
    if (!refresh) {
      return throwError(() => new Error('No refresh token'));
    }
    this.refreshing = new BehaviorSubject<string | null>(null);

    return this.api.post<TokenResponse>('/auth/refresh', { refreshToken: refresh }).pipe(
      tap((tokens) => {
        this.store(tokens);
        this.refreshing?.next(tokens.accessToken);
        this.refreshing = null;
      }),
      map((tokens) => tokens.accessToken),
      catchError((error) => {
        this.refreshing = null;
        this.clear();
        void this.router.navigate(['/sign-in']);
        return throwError(() => error);
      }),
    );
  }

  /** Where this person belongs after signing in. */
  home(): string {
    switch (this.role()) {
      case 'THERAPIST':
        return '/therapist';
      case 'ADMIN':
        return '/admin';
      default:
        return '/app';
    }
  }

  private accept(tokens: TokenResponse): Observable<Me> {
    this.store(tokens);
    return this.api.get<Me>('/me').pipe(
      tap((me) => {
        this.me.set(me);
        this.ready.set(true);
      }),
    );
  }

  private store(tokens: TokenResponse): void {
    this.accessToken.set(tokens.accessToken);
    this.refreshToken.set(tokens.refreshToken);
    localStorage.setItem(ACCESS_KEY, tokens.accessToken);
    localStorage.setItem(REFRESH_KEY, tokens.refreshToken);
  }

  private clear(): void {
    this.accessToken.set(null);
    this.refreshToken.set(null);
    this.me.set(null);
    localStorage.removeItem(ACCESS_KEY);
    localStorage.removeItem(REFRESH_KEY);
  }
}

/** Paths that must not carry a token, and must never trigger a refresh loop. */
const ANONYMOUS = ['/auth/login', '/auth/register', '/auth/refresh', '/auth/logout'];

/**
 * Attaches the access token, and recovers from an expired one exactly once.
 *
 * <p>A 401 on an authenticated call means the 15-minute token ran out mid-session; refreshing and
 * replaying is invisible to the person using the app. A 401 on the refresh itself means the
 * session is genuinely over, and {@link Auth.refresh} sends them to sign in.
 */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(Auth);
  const anonymous = ANONYMOUS.some((path) => req.url.includes(path));
  const token = auth.token();

  const authorized =
    token && !anonymous ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : req;

  return next(authorized).pipe(
    catchError((error: unknown) => {
      if (error instanceof HttpErrorResponse && error.status === 401 && !anonymous && token) {
        return auth
          .refresh()
          .pipe(
            switchMap((fresh) =>
              next(req.clone({ setHeaders: { Authorization: `Bearer ${fresh}` } })),
            ),
          );
      }
      return throwError(() => error);
    }),
  );
};

/** Requires a signed-in user. */
export const signedIn: CanActivateFn = () => {
  const auth = inject(Auth);
  const router = inject(Router);
  return auth.signedIn() ? true : router.createUrlTree(['/sign-in']);
};

/** Requires one of the given roles, and sends everyone else to their own home. */
export function hasRole(...roles: Role[]): CanActivateFn {
  return () => {
    const auth = inject(Auth);
    const router = inject(Router);
    if (!auth.signedIn()) {
      return router.createUrlTree(['/sign-in']);
    }
    const role = auth.role();
    return role && roles.includes(role) ? true : router.createUrlTree([auth.home()]);
  };
}
