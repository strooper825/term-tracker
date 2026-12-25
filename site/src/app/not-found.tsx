import type { Metadata } from 'next';
import { PageShell } from '@/components/SiteFrame';

export const metadata: Metadata = { title: 'Page not found · Term' };

/* Every address with no page: written to 404.html, which the host serves. */
export default function NotFound() {
  return (
    <PageShell>
      <main className="px-4 md:px-7 pt-10 pb-16 flex flex-col items-start gap-3">
        <h1 className="m-0 text-title font-semibold text-ink">Page not found</h1>
        <p className="m-0 text-base text-ink2">There is no page at this address.</p>
        <a href="/" className="text-base text-navy underline decoration-rule underline-offset-2">
          Go to the homepage
        </a>
      </main>
    </PageShell>
  );
}
