import { plainToInstance } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  Min,
  validateSync,
} from 'class-validator';

export enum NodeEnv {
  Development = 'development',
  Test = 'test',
  Staging = 'staging',
  Production = 'production',
}

/**
 * The full set of environment variables the backend foundation depends on.
 * Business-domain modules (identity, commerce, etc.) are not implemented yet,
 * so only infrastructure connectivity variables are validated in this milestone.
 */
export class EnvironmentVariables {
  @IsIn(Object.values(NodeEnv))
  @IsOptional()
  NODE_ENV: NodeEnv = NodeEnv.Development;

  @IsInt()
  @Min(1)
  @Max(65535)
  @IsOptional()
  PORT: number = 3001;

  @IsString()
  @IsOptional()
  API_PREFIX: string = 'api/v1';

  @IsString()
  @IsOptional()
  CORS_ORIGIN: string = 'http://localhost:5173';

  @IsString()
  @IsOptional()
  LOG_LEVEL: string = 'info';

  @IsString()
  @IsNotEmpty()
  DATABASE_URL!: string;

  /**
   * Milestone 03: the ordinary, RLS-bound runtime connection (Postgres role
   * `app_user`). Optional here (not `!`) only so Milestone 02's own tests —
   * which never exercise tenant-scoped tables — still pass without having
   * run the bootstrap script; TenantPrismaModule fails fast at its own
   * startup if this is actually missing when needed.
   */
  @IsString()
  @IsOptional()
  APP_DATABASE_URL?: string;

  /** Milestone 03: the BYPASSRLS runtime connection (Postgres role `app_admin`), used only by narrowly-gated privileged service methods. */
  @IsString()
  @IsOptional()
  APP_ADMIN_DATABASE_URL?: string;

  @IsString()
  @IsOptional()
  KEYCLOAK_URL?: string;

  @IsString()
  @IsOptional()
  KEYCLOAK_REALM?: string;

  @IsString()
  @IsOptional()
  KEYCLOAK_CLIENT_ID?: string;

  @IsString()
  @IsOptional()
  KEYCLOAK_CLIENT_SECRET?: string;

  /**
   * Authentication Audit (Part C/D): the public, PKCE-only client the
   * browser authenticates with. Logout must revoke the refresh token
   * through *this* client — Keycloak's own end-session endpoint rejects a
   * refresh token issued to one client when the request authenticates as
   * a different one ("Token client and authorized client don't match"),
   * so KEYCLOAK_CLIENT_ID (the confidential, server-only API client) can
   * never be reused for this call. See AuthController.logout.
   */
  @IsString()
  @IsOptional()
  KEYCLOAK_WEB_CLIENT_ID?: string;

  /**
   * `database` takes role assignments from PostgreSQL; `shadow` does the
   * same and logs where Keycloak would differ; `keycloak` requires the
   * verified token to carry the role as well. `keycloak` also needs both
   * provisioning settings below: without them roles granted in VCS would
   * never reach Keycloak, so startup fails instead.
   */
  @IsIn(['database', 'shadow', 'keycloak'])
  @IsOptional()
  AUTHORIZATION_SOURCE: string = 'database';

  /** How long an organization invitation, or a request to take over ownership, can be accepted. At most 30 days. */
  @IsInt()
  @Min(1)
  @Max(720)
  @IsOptional()
  ORGANIZATION_INVITATION_TTL_HOURS: number = 168;

  /** Separate service-account client used only by KeycloakProvisioningService. */
  @IsString()
  @IsOptional()
  KEYCLOAK_PROVISIONING_CLIENT_ID?: string;

  @IsString()
  @IsOptional()
  KEYCLOAK_PROVISIONING_CLIENT_SECRET?: string;

  @IsString()
  @IsNotEmpty()
  REDIS_HOST!: string;

  @IsInt()
  @Min(1)
  @Max(65535)
  REDIS_PORT!: number;

  @IsString()
  @IsOptional()
  REDIS_PASSWORD?: string;

  @IsString()
  @IsOptional()
  QUEUE_PREFIX?: string;

  @IsString()
  @IsOptional()
  S3_ENDPOINT?: string;

  @IsString()
  @IsOptional()
  S3_ACCESS_KEY?: string;

  @IsString()
  @IsOptional()
  S3_SECRET_KEY?: string;

  @IsString()
  @IsOptional()
  S3_BUCKET?: string;

  @IsString()
  @IsOptional()
  S3_REGION?: string;

  /** Milestone 14 §4.2 — absent in this deployment; 'simulated' applies by default. */
  @IsString()
  @IsOptional()
  AI_PROVIDER?: string;

  @IsString()
  @IsOptional()
  AI_MODEL_DEFAULT?: string;

  @IsString()
  @IsOptional()
  AI_MODEL_BLUEPRINT_DISCOVERY?: string;

  @IsString()
  @IsOptional()
  AI_MODEL_BLUEPRINT_ANALYSIS?: string;

  @IsString()
  @IsOptional()
  AI_MODEL_QUESTION_GENERATION?: string;

  @IsString()
  @IsOptional()
  AI_MODEL_QUALITY_REVIEW?: string;

  @IsString()
  @IsOptional()
  AI_MODEL_EVALUATION_ASSIST?: string;

  @IsString()
  @IsOptional()
  SMTP_HOST?: string;

  @IsInt()
  @IsOptional()
  SMTP_PORT?: number;

  @IsString()
  @IsOptional()
  SMTP_USER?: string;

  @IsString()
  @IsOptional()
  SMTP_PASSWORD?: string;

  @IsString()
  @IsOptional()
  SMTP_FROM?: string;
}

/**
 * Fails application bootstrap fast (and loudly) rather than letting a module
 * discover a missing/malformed variable later at first use.
 */
export function validateEnvironment(config: Record<string, unknown>): EnvironmentVariables {
  const validatedConfig = plainToInstance(EnvironmentVariables, config, {
    enableImplicitConversion: true,
  });

  const errors = validateSync(validatedConfig, {
    skipMissingProperties: false,
  });

  if (errors.length > 0) {
    const messages = errors
      .map((error) => Object.values(error.constraints ?? {}).join(', '))
      .join('; ');
    throw new Error(`Environment configuration validation failed: ${messages}`);
  }

  const needed = [
    'KEYCLOAK_URL',
    'KEYCLOAK_REALM',
    'KEYCLOAK_CLIENT_ID',
    'KEYCLOAK_PROVISIONING_CLIENT_ID',
    'KEYCLOAK_PROVISIONING_CLIENT_SECRET',
  ] as const;
  const missing = needed.filter((name) => !validatedConfig[name]);
  if (validatedConfig.AUTHORIZATION_SOURCE === 'keycloak' && missing.length > 0) {
    throw new Error(
      `Environment configuration validation failed: AUTHORIZATION_SOURCE=keycloak requires ${missing.join(', ')}`,
    );
  }

  return validatedConfig;
}
