"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";

// html chỉ dùng lúc mở: sau đó CKEditor giữ nội dung và báo bản mới qua onChange.
// label là tên ô cho trình đọc màn hình.
export function GuideEditor({
  html,
  onChange,
  label,
}: {
  html: string;
  onChange: (html: string) => void;
  label: string;
}) {
  const toolbar = useRef<HTMLDivElement>(null);
  const editable = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const initial = useEffectEvent(() => ({ html, label }));
  const changed = useEffectEvent(onChange);

  // CKEditor nằm ngoài React: tải và tạo khi hộp mở, huỷ khi hộp đóng.
  useEffect(() => {
    const bar = toolbar.current;
    const el = editable.current?.appendChild(document.createElement("div"));
    if (!bar || !el) return;
    let gone = false;
    const start = initial();
    const ready = import("@/lib/guideEditor").then((m) => {
      if (gone) return null;
      return m.createStepEditor(el, start.html, start.label);
    });
    ready.then(
      (editor) => {
        if (!editor || gone) return;
        bar.append(editor.ui.view.toolbar.element!);
        editor.model.document.on("change:data", () =>
          changed(editor.getData({ skipListItemIds: true })),
        );
        // Bản đã qua CKEditor: màn xem trước chỉ hiện HTML do CKEditor dựng, không hiện thẳng chuỗi đọc từ máy chủ.
        changed(editor.getData({ skipListItemIds: true }));
      },
      () => !gone && setFailed(true),
    );
    return () => {
      gone = true;
      bar.replaceChildren();
      ready
        .then((editor) => editor?.destroy())
        .catch(() => {})
        .finally(() => el.remove());
    };
  }, []);

  if (failed)
    return (
      <p role="alert" className="text-[12.5px] text-danger">
        Không tải được ô soạn.
      </p>
    );
  return (
    <div className="guide-shell">
      <div ref={toolbar} className="guide-toolbar" />
      <div ref={editable} className="guide-content guide-edit" />
    </div>
  );
}
