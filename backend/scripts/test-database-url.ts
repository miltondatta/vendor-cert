import { resolve } from 'node:path';
import { config } from 'dotenv';

export const TEST_DATABASE = 'vendor_cert_test';

/** The same server and account as the given address, but the test database. No credentials are stored for it. */
export function testDatabaseUrl(url: string | undefined, name: string): string {
  if (!url) throw new Error(`${name} is not set.`);
  const address = new URL(url);
  address.pathname = `/${TEST_DATABASE}`;
  return address.toString();
}

/** Loads the project's .env files, in the same order as the application. */
export function loadEnvironment(): void {
  config({ path: resolve(__dirname, '../.env') });
  config({ path: resolve(__dirname, '../../.env') });
}
