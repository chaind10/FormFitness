/**
 * Jest stand-in for lucide-react-native, whose ESM-only build Jest can't load. Every icon is a
 * plain element carrying its name, so components that use icons can be rendered in tests.
 */
import { createElement } from 'react';

const cache = new Map<string, unknown>();

function icon(name: string) {
  if (!cache.has(name)) {
    const Icon = (props: Record<string, unknown>) => createElement('LucideIcon', { ...props, name });
    Icon.displayName = name;
    cache.set(name, Icon);
  }
  return cache.get(name);
}

module.exports = new Proxy(
  {},
  {
    get: (_target, key) => (key === '__esModule' ? true : typeof key === 'string' ? icon(key) : undefined),
  },
);
