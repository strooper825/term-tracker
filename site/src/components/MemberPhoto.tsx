'use client';

// A member's official photo, with a fallback for the rare case where Congress.gov's own image
// cache 404s for a sitting member (seen for Scott Perry, P000605): the bioguide.congress.gov
// photo endpoint is tried next. The member's initials sit behind the photo, as on the state pages:
// they show while it loads, and stay when neither address has one.
//
// The page is static HTML (output: export), so the browser starts loading the img.src from the
// server-rendered markup before React hydrates and attaches onError below -- on a slow or
// already-failed image, the load can finish (and fail) before that listener exists to catch it.
// The onLoad/useEffect check below covers that race by inspecting the element directly once
// mounted, in addition to onError catching any failure that happens after.
import { useEffect, useRef, useState } from 'react';
import { memberInitials } from '@/lib/states';

export function MemberPhoto({
  photoUrl,
  bioguideId,
  name,
  className,
  eager = false,
}: {
  photoUrl: string | null;
  bioguideId: string;
  /** For the initials shown until a photo loads. */
  name: string;
  className: string;
  /** Load with the page rather than on scroll: for the one photo at the top of a member's page. */
  eager?: boolean;
}) {
  const fallbackUrl = `https://bioguide.congress.gov/photo/${bioguideId}.jpg`;
  const [src, setSrc] = useState(photoUrl ?? fallbackUrl);
  const [failed, setFailed] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);

  const advance = () => {
    setSrc((current) => (current === fallbackUrl ? current : fallbackUrl));
    if (src === fallbackUrl) setFailed(true);
  };

  useEffect(() => {
    const img = imgRef.current;
    if (img && img.complete && img.naturalWidth === 0) {
      advance();
    }
    // Only checked once, right after this src mounts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src]);

  return (
    <span
      aria-hidden
      className={`relative overflow-hidden bg-[#DEDCD6] border border-rule flex-none flex items-center justify-center text-meta font-semibold text-ink2 ${className}`}
    >
      {memberInitials(name)}
      {!failed && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          ref={imgRef}
          src={src}
          alt=""
          loading={eager ? 'eager' : 'lazy'}
          decoding="async"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover"
          onError={advance}
        />
      )}
    </span>
  );
}
