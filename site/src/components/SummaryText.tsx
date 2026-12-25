'use client';

// The CRS summary on a bill page. A client component only because a long one collapses: H.R. 1's
// runs to about 150 phone screens. The whole text is in the page either way.
import { useId, useState } from 'react';

/** Text longer than this, tags not counted, starts collapsed. */
export const LONG_SUMMARY_CHARS = 1500;

export function SummaryText({ html }: { html: string }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const collapsed = !open && html.replace(/<[^>]*>/g, '').length > LONG_SUMMARY_CHARS;
  return (
    <>
      <div id={id} className={collapsed ? 'relative max-h-[320px] overflow-hidden' : undefined}>
        <div
          className="text-base text-ink leading-relaxed flex flex-col gap-2.5 [&_p]:m-0 [&_ul]:m-0 [&_ul]:pl-5 [&_ol]:m-0 [&_ol]:pl-5 [&_li]:mb-1 [&_strong]:font-semibold"
          // Sanitised in src/lib/model.ts: an allowlist of formatting tags, every attribute
          // dropped. The source is the CRS summary text from Congress.gov.
          dangerouslySetInnerHTML={{ __html: html }}
        />
        {collapsed && (
          <div aria-hidden className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-card to-transparent" />
        )}
      </div>
      {collapsed && (
        <button
          type="button"
          aria-expanded={false}
          aria-controls={id}
          onClick={() => setOpen(true)}
          className="self-start min-h-[44px] px-5 bg-card border border-rule rounded-ctl text-[14px] font-semibold text-ink cursor-pointer hover:border-ink3"
        >
          Show full summary
        </button>
      )}
    </>
  );
}
