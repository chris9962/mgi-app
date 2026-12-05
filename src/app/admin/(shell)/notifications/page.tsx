import { NotificationsView } from "@/components/notifications/NotificationsView";
import { requirePage } from "@/server/auth/current";
import { listNotifications } from "@/server/notifications";

export const metadata = { title: "Thông báo" };

export default async function NotificationsPage() {
  const user = await requirePage();
  return <NotificationsView first={await listNotifications(user.id, 1)} />;
}
