import { TopBar } from "@/components/shell/TopBar";
import { BankDoneTextsCard } from "@/components/settings/BankDoneTextsCard";
import { SettingsForm } from "@/components/settings/SettingsForm";
import { requirePage } from "@/server/auth/current";
import { listBankDoneTexts } from "@/server/bankDoneTexts";
import { getSettings } from "@/server/settings";

export const metadata = { title: "Cài đặt" };

export default async function SettingsPage() {
  await requirePage("system");
  const [settings, texts] = await Promise.all([getSettings(), listBankDoneTexts()]);
  return (
    <>
      <TopBar title="Cài đặt" />
      <main className="flex flex-col gap-4 p-6">
        <SettingsForm initial={settings} />
        <BankDoneTextsCard rows={texts} />
      </main>
    </>
  );
}
