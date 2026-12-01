import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, throwError } from 'rxjs';

/** The API's error shape: RFC 9457 Problem Details, as the backend returns it. */
export interface ProblemDetail {
  type?: string;
  title?: string;
  status?: number;
  detail?: string;
  instance?: string;
  /** The backend's stable machine code, for example {@code consent-required}. */
  code?: string;
  correlationId?: string;
  errors?: { field: string; message: string }[];
  [key: string]: unknown;
}

/** A failed call, carrying the problem the backend described. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly problem: ProblemDetail,
  ) {
    super(problem.detail || problem.title || 'Something went wrong.');
  }

  /** The backend's stable code, which is what behaviour should branch on — never the message. */
  get code(): string {
    return this.problem.code ?? '';
  }

  /** Field errors from validation, keyed by field name. */
  get fieldErrors(): Record<string, string> {
    const out: Record<string, string> = {};
    for (const e of this.problem.errors ?? []) {
      out[e.field] = e.message;
    }
    return out;
  }
}

export type Query = Record<string, string | number | boolean | undefined | null | string[]>;

/**
 * The single door to the backend.
 *
 * <p>Everything goes through here so that three things happen in one place: the base URL, the
 * translation of Problem Details into a typed {@link ApiError}, and the query-parameter handling
 * that drops empty values instead of sending `?status=undefined`.
 *
 * <p>Authentication is not here — it is an interceptor, so that a call site never has to remember
 * to attach a token, and so refreshing an expired one cannot be forgotten.
 */
@Injectable({ providedIn: 'root' })
export class Api {
  private readonly http = inject(HttpClient);

  /** Relative on purpose: the dev proxy and the nginx container both route `/api` to the API. */
  readonly base = '/api/v1';

  get<T>(path: string, query?: Query): Observable<T> {
    return this.http
      .get<T>(this.base + path, { params: this.params(query) })
      .pipe(catchError(toApiError));
  }

  post<T>(path: string, body?: unknown, query?: Query): Observable<T> {
    return this.http
      .post<T>(this.base + path, body ?? {}, { params: this.params(query) })
      .pipe(catchError(toApiError));
  }

  put<T>(path: string, body?: unknown): Observable<T> {
    return this.http.put<T>(this.base + path, body ?? {}).pipe(catchError(toApiError));
  }

  patch<T>(path: string, body?: unknown): Observable<T> {
    return this.http.patch<T>(this.base + path, body ?? {}).pipe(catchError(toApiError));
  }

  delete<T>(path: string, body?: unknown): Observable<T> {
    return this.http
      .request<T>('delete', this.base + path, { body: body ?? undefined })
      .pipe(catchError(toApiError));
  }

  /** Multipart upload, for message attachments. */
  upload<T>(path: string, file: File, fields?: Record<string, string>): Observable<T> {
    const form = new FormData();
    form.append('file', file, file.name);
    for (const [key, value] of Object.entries(fields ?? {})) {
      form.append(key, value);
    }
    return this.http.post<T>(this.base + path, form).pipe(catchError(toApiError));
  }

  private params(query?: Query): HttpParams {
    let params = new HttpParams();
    for (const [key, value] of Object.entries(query ?? {})) {
      if (value === undefined || value === null || value === '') {
        continue;
      }
      if (Array.isArray(value)) {
        for (const item of value) {
          params = params.append(key, item);
        }
      } else {
        params = params.set(key, String(value));
      }
    }
    return params;
  }
}

function toApiError(error: unknown): Observable<never> {
  if (error instanceof HttpErrorResponse) {
    const problem: ProblemDetail =
      error.error && typeof error.error === 'object' ? error.error : {};
    if (error.status === 0) {
      return throwError(
        () =>
          new ApiError(0, {
            title: 'No connection',
            detail: 'The server could not be reached. Check that the backend is running.',
          }),
      );
    }
    return throwError(() => new ApiError(error.status, problem));
  }
  return throwError(() => error);
}

/** The message to show a person for a failure. Falls back sensibly rather than showing a code. */
export function describe(error: unknown): string {
  if (error instanceof ApiError) {
    return error.problem.detail || error.problem.title || 'Something went wrong.';
  }
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return 'Something went wrong.';
}
