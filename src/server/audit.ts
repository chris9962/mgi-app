import { isIP } from "node:net";
import { db } from "./db/client";
import { auditLog } from "./db/schema";

type Executor = Pick<typeof db, "insert">;

export type AuditEntry = {
  // null: học sinh thao tác ở web học sinh, không có tài khoản.
  userId: string | null;
  action: string;
  targetType: string;
  targetId: string;
  detail?: unknown;
  ip?: string | null;
};

export async function writeAudit(executor: Executor, entry: AuditEntry): Promise<void> {
  await executor.insert(auditLog).values({
    ...entry,
    detail: entry.detail ?? null,
    ip: entry.ip && isIP(entry.ip) ? entry.ip : null,
  });
}

export { ipFrom } from "./http/ip";
