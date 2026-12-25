// Học sinh sang app ngân hàng rồi quay lại trang: đổi data-again để vòng sáng của các nút cần bấm bên trong chạy lại (anim-need ở globals.css). Dùng làm ref.
export function watchPageReturn(el: HTMLElement | null) {
  if (!el) return;
  let frame = 0;
  // Quay lại bằng nút Back thì trình duyệt có thể báo cả pageshow lẫn visibilitychange: gộp về một lần đổi.
  const replay = () => {
    if (document.visibilityState !== "visible") return;
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => el.toggleAttribute("data-again"));
  };
  document.addEventListener("visibilitychange", replay);
  window.addEventListener("pageshow", replay);
  return () => {
    cancelAnimationFrame(frame);
    document.removeEventListener("visibilitychange", replay);
    window.removeEventListener("pageshow", replay);
  };
}
