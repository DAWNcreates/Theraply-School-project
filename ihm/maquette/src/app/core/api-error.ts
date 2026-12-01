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
    super(problem.detail || problem.title || 'Une erreur est survenue.');
  }

  get code(): string {
    return this.problem.code ?? '';
  }

  get fieldErrors(): Record<string, string> {
    const out: Record<string, string> = {};
    for (const e of this.problem.errors ?? []) {
      out[e.field] = e.message;
    }
    return out;
  }
}

export const problem = (status: number, title: string, detail?: string, code?: string, errors?: ProblemDetail['errors']) =>
  new ApiError(status, { status, title, detail, code, errors });
