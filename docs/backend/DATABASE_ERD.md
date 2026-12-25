# Database ERD

Companion: `DATABASE_DESIGN.md` (field-level detail for every table below), `MILESTONE_01_ARCHITECTURE_DECISIONS.md` (the six owner decisions reflected here). Split into three diagrams for readability — Mermaid's `erDiagram` becomes unreadable past ~25 entities in one picture.

**Revision note (2026-12-25):** Corporate is now drawn as a fully required domain (no longer dashed/pending) in diagram 3. Diagram 1 adds `ACADEMY_LEGACY_IDENTITIES` and the unified `CERTIFICATIONS` entity (replacing the old `CERTIFICATIONS`/`CERTIFICATIONS_CUSTOM` split) and the AI-discovery retry entity. Diagram 3 replaces the Academy-only subscription entities with the shared, polymorphic subscription model and adds payment idempotency.

## Diagram 1 — Identity, Governance, Academy, Certification & Question Management

```mermaid
erDiagram
    USERS ||--o{ USER_ROLES : has
    ROLES ||--o{ USER_ROLES : grants
    ROLES ||--o{ ROLE_PERMISSIONS : includes
    PERMISSIONS ||--o{ ROLE_PERMISSIONS : "granted via"
    USERS ||--o{ ACADEMY_MEMBERS : "is member of"
    ACADEMIES ||--o{ ACADEMY_MEMBERS : has
    USERS ||--o{ USER_SESSIONS : has
    ACADEMIES ||--o{ ACADEMY_LEGACY_IDENTITIES : "maps legacy ids of"
    ACADEMIES ||--o{ INVITATIONS : sends
    ACADEMIES ||--|| ACADEMY_SETTINGS : has
    ACADEMIES ||--o{ ACADEMY_APPLICATIONS : submits
    ACADEMY_APPLICATIONS ||--o{ ACADEMY_APPLICATION_DOCUMENTS : attaches
    ACADEMY_APPLICATIONS ||--o{ ACADEMY_APPLICATION_EVENTS : logs

    INDUSTRIES ||--o{ CATEGORIES : contains
    CATEGORIES ||--o{ SUBCATEGORIES : contains
    CERTIFICATION_AUTHORITIES ||--o{ CERTIFICATIONS : "issues (owner_type=platform only)"
    ACADEMIES ||--o{ CERTIFICATIONS : "owns (owner_type=academy only)"
    CERTIFICATIONS ||--o| CERTIFICATION_TEMPLATES : "has template (platform rows only)"
    CERTIFICATION_TEMPLATES ||--o{ CERTIFICATION_TEMPLATE_VERSIONS : "versioned as"
    CERTIFICATION_TEMPLATE_VERSIONS ||--o{ TEMPLATE_DOMAINS : defines
    CERTIFICATION_TEMPLATE_VERSIONS ||--o{ TEMPLATE_CHANGE_HISTORY : logs
    CERTIFICATION_TEMPLATE_VERSIONS ||--o{ TEMPLATE_APPROVALS : logs
    CERTIFICATIONS ||--o{ TEMPLATE_SOURCE_EVIDENCE : cites
    CERTIFICATIONS ||--o{ DISCOVERY_JOBS : "researches (platform rows only)"
    DISCOVERY_JOBS ||--o{ DISCOVERY_JOB_ATTEMPTS : "retried as"

    ACADEMIES ||--o{ QUESTION_BANKS : owns
    QUESTION_BANKS ||--o{ QUESTIONS : contains
    QUESTIONS ||--o{ QUESTION_VERSIONS : "versioned as"
    QUESTION_VERSIONS ||--o{ QUESTION_OPTIONS : has
    QUESTIONS ||--o{ QUESTION_REVIEWS : logs
    QUESTIONS ||--o{ QUESTION_USAGE : "used in"

    USERS {
        text id PK
        text email UK
        text status
        bool mfa_enabled
    }
    ACADEMIES {
        text id PK
        text legal_name
        text slug UK
        text status
    }
    ACADEMY_LEGACY_IDENTITIES {
        text id PK
        text academy_id FK
        text legacy_id
        text source_scheme
    }
    CERTIFICATIONS {
        text id PK
        text owner_type
        text authority_id FK
        text academy_id FK
        text status
    }
    CERTIFICATION_TEMPLATE_VERSIONS {
        text id PK
        text status
        jsonb identity
        jsonb parameters
        jsonb rules
    }
    DISCOVERY_JOBS {
        text id PK
        text provider
        text status
        int attempt_count
        int max_attempts
    }
    QUESTIONS {
        text id PK
        text academy_id FK
        text bank_id FK
        text type
        text status
    }
```

## Diagram 2 — Examination Management & Attempts

```mermaid
erDiagram
    ACADEMIES ||--o{ EXAMINATIONS : authors
    CERTIFICATIONS ||--o{ EXAMINATIONS : "associated certification (platform or academy-owned)"
    CERTIFICATION_TEMPLATE_VERSIONS ||--o{ EXAMINATIONS : "based on (Standard only)"
    EXAMINATIONS ||--o{ EXAMINATION_VERSIONS : "versioned as"
    EXAMINATION_VERSIONS ||--o{ EXAMINATION_SECTIONS : defines
    EXAMINATION_VERSIONS ||--o{ EXAMINATION_QUESTIONS : attaches
    QUESTIONS ||--o{ EXAMINATION_QUESTIONS : "pinned into"
    QUESTION_VERSIONS ||--o{ EXAMINATION_QUESTIONS : "exact version pinned (becomes immutable)"
    EXAMINATION_VERSIONS ||--o{ EXAMINATION_POOLS : configures
    EXAMINATION_POOLS ||--o{ EXAMINATION_POOL_PINS : freezes
    EXAMINATION_VERSIONS ||--|| EVALUATION_RULES : scores

    EXAMINATION_VERSIONS ||--o{ ENTITLEMENTS : "grants access to"
    USERS ||--o{ ENTITLEMENTS : "held by (candidate — includes corporate employees)"
    ENTITLEMENTS ||--o{ EXAMINATION_ATTEMPTS : allows
    EXAMINATION_ATTEMPTS ||--o{ CANDIDATE_RESPONSES : records
    QUESTION_VERSIONS ||--o{ CANDIDATE_RESPONSES : "exact version answered"
    EXAMINATION_ATTEMPTS ||--|| EXAMINATION_RESULTS : produces

    EXAMINATIONS {
        text id PK
        text academy_id FK
        text certification_id FK
        text certification_template_version_id FK
        text creation_mode
        text status
    }
    EXAMINATION_VERSIONS {
        text id PK
        text examination_id FK
        text status
        jsonb config
        timestamptz published_at
    }
    ENTITLEMENTS {
        text id PK
        text candidate_id FK
        text source
        text source_ref_id
    }
    EXAMINATION_ATTEMPTS {
        text id PK
        text entitlement_id FK
        text status
        timestamptz submitted_at
    }
    EXAMINATION_RESULTS {
        text id PK
        text attempt_id FK
        numeric score
        bool pass
        jsonb domain_scores
    }
```

## Diagram 3 — Commercial, Subscriptions, Reporting & Corporate *(Corporate is now a required, first-class domain — Decision 1)*

```mermaid
erDiagram
    ACADEMIES ||--o{ PRODUCTS : lists
    CERTIFICATIONS ||--o{ PRODUCTS : references
    EXAMINATION_VERSIONS ||--o{ PRODUCTS : delivers
    PRODUCTS ||--|| PRODUCT_LISTINGS : "review state"
    ACADEMIES ||--o{ PROMOTIONS : runs

    USERS ||--o{ ORDERS : "places (buyer_type=candidate)"
    CORPORATE_ACCOUNTS ||--o{ ORDERS : "places (buyer_type=corporate)"
    ORDERS ||--o{ ORDER_LINES : contains
    PRODUCTS ||--o{ ORDER_LINES : "ordered as"
    ORDER_LINES ||--o{ PAYMENT_TRANSACTIONS : "settled as"
    ACADEMIES ||--o{ PAYMENT_TRANSACTIONS : earns
    COMMISSION_RULES ||--o{ PAYMENT_TRANSACTIONS : applies
    PAYMENT_TRANSACTIONS ||--o{ REFUNDS : "may have"
    ACADEMIES ||--o{ ACADEMY_PAYOUTS : requests
    ORDERS ||--o| INVOICES : generates
    ACADEMY_PAYOUTS ||--o| INVOICES : generates

    SUBSCRIPTION_PLANS ||--o{ SUBSCRIPTIONS : "plan for"
    ACADEMIES ||--o{ SUBSCRIPTIONS : "subscriber_type=academy"
    CORPORATE_ACCOUNTS ||--o{ SUBSCRIPTIONS : "subscriber_type=corporate"
    SUBSCRIPTIONS ||--o{ SUBSCRIPTION_HISTORY : logs
    ACADEMIES ||--o{ FEATURE_ENTITLEMENTS : "subscriber_type=academy"
    CORPORATE_ACCOUNTS ||--o{ FEATURE_ENTITLEMENTS : "subscriber_type=corporate"

    USERS ||--o{ NOTIFICATIONS : receives
    USERS ||--o{ AUDIT_LOGS : "acted in"
    ACADEMIES ||--o{ MODERATION_CASES : "subject of"
    MODERATION_CASES ||--o{ CONTENT_REPORTS : "raised by"
    USERS ||--o{ READINESS_REPORTS : "computed for"
    USERS ||--|| CANDIDATE_PERFORMANCE : summarizes
    ACADEMIES ||--|| ACADEMY_ANALYTICS : summarizes
    CORPORATE_ACCOUNTS ||--|| CORPORATE_ANALYTICS : summarizes

    CORPORATE_ACCOUNTS ||--o{ CORPORATE_DEPARTMENTS : has
    CORPORATE_ACCOUNTS ||--o{ CORPORATE_EMPLOYEES : employs
    USERS ||--o{ CORPORATE_EMPLOYEES : "is identity behind (required FK, no duplicate identity)"
    CORPORATE_DEPARTMENTS ||--o{ CORPORATE_EMPLOYEES : groups
    CORPORATE_ACCOUNTS ||--o{ CORPORATE_ENTITLEMENT_UNITS : purchases
    ORDER_LINES ||--o{ CORPORATE_ENTITLEMENT_UNITS : "fulfills as"
    CORPORATE_ENTITLEMENT_UNITS ||--o{ CORPORATE_ASSIGNMENTS : "assigned via"
    CORPORATE_EMPLOYEES ||--o{ CORPORATE_ASSIGNMENTS : receives
    CORPORATE_ASSIGNMENTS ||--o| ENTITLEMENTS : "creates exactly one candidate entitlement"
    CORPORATE_ACCOUNTS ||--o{ CORPORATE_CAMPAIGNS : runs

    PRODUCTS {
        text id PK
        text academy_id FK
        text type
        jsonb pricing
        text status
    }
    ORDERS {
        text id PK
        text buyer_type
        text buyer_id
        text status
    }
    PAYMENT_TRANSACTIONS {
        text id PK
        text academy_id FK
        text order_id FK
        text order_line_id FK
        numeric commission
        numeric academy_earning
        text status
    }
    SUBSCRIPTIONS {
        text id PK
        text plan_id FK
        text subscriber_type
        text subscriber_id
        text status
    }
    CORPORATE_EMPLOYEES {
        text id PK
        text corporate_id FK
        text user_id FK
        text status
    }
    AUDIT_LOGS {
        text id PK
        text actor_id FK
        text action
        text target_type
        text target_id
    }
```

**Deliberately not drawn as a formal Mermaid relationship:** `PROCESSED_WEBHOOK_EVENTS` (idempotency ledger, no meaningful relationship arrows — see `DATABASE_DESIGN.md` §8/§2.C) and the polymorphic-association trigger enforcement on `ORDERS.buyer_*` / `SUBSCRIPTIONS.subscriber_*` (Mermaid's `erDiagram` syntax has no "one of two tables" relationship primitive; the dual edges above, e.g. both `USERS ||--o{ ORDERS` and `CORPORATE_ACCOUNTS ||--o{ ORDERS`, are the closest faithful rendering, and the real constraint is the trigger documented in `DATABASE_DESIGN.md` §12).
