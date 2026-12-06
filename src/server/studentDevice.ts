import { and, eq, inArray, isNull } from "drizzle-orm";
import { db } from "./db/client";
import { customerBanks, customerSessions, customers, schools } from "./db/schema";
import { hashToken } from "./auth/session";
import { MAX_PROFILES, profileStage, type DeviceSummary } from "@/lib/studentDevice";

// Giữ thứ tự token gửi lên: web gửi theo thứ tự mở gần nhất, cookie chỉ bổ sung hồ sơ web đã mất.
export async function deviceProfiles(tokens: string[]): Promise<DeviceSummary[]> {
  const unique = [...new Set(tokens)].slice(0, MAX_PROFILES * 2);
  if (!unique.length) return [];
  const hashes = new Map(unique.map((t) => [hashToken(t), t]));
  const rows = await db
    .select({
      tokenHash: customerSessions.tokenHash,
      id: customers.id,
      fullName: customers.fullName,
      className: customers.className,
      status: customers.status,
      schoolId: schools.id,
      schoolName: schools.name,
    })
    .from(customerSessions)
    .innerJoin(customers, eq(customers.id, customerSessions.customerId))
    .innerJoin(schools, eq(schools.id, customers.schoolId))
    .where(
      and(
        inArray(customerSessions.tokenHash, [...hashes.keys()]),
        isNull(customerSessions.revokedAt),
      ),
    );
  if (!rows.length) return [];
  const banks = await db
    .select({
      customerId: customerBanks.customerId,
      status: customerBanks.status,
      added: customerBanks.added,
    })
    .from(customerBanks)
    .where(
      inArray(
        customerBanks.customerId,
        rows.map((r) => r.id),
      ),
    );
  const byToken = new Map(rows.map((r) => [hashes.get(r.tokenHash)!, r]));
  return unique
    .flatMap((token) => {
      const r = byToken.get(token);
      if (!r) return [];
      const own = banks.filter((b) => b.customerId === r.id);
      return [
        {
          id: r.id,
          token,
          fullName: r.fullName,
          className: r.className,
          school: { id: r.schoolId, name: r.schoolName },
          stage: profileStage(r.status, own),
        },
      ];
    })
    .slice(0, MAX_PROFILES);
}
