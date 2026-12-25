/** The Elections menu (ADR 0024): the what-if maps that exist. */

/** The cycle the header menu and /elections open on. */
export const DEFAULT_CYCLE = 2028;

export const ELECTION_LINKS = [
  { label: 'President', href: `/elections/${DEFAULT_CYCLE}/president` },
  { label: 'Senate', href: `/elections/${DEFAULT_CYCLE}/senate` },
  { label: 'Governor', href: `/elections/${DEFAULT_CYCLE}/governor` },
];
