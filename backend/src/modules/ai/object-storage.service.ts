import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import type { StorageConfig } from '../../common/config/configuration';

/**
 * Milestone 14 — the first real use of this codebase's S3 configuration.
 * `S3_*` has been present in `.env` since Milestone 02, but no prior
 * milestone built a service against it (confirmed by inspection — see
 * MILESTONE_14_REPORT.md §1). This wraps the existing, unmodified `.env`
 * endpoint; it invents no new infrastructure (brief §3 "no duplicate
 * infrastructure provisioning"). Object keys are namespaced under
 * `ai-blueprint-sources/` so this milestone's objects never collide with
 * anything a later milestone stores in the same bucket.
 */
@Injectable()
export class ObjectStorageService {
  private readonly client: S3Client;
  private readonly bucket: string;

  constructor(private readonly config: ConfigService) {
    const storage = this.config.get<StorageConfig>('storage')!;
    this.bucket = storage.bucket ?? 'vendor-cert-files';
    this.client = new S3Client({
      endpoint: storage.endpoint,
      region: storage.region ?? 'us-east-1',
      forcePathStyle: storage.forcePathStyle ?? true,
      credentials:
        storage.accessKey && storage.secretKey
          ? { accessKeyId: storage.accessKey, secretAccessKey: storage.secretKey }
          : undefined,
    });
  }

  buildKey(discoveryRequestId: string, fileName: string): string {
    const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
    return `ai-blueprint-sources/${discoveryRequestId}/${Date.now()}-${safeName}`;
  }

  async put(key: string, body: Buffer, contentType: string): Promise<void> {
    await this.client.send(
      new PutObjectCommand({ Bucket: this.bucket, Key: key, Body: body, ContentType: contentType }),
    );
  }

  async get(key: string): Promise<Buffer> {
    const result = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: key }));
    const stream = result.Body as NodeJS.ReadableStream;
    const chunks: Buffer[] = [];
    for await (const chunk of stream) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    return Buffer.concat(chunks);
  }
}
