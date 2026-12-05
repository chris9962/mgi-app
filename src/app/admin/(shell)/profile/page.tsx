import { TopBar } from "@/components/shell/TopBar";
import { ChangePasswordRow, EditInfoRow } from "@/components/profile/ProfileActions";
import { NotificationSettings } from "@/components/profile/NotificationSettings";
import { ProfileGroup as Group } from "@/components/profile/ProfileGroup";
import { kindsFor } from "@/lib/notifications";
import { ROLE_LABEL } from "@/lib/types";
import { requirePage } from "@/server/auth/current";
import { readPrefs } from "@/server/notifications";

export const metadata = { title: "Cá nhân" };

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex min-h-12 items-center justify-between gap-4 px-4 text-sm">
      <span className="text-text-2">{label}</span>
      <b className="min-w-0 text-right font-semibold wrap-anywhere">{value}</b>
    </div>
  );
}

export default async function ProfilePage() {
  const user = await requirePage();
  return (
    <>
      <TopBar title="Cá nhân" />
      <main className="flex max-w-[560px] flex-col gap-6 p-6">
        <Group title="Thông tin cá nhân">
          <Row label="Họ tên" value={user.fullName} />
          <Row label="Tên đăng nhập" value={user.username} />
          <Row
            label="Số điện thoại"
            value={user.phone ?? <span className="font-normal text-text-3">Chưa có</span>}
          />
          <Row label="Chức danh" value={user.title || ROLE_LABEL[user.role]} />
          <EditInfoRow fullName={user.fullName} phone={user.phone ?? ""} />
        </Group>
        <NotificationSettings kinds={kindsFor(user)} prefs={await readPrefs(user.id)} />
        <Group title="Bảo mật">
          <ChangePasswordRow />
        </Group>
      </main>
    </>
  );
}
