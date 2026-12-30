/* The backend's status of an examination, as people see it. `inactive` is shown as "Suspended": it is the same state,
   and only examinations use this wording — authorities, certifications and accounts keep their own. */
import type { Tone } from '@/components/ui';

export type ExamApiStatus = 'draft' | 'active' | 'inactive' | 'archived';
export const EXAM_API_STATUS: Record<ExamApiStatus, { label: string; tone: Tone }> = {
  draft: { label: 'Draft', tone: 'neutral' }, active: { label: 'Active', tone: 'success' }, inactive: { label: 'Suspended', tone: 'warning' }, archived: { label: 'Archived', tone: 'neutral' },
};
