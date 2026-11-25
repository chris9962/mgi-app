import type { Locator } from "@playwright/test";

type Editable = HTMLElement & { ckeditorInstance: { setData: (html: string) => void } };

export const guideEditor = (dialog: Locator) => dialog.getByRole("textbox", { name: /^Các bước/ });

export async function typeSteps(dialog: Locator, steps: string[]) {
  const editor = guideEditor(dialog);
  await editor.click();
  await dialog.getByRole("button", { name: "Danh sách đánh số", exact: true }).click();
  for (const [i, step] of steps.entries()) {
    if (i) await editor.press("Enter");
    await editor.pressSequentially(step);
  }
}

// Nội dung dài hay có định dạng: gõ từng phím quá lâu nên đưa thẳng vào CKEditor.
export const setGuide = (dialog: Locator, html: string) =>
  guideEditor(dialog).evaluate((el, data) => (el as Editable).ckeditorInstance.setData(data), html);

// Dán hay kéo file ảnh, video và HTML có ảnh, video vào ô soạn.
export const dropMedia = (dialog: Locator, type: "paste" | "drop") =>
  guideEditor(dialog).evaluate((el, kind) => {
    const html = new DataTransfer();
    html.setData(
      "text/html",
      '<p>Chữ dán <img src="/a.png"><video src="/a.mp4"></video><iframe src="/b"></iframe></p>',
    );
    const files = new DataTransfer();
    files.items.add(new File(["ảnh"], "a.png", { type: "image/png" }));
    files.items.add(new File(["video"], "a.mp4", { type: "video/mp4" }));
    const box = el.getBoundingClientRect();
    const at = { clientX: box.x + 40, clientY: box.y + 30, bubbles: true, cancelable: true };
    for (const data of [files, html])
      el.dispatchEvent(
        kind === "paste"
          ? new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true })
          : new DragEvent("drop", { dataTransfer: data, ...at }),
      );
  }, type);
