import 'reflect-metadata';
import { resolve } from 'node:path';
import { config as loadDotenv } from 'dotenv';

// Mirrors the app's own envFilePath precedence (backend/.env, then the
// repository-root .env) so integration tests exercise the same
// configuration a developer would run the app with.
loadDotenv({ path: resolve(__dirname, '../.env') });
loadDotenv({ path: resolve(__dirname, '../../.env') });

// Automated tests never change the real Keycloak, even when .env holds the
// provisioning client. Set to empty, not deleted, so that the application's
// own .env loading does not fill them in again.
process.env.KEYCLOAK_PROVISIONING_CLIENT_ID = '';
process.env.KEYCLOAK_PROVISIONING_CLIENT_SECRET = '';
