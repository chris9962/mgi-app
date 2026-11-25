import {
  Alignment,
  Bold,
  DecoupledEditor,
  Essentials,
  FontColor,
  FontSize,
  Heading,
  Highlight,
  InlineEditor,
  Italic,
  List,
  Paragraph,
  PasteFromOffice,
  RemoveFormat,
  ShiftEnter,
  Strikethrough,
  Underline,
  type EditorConfig,
} from "ckeditor5";
import vi from "ckeditor5/translations/vi.js";
import { GUIDE_MARKERS, GUIDE_TEXT_COLORS } from "./guide";
import "ckeditor5/ckeditor5.css";
import "./guideEditor.css";

// Không nạp plugin ảnh, video, liên kết, bảng: CKEditor bỏ mọi thẻ không có plugin, kể cả khi dán hay gọi API.
const FORMAT = [
  Paragraph,
  ShiftEnter,
  Heading,
  Bold,
  Italic,
  Underline,
  Strikethrough,
  FontSize,
  FontColor,
  Highlight,
  List,
  Alignment,
];

// Bản tiếng Việt của CKEditor thiếu hoặc dịch sai các chữ này.
const LABELS = {
  vi: {
    dictionary: {
      Highlight: "Highlight",
      "Remove highlight": "Bỏ highlight",
      "Text highlight toolbar": "Màu highlight",
      "Remove Format": "Xoá định dạng",
      "Numbered List": "Danh sách đánh số",
      "Bulleted List": "Danh sách gạch đầu dòng",
      "Text alignment": "Canh lề",
      "Font Size": "Cỡ chữ",
      Huge: "Rất lớn",
      Underline: "Gạch chân",
      Redo: "Làm lại",
      "Remove color": "Bỏ màu",
      "Editor toolbar": "Thanh công cụ",
    },
    getPluralForm: () => 0,
  },
};

const BASE: EditorConfig = {
  licenseKey: "GPL",
  language: { ui: "vi", content: "vi" },
  translations: [vi, LABELS],
  heading: {
    options: [
      { model: "paragraph", title: "Đoạn văn", class: "ck-heading_paragraph" },
      { model: "heading3", view: "h3", title: "Tiêu đề lớn", class: "ck-heading_heading3" },
      { model: "heading4", view: "h4", title: "Tiêu đề nhỏ", class: "ck-heading_heading4" },
    ],
  },
  fontSize: { options: ["small", "default", "big", "huge"] },
  fontColor: { colors: GUIDE_TEXT_COLORS, columns: 4, documentColors: 0, colorPicker: false },
  highlight: {
    options: GUIDE_MARKERS.map(({ key, title }) => ({
      model: `${key}Marker`,
      class: `marker-${key}`,
      title,
      color: `var(--ck-content-highlight-marker-${key})`,
      type: "marker",
    })),
  },
  alignment: { options: ["left", "center", "right"] },
};

export const createGuideEditor = (element: HTMLElement, html: string) =>
  DecoupledEditor.create({
    ...BASE,
    root: { element, initialData: html, label: "Các bước" },
    ui: {
      // Hộp mở bằng showModal nằm trên mọi phần tử của body: chú thích nút và bảng nổi phải gắn trong chính hộp.
      overlayContainer: element.closest("dialog") ?? document.body,
      // Mặc định logo nằm trên viền dưới, viền đó nằm ngoài vùng cuộn của ô soạn nên logo bị che.
      poweredBy: {
        position: "inside",
        side: "right",
        label: "Powered by",
        verticalOffset: 5,
        horizontalOffset: 5,
      },
    },
    plugins: [Essentials, ...FORMAT, RemoveFormat, PasteFromOffice],
    toolbar: {
      items: [
        "undo",
        "redo",
        "|",
        "heading",
        "fontSize",
        "|",
        "bold",
        "italic",
        "underline",
        "strikethrough",
        "|",
        "fontColor",
        "highlight",
        "|",
        "alignment",
        "bulletedList",
        "numberedList",
        "|",
        "removeFormat",
      ],
      shouldNotGroupWhenFull: true,
    },
  });

// Không nạp Essentials: gói này thêm "Press Alt+0 for help" vào tên vùng hướng dẫn mà học sinh không có gì để bấm.
export async function createGuideView(element: HTMLElement, html: string) {
  const editor = await InlineEditor.create({
    ...BASE,
    root: { element, initialData: html, label: "Hướng dẫn" },
    plugins: FORMAT,
    toolbar: [],
  });
  editor.enableReadOnlyMode("student");
  // CKEditor ghi role textbox: trình đọc màn hình coi là ô nhập và không đọc danh sách bên trong.
  editor.editing.view.change((writer) =>
    writer.setAttribute("role", "group", editor.editing.view.document.getRoot()!),
  );
  return editor;
}
