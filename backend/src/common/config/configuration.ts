export interface AppConfig {
  nodeEnv: string;
  port: number;
  apiPrefix: string;
  corsOrigin: string;
  logLevel: string;
}

export interface DatabaseConfig {
  url: string;
  /** Milestone 03: RLS-bound runtime connection (Postgres role `app_user`). */
  appUrl?: string;
  /** Milestone 03: BYPASSRLS runtime connection (Postgres role `app_admin`). */
  appAdminUrl?: string;
}

export interface RedisConfig {
  host: string;
  port: number;
  password?: string;
  queuePrefix: string;
}

export interface KeycloakConfig {
  url?: string;
  realm?: string;
  clientId?: string;
  clientSecret?: string;
  /** The public, PKCE-only browser client — see AuthController.logout. */
  webClientId?: string;
  provisioningClientId?: string;
  provisioningClientSecret?: string;
}

export interface StorageConfig {
  endpoint?: string;
  accessKey?: string;
  secretKey?: string;
  bucket?: string;
  region?: string;
  forcePathStyle?: boolean;
}

export interface SmtpConfig {
  host?: string;
  port?: number;
  user?: string;
  password?: string;
  from?: string;
}

export interface AuthConfig {
  /** OIDC issuer — `${KEYCLOAK_URL}/realms/${KEYCLOAK_REALM}`. Tokens with any other `iss` are rejected. */
  issuer?: string;
  /** JWKS endpoint derived from the issuer, used to verify token signatures. */
  jwksUri?: string;
  /** Required `aud` claim: KEYCLOAK_CLIENT_ID. */
  audience?: string;
  /** `database` decides from `user_roles`; `shadow` does the same and also logs where Keycloak claims would differ; `keycloak` also requires the token to carry the role. */
  authorizationSource: string;
}

/**
 * Milestone 14 §4.2 — environment-driven, per-task-configurable, centralized
 * provider/model selection (never hardcoded in business logic). `provider`
 * names the one registered `AiProvider` implementation to use for every AI
 * task (only `'simulated'` is ever registered — see
 * `SimulatedAiProvider`/Decision 5); `models` maps an `AiTaskType` to the
 * model identifier that provider should report/record for that task. Both
 * are absent from `.env` as shipped — the defaults below apply, which is
 * exactly the brief §3 "if no provider is configured" case: the
 * abstraction is fully operational, but no live LLM call is ever made.
 */
export interface AiConfig {
  provider: string;
  models: Record<string, string>;
}

/**
 * Phase 5A §6/§7 — how far ahead an "upcoming review" reminder and the
 * monitoring dashboard's "approaching" bucket look, and how recent a
 * review must be to still count as "recently reviewed". Configurable
 * through `.env`, per the brief's "reminder schedule must be configurable"
 * requirement, never hardcoded in the scheduler or the dashboard query.
 */
export interface TemplateReviewConfig {
  upcomingDays: number;
  recentDays: number;
}

/** Phase 5B §5/§7 — how often the worker's own sweep tick runs. Each authorized source is still gated separately by its own `monitoringFrequencyHours`; this is only how often the sweep looks for one that is due. */
export interface SourceMonitoringConfig {
  sweepIntervalHours: number;
}

export interface Configuration {
  app: AppConfig;
  database: DatabaseConfig;
  redis: RedisConfig;
  keycloak: KeycloakConfig;
  auth: AuthConfig;
  storage: StorageConfig;
  smtp: SmtpConfig;
  ai: AiConfig;
  templateReview: TemplateReviewConfig;
  sourceMonitoring: SourceMonitoringConfig;
}

export default (): Configuration => ({
  app: {
    nodeEnv: process.env.NODE_ENV ?? 'development',
    port: parseInt(process.env.PORT ?? '3001', 10),
    apiPrefix: process.env.API_PREFIX ?? 'api/v1',
    corsOrigin: process.env.CORS_ORIGIN ?? 'http://localhost:5173',
    logLevel: process.env.LOG_LEVEL ?? 'info',
  },
  database: {
    url: process.env.DATABASE_URL ?? '',
    appUrl: process.env.APP_DATABASE_URL,
    appAdminUrl: process.env.APP_ADMIN_DATABASE_URL,
  },
  redis: {
    host: process.env.REDIS_HOST ?? 'localhost',
    port: parseInt(process.env.REDIS_PORT ?? '6379', 10),
    password: process.env.REDIS_PASSWORD || undefined,
    // BullMQ's own default. Test runs use another one, so that a running
    // worker does not take their jobs.
    queuePrefix: process.env.QUEUE_PREFIX || 'bull',
  },
  keycloak: {
    url: process.env.KEYCLOAK_URL,
    realm: process.env.KEYCLOAK_REALM,
    clientId: process.env.KEYCLOAK_CLIENT_ID,
    clientSecret: process.env.KEYCLOAK_CLIENT_SECRET,
    // The public, PKCE-only browser client — see AuthController.logout
    // for why this must differ from clientId above.
    webClientId: process.env.KEYCLOAK_WEB_CLIENT_ID,
    provisioningClientId: process.env.KEYCLOAK_PROVISIONING_CLIENT_ID,
    provisioningClientSecret: process.env.KEYCLOAK_PROVISIONING_CLIENT_SECRET,
  },
  auth: {
    issuer:
      process.env.KEYCLOAK_URL && process.env.KEYCLOAK_REALM
        ? `${process.env.KEYCLOAK_URL.replace(/\/+$/, '')}/realms/${process.env.KEYCLOAK_REALM}`
        : undefined,
    jwksUri:
      process.env.KEYCLOAK_URL && process.env.KEYCLOAK_REALM
        ? `${process.env.KEYCLOAK_URL.replace(/\/+$/, '')}/realms/${process.env.KEYCLOAK_REALM}/protocol/openid-connect/certs`
        : undefined,
    audience: process.env.KEYCLOAK_CLIENT_ID,
    authorizationSource: process.env.AUTHORIZATION_SOURCE ?? 'database',
  },
  storage: {
    endpoint: process.env.S3_ENDPOINT,
    accessKey: process.env.S3_ACCESS_KEY,
    secretKey: process.env.S3_SECRET_KEY,
    bucket: process.env.S3_BUCKET,
    region: process.env.S3_REGION,
    forcePathStyle: process.env.S3_FORCE_PATH_STYLE === 'true',
  },
  smtp: {
    host: process.env.SMTP_HOST,
    port: process.env.SMTP_PORT ? parseInt(process.env.SMTP_PORT, 10) : undefined,
    user: process.env.SMTP_USER,
    password: process.env.SMTP_PASSWORD,
    from: process.env.SMTP_FROM,
  },
  ai: {
    provider: process.env.AI_PROVIDER ?? 'simulated',
    models: {
      blueprint_discovery:
        process.env.AI_MODEL_BLUEPRINT_DISCOVERY ?? process.env.AI_MODEL_DEFAULT ?? 'simulated-v1',
      blueprint_analysis:
        process.env.AI_MODEL_BLUEPRINT_ANALYSIS ?? process.env.AI_MODEL_DEFAULT ?? 'simulated-v1',
      question_generation:
        process.env.AI_MODEL_QUESTION_GENERATION ?? process.env.AI_MODEL_DEFAULT ?? 'simulated-v1',
      quality_review:
        process.env.AI_MODEL_QUALITY_REVIEW ?? process.env.AI_MODEL_DEFAULT ?? 'simulated-v1',
      evaluation_assist:
        process.env.AI_MODEL_EVALUATION_ASSIST ?? process.env.AI_MODEL_DEFAULT ?? 'simulated-v1',
    },
  },
  templateReview: {
    upcomingDays: parseInt(process.env.TEMPLATE_REVIEW_UPCOMING_DAYS ?? '30', 10),
    recentDays: parseInt(process.env.TEMPLATE_REVIEW_RECENT_DAYS ?? '30', 10),
  },
  sourceMonitoring: {
    sweepIntervalHours: parseInt(process.env.SOURCE_MONITORING_SWEEP_INTERVAL_HOURS ?? '6', 10),
  },
});
