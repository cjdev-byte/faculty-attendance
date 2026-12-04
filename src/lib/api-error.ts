import { NextResponse } from "next/server";

/** Errors deliberately written for an API client. Their text is safe to return. */
export class UserFacingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UserFacingError";
  }
}

/**
 * Return a safe client message. Internal errors are logged for administrators
 * but their text (which can include file paths, SQL or Prisma details) is never
 * sent to the browser.
 */
export function publicApiError(error: unknown, fallback: string): string {
  if (error instanceof UserFacingError) return error.message;
  console.error("[api] Unexpected request failure:", error);
  return fallback;
}

type RouteHandler<T extends unknown[]> = (...args: T) => Promise<Response>;

/** Catch-all boundary for route handlers that do not have a specific mapping. */
export function withApiErrorHandling<T extends unknown[]>(
  handler: RouteHandler<T>,
  fallback = "The request could not be completed. Please try again.",
): RouteHandler<T> {
  return async (...args: T) => {
    try {
      return await handler(...args);
    } catch (error) {
      console.error("[api] Unhandled request failure:", error);
      return NextResponse.json({ error: fallback }, { status: 500 });
    }
  };
}
