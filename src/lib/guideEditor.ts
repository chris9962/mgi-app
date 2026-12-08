import {
  Bold,
  DecoupledEditor,
  Essentials,
  FontColor,
  InlineEditor,
  Italic,
  Link,
  Paragraph,
  PasteFromOffice,
  ShiftEnter,
  type EditorConfig,
} from "ckeditor5";
import vi from "ckeditor5/translations/vi.js";
import { GUIDE_TEXT_COLORS } from "./guide";
import "ckeditor5/ckeditor5.css";
import "./guideEditor.css";

// Bản tiếng Việt của CKEditor thiếu hoặc dịch sai các chữ này.
const LABELS = {
  vi: {
    dictionary: {
      "Remove color": "Bỏ màu",
      "Editor toolbar": "Thanh công cụ",
    },
    getPluralForm: () => 0,
  },
};

// Mô tả của bước: một hai câu, chỉ đậm, nghiêng, màu chữ và liên kết như phác thảo 2026-12-07.
// Không nạp plugin ảnh, video, bảng: CKEditor bỏ mọi thẻ không có plugin, kể cả khi dán hay gọi API.
const STEP_FORMAT = [Paragraph, ShiftEnter, Bold, Italic, FontColor, Link];
const STEP: EditorConfig = {
  licenseKey: "GPL",
  language: { ui: "vi", content: "vi" },
  translations: [vi, LABELS],
  fontColor: { colors: GUIDE_TEXT_COLORS, columns: 4, documentColors: 0, colorPicker: false },
  // Link mở tab mới và có noopener; CKEditor tự thay link javascript: bằng #.
  link: { addTargetToExternalLinks: true, defaultProtocol: "https://" },
};

export const createStepEditor = (element: HTMLElement, html: string, label: string) =>
  DecoupledEditor.create({
    ...STEP,
    root: { element, initialData: html, label },
    ui: {
      // Hộp của trang quản lý là Radix: ô nhập link nằm ngoài hộp thì Radix kéo tiêu điểm về, không gõ được.
      overlayContainer: element.closest<HTMLElement>("dialog, [role='dialog']") ?? document.body,
      poweredBy: {
        position: "inside",
        side: "right",
        label: "Powered by",
        verticalOffset: 5,
        horizontalOffset: 5,
      },
    },
    plugins: [Essentials, ...STEP_FORMAT, PasteFromOffice],
    toolbar: { items: ["bold", "italic", "fontColor", "link"], shouldNotGroupWhenFull: true },
  });

// Không nạp Essentials: gói này thêm "Press Alt+0 for help" vào tên vùng mô tả mà học sinh không có gì để bấm.
export async function createStepView(element: HTMLElement, html: string) {
  const editor = await InlineEditor.create({
    ...STEP,
    root: { element, initialData: html, label: "Mô tả bước" },
    plugins: STEP_FORMAT,
    toolbar: [],
  });
  editor.enableReadOnlyMode("student");
  // CKEditor ghi role textbox: trình đọc màn hình coi là ô nhập và không đọc nội dung bên trong.
  editor.editing.view.change((writer) =>
    writer.setAttribute("role", "group", editor.editing.view.document.getRoot()!),
  );
  return editor;
}
