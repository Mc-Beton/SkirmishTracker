-- Point costs managed from the admin panel (/admin/costs): every change set is an erratum that either applies at
-- once (a fix) or on its effective date (a seasonal errata). Current costs = imported army lists
-- (content/eldfall-armies.json) + all APPLIED errata in the order they were applied.

CREATE TABLE army_errata (
    id            UUID PRIMARY KEY,
    title         VARCHAR(120) NOT NULL,
    note          VARCHAR(1000),
    effective_at  TIMESTAMPTZ  NOT NULL,
    status        VARCHAR(20)  NOT NULL,
    changes       TEXT         NOT NULL,
    created_by    UUID REFERENCES users (id) ON DELETE SET NULL,
    created_at    TIMESTAMPTZ  NOT NULL,
    applied_at    TIMESTAMPTZ,
    flagged_lists INTEGER,
    version       BIGINT       NOT NULL DEFAULT 0,
    CONSTRAINT ck_army_errata_status CHECK (status IN ('SCHEDULED', 'APPLIED', 'CANCELLED'))
);
CREATE INDEX ix_army_errata_status ON army_errata (status, effective_at);
