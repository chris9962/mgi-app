"use client";

import { Download } from "lucide-react";
import { useState } from "react";
import type { ExportScreen } from "@/lib/exportColumns";
import { Button } from "./Button";
import { ExcelColumnsDialog } from "./ExcelColumnsDialog";

// Tải file qua fetch thay vì link: máy chủ từ chối (quá số dòng, hết phiên) thì báo ngay trong hộp, không mở trang JSON.
export function ExportButton({ href, screen }: { href: string; screen: ExportScreen }) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function download(keys: string[]) {
    setPending(true);
    setError("");
    try {
      const url = `${href}${href.includes("?") ? "&" : "?"}cols=${encodeURIComponent(keys.join(","))}`;
      const res = await fetch(url);
      if (!res.ok)
        return setError(
          (await res.json().catch(() => null))?.message ??
            "Không xuất được file. Thử lại sau ít phút.",
        );
      const name =
        /filename="([^"]+)"/.exec(res.headers.get("content-disposition") ?? "")?.[1] ??
        "danh-sach.xlsx";
      const blobUrl = URL.createObjectURL(await res.blob());
      const a = document.createElement("a");
      a.href = blobUrl;
      a.download = name;
      a.click();
      URL.revokeObjectURL(blobUrl);
      setOpen(false);
    } catch {
      setError("Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.");
    } finally {
      setPending(false);
    }
  }

  function close() {
    setOpen(false);
    setError("");
  }

  return (
    <>
      {/* Dưới 900 px nút chỉ còn icon như mgst-app; chữ vẫn là tên nút cho trình đọc màn hình. */}
      <Button
        variant="secondary"
        onClick={() => setOpen(true)}
        className="mobile:h-9 mobile:w-9 mobile:px-0 pointer-coarse:min-w-11"
      >
        <Download size={16} aria-hidden />
        <span className="mobile:sr-only">Xuất Excel</span>
      </Button>
      {open && (
        <ExcelColumnsDialog
          screen={screen}
          exporting={pending}
          error={error}
          onClose={close}
          onExport={(keys) => void download(keys)}
        />
      )}
    </>
  );
}
