import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { and, asc, count, desc, eq, gt, gte, lt, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import { z } from "zod";
import { getDb } from "../db/index.js";
import { auditLogs, users } from "../db/schema.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { writeAuditLog } from "../services/audit.service.js";
import type { AppEnv } from "../types.js";

/**
 * Read-only audit log viewer for admins. There is deliberately no write,
 * update or delete route here: Talon never deletes audit rows (removing an
 * account only clears the actor, see DELETE /api/users/:id).
 */
export const auditLogRoutes = new Hono<AppEnv>();
auditLogRoutes.use("*", requireAuth, requireRole("ADMIN"));

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD.");
const listQuerySchema = z
  .object({
    /** First and last Central-time calendar day to include (inclusive). */
    from: day.optional(),
    to: day.optional(),
    actorId: z.coerce.number().int().positive().optional(),
    action: z.string().regex(/^[A-Z_]{1,64}$/).optional(),
    entityType: z.string().regex(/^[A-Za-z]{1,64}$/).optional(),
    page: z.coerce.number().int().min(1).max(10_000).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(25),
  })
  .refine((q) => !q.from || !q.to || q.from <= q.to, { message: "The start date must be on or before the end date.", path: ["to"] });

/** The account an event is about, when the record is a user (sign-ins have no actor yet). */
const subject = alias(users, "subject");

const TIME_ZONE = "America/Chicago";
const zoneParts = new Intl.DateTimeFormat("en-US", {
  timeZone: TIME_ZONE, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
});

/** Milliseconds Central time is ahead of UTC at `instant` (negative: -5h or -6h). */
function centralOffset(instant: number): number {
  const parts = Object.fromEntries(zoneParts.formatToParts(new Date(instant)).map((p) => [p.type, Number(p.value)]));
  return Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second) - Math.floor(instant / 1000) * 1000;
}

/** The UTC instant of midnight at the start of a Central-time calendar day, `daysLater` days after `date`. */
function centralMidnight(date: string, daysLater = 0): Date {
  const [y, m, d] = date.split("-").map(Number);
  const wall = Date.UTC(y, m - 1, d + daysLater);
  let instant = wall - centralOffset(wall);
  instant = wall - centralOffset(instant); // Second pass settles daylight-saving edges.
  return new Date(instant);
}

/** Audit log views are themselves audited, at most once per admin in this window, so browsing does not bury real events. */
const VIEW_AUDIT_WINDOW_SECONDS = 10 * 60;

auditLogRoutes.get("/", async (c) => {
  const query = listQuerySchema.parse(c.req.query());
  const db = getDb(c.env.DB);

  const conditions: SQL[] = [];
  if (query.from) conditions.push(gte(auditLogs.createdAt, centralMidnight(query.from)));
  if (query.to) conditions.push(lt(auditLogs.createdAt, centralMidnight(query.to, 1)));
  if (query.actorId) conditions.push(eq(auditLogs.userId, query.actorId));
  if (query.action) conditions.push(eq(auditLogs.action, query.action));
  if (query.entityType) conditions.push(eq(auditLogs.entityType, query.entityType));
  const where = conditions.length ? and(...conditions) : undefined;

  const [rows, [{ total }]] = await Promise.all([
    db
      .select({
        id: auditLogs.id,
        createdAt: auditLogs.createdAt,
        action: auditLogs.action,
        entityType: auditLogs.entityType,
        entityId: auditLogs.entityId,
        metadata: auditLogs.metadata,
        ipAddress: auditLogs.ipAddress,
        actorId: auditLogs.userId,
        actorFirstName: users.firstName,
        actorLastName: users.lastName,
        actorPreferredName: users.preferredName,
        actorRole: users.role,
        subjectFirstName: subject.firstName,
        subjectLastName: subject.lastName,
        subjectPreferredName: subject.preferredName,
      })
      .from(auditLogs)
      .leftJoin(users, eq(auditLogs.userId, users.id))
      .leftJoin(subject, and(eq(auditLogs.entityType, "User"), eq(auditLogs.entityId, subject.id)))
      .where(where)
      .orderBy(desc(auditLogs.createdAt), desc(auditLogs.id))
      .limit(query.pageSize)
      .offset((query.page - 1) * query.pageSize),
    db.select({ total: count() }).from(auditLogs).where(where),
  ]);

  await auditView(c, query);

  return c.json({
    page: query.page,
    pageSize: query.pageSize,
    total,
    events: rows.map(({ actorFirstName, actorLastName, actorPreferredName, actorRole, actorId, subjectFirstName, subjectLastName, subjectPreferredName, ...row }) => ({
      ...row,
      entityName: subjectFirstName === null ? null : `${subjectPreferredName ?? subjectFirstName} ${subjectLastName}`,
      actor: actorId === null || actorFirstName === null
        ? null
        : { id: actorId, name: `${actorPreferredName ?? actorFirstName} ${actorLastName}`, role: actorRole },
    })),
  });
});

/** Values that appear in the log, for the filter dropdowns. */
auditLogRoutes.get("/filters", async (c) => {
  const db = getDb(c.env.DB);
  const [actions, entityTypes] = await Promise.all([
    db.selectDistinct({ value: auditLogs.action }).from(auditLogs).orderBy(asc(auditLogs.action)),
    db.selectDistinct({ value: auditLogs.entityType }).from(auditLogs).orderBy(asc(auditLogs.entityType)),
  ]);
  return c.json({ actions: actions.map((r) => r.value), entityTypes: entityTypes.map((r) => r.value) });
});

async function auditView(c: Parameters<typeof writeAuditLog>[0], filters: z.infer<typeof listQuerySchema>) {
  const me = c.get("user");
  const since = new Date(Date.now() - VIEW_AUDIT_WINDOW_SECONDS * 1000);
  const recent = await getDb(c.env.DB)
    .select({ id: auditLogs.id })
    .from(auditLogs)
    .where(and(eq(auditLogs.userId, me.id), eq(auditLogs.action, "AUDIT_LOG_VIEW"), gt(auditLogs.createdAt, since)))
    .limit(1);
  if (recent.length) return;
  const { page: _page, pageSize: _pageSize, ...applied } = filters;
  await writeAuditLog(c, "AUDIT_LOG_VIEW", "AuditLog", undefined, { filters: applied });
}

// Keep the router strictly read-only even if someone adds a method by mistake upstream.
auditLogRoutes.on(["POST", "PUT", "PATCH", "DELETE"], "*", () => {
  throw new HTTPException(405, { message: "Audit logs are read-only." });
});
