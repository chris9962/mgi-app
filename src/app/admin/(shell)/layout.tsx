import { requirePage } from "@/server/auth/current";
import { RELEASES } from "@/lib/releases";
import { ROLE_LABEL } from "@/lib/types";
import { menuFor } from "@/components/shell/menu";
import { AppShell } from "@/components/shell/AppShell";

export default async function ShellLayout({ children }: { children: React.ReactNode }) {
  const user = await requirePage();
  const groups = menuFor(user);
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
