export const BULK_IMPORT_QUEUE = 'bulk-user-import';

export enum BulkImportJobName {
  Process = 'process',
}

export interface BulkImportProcessJobData {
  jobId: string;
}

export const BULK_IMPORT_MAX_FILE_BYTES = 5 * 1024 * 1024; // 5 MiB
export const BULK_IMPORT_MAX_ROWS = 5000;
