import { escapeAttr, escapeHtml } from "./escape.ts";

export function renderRedirectHtml(targetHref: string): string {
  const attr = escapeAttr(targetHref);
  const jsonHref = JSON.stringify(targetHref);

  return `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=${attr}"><link rel="canonical" href="${attr}"><title>Redirecting…</title><script>location.replace(${jsonHref})</script></head><body><a href="${attr}">Redirecting to ${escapeHtml(targetHref)}…</a></body></html>`;
}
