-- Feedback from signed-in testers (the "Report a problem" button, /feedback, /admin/feedback) and unhandled
-- browser errors recorded automatically, grouped by fingerprint.

CREATE SEQUENCE feedback_number_seq START 1;

CREATE TABLE feedback_reports (
    id             UUID PRIMARY KEY,
    number         INTEGER       NOT NULL,
    user_id        UUID REFERENCES users (id) ON DELETE SET NULL,
    type           VARCHAR(20)   NOT NULL,
    module         VARCHAR(20)   NOT NULL,
    severity       VARCHAR(20),
    status         VARCHAR(20)   NOT NULL,
    message        VARCHAR(5000) NOT NULL,
    expected       VARCHAR(2000),
    -- JSON: page path, game system, app version, browser, viewport, locale, last console errors
    context        TEXT          NOT NULL,
    admin_note     VARCHAR(4000),
    reply          VARCHAR(2000),
    duplicate_of   INTEGER,
    fixed_in       VARCHAR(40),
    has_screenshot BOOLEAN       NOT NULL DEFAULT FALSE,
    created_at     TIMESTAMPTZ   NOT NULL,
    updated_at     TIMESTAMPTZ   NOT NULL,
    version        BIGINT        NOT NULL DEFAULT 0,
    CONSTRAINT ux_feedback_number UNIQUE (number)
);
CREATE INDEX ix_feedback_user ON feedback_reports (user_id, created_at);
CREATE INDEX ix_feedback_created ON feedback_reports (created_at);

-- Kept apart so that lists of reports never load the pictures.
CREATE TABLE feedback_screenshots (
    report_id    UUID PRIMARY KEY REFERENCES feedback_reports (id) ON DELETE CASCADE,
    content_type VARCHAR(20) NOT NULL,
    bytes        BYTEA       NOT NULL
);

CREATE TABLE client_errors (
    id           UUID PRIMARY KEY,
    fingerprint  VARCHAR(64)  NOT NULL,
    message      VARCHAR(500) NOT NULL,
    stack        VARCHAR(4000),
    path         VARCHAR(300),
    app_version  VARCHAR(20),
    user_agent   VARCHAR(300),
    occurrences  INTEGER      NOT NULL,
    last_user_id UUID REFERENCES users (id) ON DELETE SET NULL,
    status       VARCHAR(20)  NOT NULL,
    first_seen   TIMESTAMPTZ  NOT NULL,
    last_seen    TIMESTAMPTZ  NOT NULL,
    version      BIGINT       NOT NULL DEFAULT 0,
    CONSTRAINT ux_client_error_fingerprint UNIQUE (fingerprint)
);
CREATE INDEX ix_client_errors_last_seen ON client_errors (last_seen);
