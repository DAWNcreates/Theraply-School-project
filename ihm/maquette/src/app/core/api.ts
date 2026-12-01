import { Injectable } from '@angular/core';
import { Observable, defer, delay, of, throwError, timer, mergeMap } from 'rxjs';
import { ApiError } from './api-error';
import { backend } from './mock/backend';

export { ApiError } from './api-error';
export type { ProblemDetail } from './api-error';

export type Query = Record<string, string | number | boolean | undefined | null | string[]>;

/**
 * The single door to the backend — in the maquette, to the fake one.
 *
 * <p>Same interface as the real client, so not one screen had to change the way it asks for data.
 * Each answer arrives after a short, slightly variable delay, as it would over a network: the
 * loading states and their animations are part of what the maquette shows.
 */
@Injectable({ providedIn: 'root' })
export class Api {
  readonly base = '/api/v1';

  get<T>(path: string, query?: Query): Observable<T> {
    return this.call<T>('GET', path, undefined, query);
  }

  post<T>(path: string, body?: unknown, query?: Query): Observable<T> {
    return this.call<T>('POST', path, body, query);
  }

  put<T>(path: string, body?: unknown): Observable<T> {
    return this.call<T>('PUT', path, body);
  }

  patch<T>(path: string, body?: unknown): Observable<T> {
    return this.call<T>('PATCH', path, body);
  }

  delete<T>(path: string, body?: unknown): Observable<T> {
    return this.call<T>('DELETE', path, body);
  }

  /** Multipart upload, for message attachments: the maquette keeps only the file name. */
  upload<T>(path: string, file: File, fields?: Record<string, string>): Observable<T> {
    return this.call<T>('POST', path, { fileName: file.name, ...fields });
  }

  private call<T>(method: string, path: string, body?: unknown, query?: Query): Observable<T> {
    const latency = method === 'GET' ? 160 + Math.random() * 380 : 260 + Math.random() * 420;
    return timer(latency).pipe(
      mergeMap(() =>
        defer(() => {
          try {
            const result = backend.handle(method, path.split('?')[0], structuredClone(body), (query ?? {}) as Record<string, unknown>);
            return of(result === undefined ? (null as T) : (structuredClone(result) as T));
          } catch (error) {
            return throwError(() => error);
          }
        }),
      ),
      delay(0),
    );
  }
}

/** The message to show a person for a failure. Falls back sensibly rather than showing a code. */
export function describe(error: unknown): string {
  if (error instanceof ApiError) {
    return error.problem.detail || error.problem.title || 'Une erreur est survenue.';
  }
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return 'Une erreur est survenue.';
}
