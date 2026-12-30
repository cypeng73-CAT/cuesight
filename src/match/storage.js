import { board, checkRules } from './rules.js';
export const MATCH_KEY = 'cuesight.matches.v1';
export const blank = () => ({ current: null, history: [], templates: [], voice: false, token: null });
export function loadBook() {
  const value = JSON.parse(localStorage.getItem(MATCH_KEY));
  if (!value) return blank();
  for (const m of [value.current, ...value.history].filter(Boolean)) {
    checkRules(m.rules);
    board(m);
  }
  value.templates.forEach((t) => checkRules(t.rules));
  return value;
}
export function storeBook(book, expected) {
  const previous = JSON.parse(localStorage.getItem(MATCH_KEY));
  if ((previous?.token ?? null) !== expected) return false;
  localStorage.setItem(MATCH_KEY, JSON.stringify(book));
  return true;
}
