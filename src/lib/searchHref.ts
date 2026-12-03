export function searchHref(action: string, hidden: Record<string, string>, value: string) {
  const q = value.trim();
  const query = new URLSearchParams({ ...hidden, ...(q ? { q } : {}) }).toString();
  return query ? `${action}?${query}` : action;
}
