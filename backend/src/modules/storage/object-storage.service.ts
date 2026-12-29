import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import type { StorageConfig } from '../../common/config/configuration';

/**
 * Milestone 14 — the first real use of this codebase's S3 configuration.
 * `S3_*` has been present in `.env` since Milestone 02. Wraps the existing,
 * unmodified `.env` endpoint; it invents no new infrastructure.
 *
 * Phase 2 Task 2.1/2.6 — moved out of the `ai` module into its own small
 * `StorageModule`: `organization-applications` already instantiated this
 * same class as its own separate provider (proof the class never belonged
 * to `ai` conceptually), and `certification-templates` now needs it too
 * for standalone source-document uploads — three independent modules each
 * holding their own copy of the same stateless client was the real
 * problem, not a missing feature. `buildKey`'s id parameter is generic
 * (was `discoveryRequestId`; nothing about it is AI- or discovery-specific).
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

  buildKey(scopeId: string, fileName: string): string {
    const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
    return `source-documents/${scopeId}/${Date.now()}-${safeName}`;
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
