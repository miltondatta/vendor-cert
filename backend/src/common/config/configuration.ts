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
}

export interface KeycloakConfig {
  url?: string;
  realm?: string;
  clientId?: string;
  clientSecret?: string;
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
  /** Expected `aud` claim / `azp` fallback — defaults to KEYCLOAK_CLIENT_ID. */
  audience?: string;
}

export interface Configuration {
  app: AppConfig;
  database: DatabaseConfig;
  redis: RedisConfig;
  keycloak: KeycloakConfig;
  auth: AuthConfig;
  storage: StorageConfig;
  smtp: SmtpConfig;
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
  },
  keycloak: {
    url: process.env.KEYCLOAK_URL,
    realm: process.env.KEYCLOAK_REALM,
    clientId: process.env.KEYCLOAK_CLIENT_ID,
    clientSecret: process.env.KEYCLOAK_CLIENT_SECRET,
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
});
