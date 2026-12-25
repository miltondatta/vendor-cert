export const EMPLOYEE_IMPORT_QUEUE = 'corporate-bulk-import';

export enum EmployeeImportJobName {
  Process = 'process',
}

export interface EmployeeImportProcessJobData {
  jobId: string;
}

export const EMPLOYEE_IMPORT_MAX_FILE_BYTES = 5 * 1024 * 1024; // 5 MiB
export const EMPLOYEE_IMPORT_MAX_ROWS = 2000;

/**
 * Brief §7 — documented CSV column format, mirroring
 * `QUESTION_IMPORT_CSV_COLUMNS`'s own precedent. `departmentcode` resolves
 * against this Corporate account's own `CorporateDepartment.code`, if
 * given; `roleid` is an optional corporate-scope Role id.
 *
 * email,firstname,lastname,employeecode,departmentcode,title,roleid
 */
export const EMPLOYEE_IMPORT_CSV_COLUMNS = [
  'email',
  'firstname',
  'lastname',
  'employeecode',
  'departmentcode',
  'title',
  'roleid',
] as const;
