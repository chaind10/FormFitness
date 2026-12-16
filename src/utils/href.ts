import type { Href } from 'expo-router';

/**
 * Only app-internal paths are followed, so data (an insight, a notification) can never open an
 * external link or a different app. Accepts "/nutrition", "/exercises/abc?tab=history"; rejects
 * "https://…", "//host", "javascript:…" and anything with characters outside a plain path.
 */
export function safeInternalHref(href: unknown): Href | null {
  if (typeof href !== 'string' || href.length === 0 || href.length > 200) return null;
  return /^\/[a-z0-9\-/?=&_.[\]]*$/i.test(href) && !href.startsWith('//') && !href.includes('..') ? (href as Href) : null;
}
