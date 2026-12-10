"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { CONSENT_SECTIONS, CONSENT_TITLE } from "@/lib/consent";
import { studentApi } from "@/lib/studentApi";

export function ConsentSections() {
  return CONSENT_SECTIONS.map((section) => (
    <section key={section.title}>
      <h3 className="text-[15px] font-semibold">{section.title}</h3>
      <ul className="list-disc pl-5 text-text-2">
        {section.lines.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </section>
  ));
}

// Điều khoản đổi sau khi học sinh đã đồng ý bản cũ: hộp không đóng được tới khi đồng ý bản mới.
export function ConsentAgainDialog({ onAccepted }: { onAccepted: () => Promise<void> }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function accept() {
    setPending(true);
    setError("");
    const r = await studentApi("POST", "/api/customers/me/consent");
    if (r.ok) return onAccepted();
    setPending(false);
    setError(r.message);
  }

  return (
    <Dialog
      open
      title={CONSENT_TITLE}
      onClose={() => undefined}
      dismissible={false}
      footer={
        <Button type="button" onClick={accept} disabled={pending}>
          Đồng ý
        </Button>
      }
    >
      <ConsentSections />
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
    </Dialog>
  );
}
