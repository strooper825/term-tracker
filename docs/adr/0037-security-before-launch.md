# 0037. Security fixes before launch

Date: 2026-12-25
Status: Accepted. Changes how ADR 0022 loads the editor and ADR 0034 passes the database URL.

## Context

A review before launch found no leaked secret and no public route to the database, but several
places where one fault would lead to another. The editor at `/admin` keeps its GitHub token in the
browser, on the same address as the public site, and loaded its code from unpkg.

## Decision

- **Editor.** Sveltia CMS 0.253.2 is copied from npm into `site/public/admin/sveltia-cms`.
- **Browser headers** are in `site/vercel.json`. The site's policy keeps `'unsafe-inline'` for
  scripts, because a static Next.js export starts from inline scripts; it still refuses scripts
  from, and connections to, other sites. `/admin` has its own policy, without inline scripts.
- **Bill summaries.** Every angle bracket the filter does not write itself is escaped.
- **Credentials.** `deploy.yml` sets `DATABASE_URL` only on the steps that use it, and installs the
  Vercel CLI from the lockfile in `tools/vercel`. `ingest.dbt_env` runs dbt with the connection
  settings instead of writing them to `$GITHUB_ENV`, and masks the host and user in the log.

## Consequences

- Updating the editor means copying the new release's `dist` files (without the `.map` files) and
  changing the version in `admin/index.html`. Updating the CLI means changing `tools/vercel`.
- The editor cannot load what it takes from unpkg on demand: other languages, code highlighting,
  and its notice of a new version. Its fonts still come from jsDelivr.
- An embedded video, a script or a data request from another site must be added to the policy first.
