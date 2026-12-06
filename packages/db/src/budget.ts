import { sql } from "drizzle-orm";
import { BudgetExceededError, type Db, type OrgContext, requireMember, ValidationError } from "./internal.ts";

export const DEFAULT_DAILY_TOKEN_LIMIT = 500_000;

// Reserve tokens against the organization's UTC-day ceiling BEFORE calling the model. One atomic statement:
// concurrent calls cannot overspend, and the count only moves when the reservation fits.
// The estimate is conservative (see budgeted() in platform), so the ceiling errs on the side of stopping early.
export function aiBudgetRepo(db: Db, ctx: OrgContext, defaultLimit = DEFAULT_DAILY_TOKEN_LIMIT) {
  return {
    async reserve(tokens: number, now = new Date()) {
      requireMember(ctx);
      if (!Number.isInteger(tokens) || tokens <= 0) throw new ValidationError("tokens must be a positive integer");
      if (tokens > defaultLimit) throw new BudgetExceededError("request is larger than the daily budget");
      const day = now.toISOString().slice(0, 10);
      const res: any = await db.execute(sql`
        INSERT INTO app.ai_budgets (org_id, day, tokens_used, token_limit) VALUES (${ctx.orgId}, ${day}, ${tokens}, ${defaultLimit})
        ON CONFLICT (org_id, day) DO UPDATE SET tokens_used = app.ai_budgets.tokens_used + ${tokens}
        WHERE app.ai_budgets.tokens_used + ${tokens} <= app.ai_budgets.token_limit
        RETURNING tokens_used`);
      const rows = res.rows ?? res;
      if (!rows.length) throw new BudgetExceededError("daily AI budget used up");
      return Number(rows[0].tokens_used);
    },
  };
}
