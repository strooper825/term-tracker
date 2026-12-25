'use client';

// Find and sort on a roster page (ADR 0035). The cards are server-rendered in district order;
// this only hides cards that do not match the search or are past "Show more", and reorders the
// rest with CSS `order`, so no legislator data is passed to the browser twice. Each card carries
// data-search (name, district, party and committees, folded) and data-name (family name first).
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { fold } from '@/lib/fold';
import { ROSTER_PAGE } from '@/lib/states';

export function RosterFilter({
  listId,
  total,
  noun,
  children,
}: {
  listId: string;
  total: number;
  noun: string;
  /** The list of cards, with id listId. */
  children: ReactNode;
}) {
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<'district' | 'name'>('district');
  const [found, setFound] = useState(total);
  const [limit, setLimit] = useState(ROSTER_PAGE);
  /** The card the address points at, until the list has opened far enough to scroll to it. */
  const linked = useRef<HTMLElement | null>(null);

  // A link to one legislator (the map's cards) opens the list far enough to show them.
  useEffect(() => {
    const id = decodeURIComponent(window.location.hash.slice(1));
    const card = id ? document.getElementById(id) : null;
    const at = card ? [...document.querySelectorAll(`#${listId} > [data-search]`)].indexOf(card) : -1;
    if (!card || at < ROSTER_PAGE) return;
    linked.current = card;
    setLimit(Math.ceil((at + 1) / ROSTER_PAGE) * ROSTER_PAGE);
  }, [listId]);

  useEffect(() => {
    const list = document.getElementById(listId);
    if (!list) return;
    const cards = [...list.querySelectorAll<HTMLElement>('[data-search]')];
    const words = fold(query).split(/\s+/).filter(Boolean);
    const byName = sort === 'name' ? [...cards].sort((a, b) => (a.dataset.name ?? '').localeCompare(b.dataset.name ?? '')) : cards;
    let count = 0;
    byName.forEach((card, i) => {
      const match = words.every((w) => (card.dataset.search ?? '').includes(w));
      if (match) count += 1;
      card.style.display = match && count <= limit ? '' : 'none';
      card.style.order = String(i);
    });
    setFound(count);
    if (linked.current && linked.current.style.display !== 'none') {
      linked.current.scrollIntoView({ block: 'start' });
      linked.current = null;
    }
  }, [listId, query, sort, limit]);

  return (
    <>
      <div className="flex items-end gap-3 flex-wrap">
        <label className="flex flex-col gap-1 text-label uppercase text-ink2">
          Find
          <input
            type="search"
            value={query}
            onChange={(e) => {
              setLimit(ROSTER_PAGE);
              setQuery(e.target.value);
            }}
            placeholder="Name, district, party or committee"
            className="w-[300px] max-w-full text-base normal-case text-ink border border-rule rounded-ctl px-2.5 py-1.5 bg-card"
          />
        </label>
        <label className="flex flex-col gap-1 text-label uppercase text-ink2">
          Sort by
          <select
            value={sort}
            onChange={(e) => {
              setLimit(ROSTER_PAGE);
              setSort(e.target.value as 'district' | 'name');
            }}
            className="text-base normal-case text-ink border border-rule rounded-ctl px-2.5 py-1.5 bg-card"
          >
            <option value="district">District</option>
            <option value="name">Last name</option>
          </select>
        </label>
        <p className="m-0 pb-1.5 text-meta text-ink2 tnum" aria-live="polite">
          {found === total ? `${total} ${noun}` : `${found} of ${total} ${noun}`}
        </p>
      </div>
      {children}
      {found > limit && (
        <button
          type="button"
          onClick={() => setLimit(limit + ROSTER_PAGE)}
          className="self-start min-h-[44px] px-5 bg-card border border-rule rounded-ctl text-[14px] font-semibold text-ink cursor-pointer hover:border-ink3"
        >
          Show {Math.min(ROSTER_PAGE, found - limit)} more
        </button>
      )}
    </>
  );
}
