import { requirePage } from "@/server/auth/current";
import { manualQueuedCount } from "@/server/insuranceList";
import { failedZaloCount } from "@/server/zalo/queue";
import { can } from "@/lib/permissions";
import { RELEASES } from "@/lib/releases";
import { ROLE_LABEL } from "@/lib/types";
import { menuFor } from "@/components/shell/menu";
import { AppShell } from "@/components/shell/AppShell";

export default async function ShellLayout({ children }: { children: React.ReactNode }) {
  const user = await requirePage();
  const [failedZalo, manualOrders] = await Promise.all([
    can(user, "customers") ? failedZaloCount(user) : 0,
    manualQueuedCount(user),
  ]);
  const groups = menuFor(user, { "/zalo": failedZalo, "/insurance": manualOrders });
  return (
    <AppShell
      groups={groups}
      fullName={user.fullName}
      title={user.title || ROLE_LABEL[user.role]}
      version={RELEASES[0].version}
    >
      {children}
    </AppShell>
  );
}
