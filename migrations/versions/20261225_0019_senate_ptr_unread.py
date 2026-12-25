"""Senate PTRs listed but not read yet, and when each senator was last searched (ADR 0026).

``raw.senate_ptr_report.status`` gains ``unread``: the eFD search lists the report, but its page
has not been opened (eFD refused partway through a night, or the fetch failed). It is retried
every night.

``raw.senate_ptr_search`` holds one row per tracked senator with the last time a complete eFD
search covered them. Without it, a senator added since the last answered search looks the same
as one with no reports. Senators who already have a stored report were searched when it was
fetched, so they are filled in here; the rest wait for the next search.

Revision ID: 0019
Revises: 0018
Create Date: 2026-12-25
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0019"
down_revision: str | None = "0018"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

CHECK = "ck_senate_ptr_report_status"


def upgrade() -> None:
    op.drop_constraint(CHECK, "senate_ptr_report", schema="raw", type_="check")
    op.create_check_constraint(
        CHECK,
        "senate_ptr_report",
        "status IN ('parsed', 'paper', 'failed', 'unread')",
        schema="raw",
    )
    op.create_table(
        "senate_ptr_search",
        sa.Column("bioguide_id", sa.Text, primary_key=True),
        sa.Column("source_url", sa.Text, nullable=False),
        sa.Column(
            "fetched_at",
            sa.DateTime(timezone=True),
            nullable=False,
            comment="The last complete eFD search that covered this senator",
        ),
        schema="raw",
        comment="When each tracked senator was last covered by a complete eFD search for PTRs",
    )
    op.execute(
        "INSERT INTO raw.senate_ptr_search (bioguide_id, source_url, fetched_at) "
        "SELECT bioguide_id, 'https://efdsearch.senate.gov/search/', max(fetched_at) "
        "FROM raw.senate_ptr_report GROUP BY bioguide_id"
    )


def downgrade() -> None:
    # CASCADE: dbt models depend on this table.
    op.execute("DROP TABLE IF EXISTS raw.senate_ptr_search CASCADE")
    op.execute("DELETE FROM raw.senate_ptr_report WHERE status = 'unread'")
    op.drop_constraint(CHECK, "senate_ptr_report", schema="raw", type_="check")
    op.create_check_constraint(
        CHECK, "senate_ptr_report", "status IN ('parsed', 'paper', 'failed')", schema="raw"
    )
