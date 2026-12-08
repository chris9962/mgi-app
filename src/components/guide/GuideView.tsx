"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";

// Mô tả của một bước: không hiện chữ "Đang tải…" vì một màn có nhiều bước.
export function GuideView({ html }: { html: string }) {
  const host = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");

  // CKEditor nằm ngoài React: tải khi hướng dẫn hiện ra. Tải lỗi thì chỉ phần hướng dẫn báo lỗi, học sinh vẫn nộp ảnh được.
  useEffect(() => {
    const el = host.current?.appendChild(document.createElement("div"));
    if (!el) return;
    let gone = false;
    const ready = import("@/lib/guideEditor").then((m) => {
      if (gone) return null;
      return m.createStepView(el, html);
    });
    ready.then(
      () => !gone && setStatus("ready"),
      () => !gone && setStatus("failed"),
    );
    return () => {
      gone = true;
      ready
        .then((editor) => editor?.destroy())
        .catch(() => {})
        .finally(() => el.remove());
    };
  }, [html]);

  return (
    <>
      {status === "failed" && (
        <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-danger">
          Không tải được hướng dẫn.
          <Button variant="secondary" onClick={() => window.location.reload()}>
            Tải lại trang
          </Button>
        </div>
      )}
      <div ref={host} className="guide-content guide-view guide-step" hidden={status !== "ready"} />
    </>
  );
}
