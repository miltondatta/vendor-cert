import 'reflect-metadata';
import { resolve } from 'node:path';
import { config as loadDotenv } from 'dotenv';

// Mirrors the app's own envFilePath precedence (backend/.env, then the
// repository-root .env) so integration tests exercise the same
// configuration a developer would run the app with.
loadDotenv({ path: resolve(__dirname, '../.env') });
loadDotenv({ path: resolve(__dirname, '../../.env') });
