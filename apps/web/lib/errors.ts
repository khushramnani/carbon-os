import { BudgetExceededError, ForbiddenError, InvalidTransitionError, NotFoundError, ValidationError } from "@carbonos/db";
import { MappingError } from "@carbonos/core/monitoring";

// Known errors map to a fixed status and a fixed code. Only ValidationError and MappingError messages (written by us) reach the user.
// Everything else is logged in full with a request id and answered with a generic body: no stack, SQL or host names leave the server.
export function errorResponse(e: unknown, requestId: string = crypto.randomUUID()): Response {
  const body = (status: number, error: string, message?: string) => Response.json({ error, ...(message ? { message } : {}), requestId }, { status, headers: { "x-request-id": requestId } });
  if (e instanceof ValidationError || e instanceof MappingError) return body(400, "invalid_request", e.message);
  if (e instanceof ForbiddenError) return body(403, "forbidden");
  if (e instanceof NotFoundError) return body(404, "not_found");
  if (e instanceof InvalidTransitionError) return body(409, "conflict");
  if (e instanceof BudgetExceededError) return body(429, "budget_exceeded");
  const err = e instanceof Error ? e : new Error(String(e));
  console.error(JSON.stringify({ level: "error", requestId, name: err.name, message: err.message, stack: err.stack }));
  return body(500, "internal_error");
}
