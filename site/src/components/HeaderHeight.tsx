'use client';

// Keeps --header-h (globals.css) at the sticky header's real height, which changes with the screen
// width and when the menu wraps. Bars that stick below the header, and jumps to an anchor, use it.
import { useEffect } from 'react';

export function HeaderHeight() {
  useEffect(() => {
    const header = document.querySelector<HTMLElement>('[data-site-header]');
    if (!header || typeof ResizeObserver === 'undefined') return;
    const set = () => document.documentElement.style.setProperty('--header-h', `${header.getBoundingClientRect().height}px`);
    set();
    const watch = new ResizeObserver(set);
    watch.observe(header);
    return () => watch.disconnect();
  }, []);
  return null;
}
