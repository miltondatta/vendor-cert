import { PlanAudience } from '@prisma/client';

/**
 * Brief §6: "Use stable machine-readable feature keys. Do not scatter
 * feature names or limits throughout the codebase." One entry per
 * feature this milestone wires real enforcement for (candidate accounts,
 * exam attempts, academy staff accounts) plus the brief's remaining
 * example features, seeded onto the starter plans (`seed.ts`) and
 * resolvable by `EntitlementsService`, even where no concrete write path
 * consumes them yet — exactly the brief's own framing ("these are
 * examples... inspect existing product capabilities"), not a claim that
 * every example is wired to a live enforcement point today. Every key is
 * namespaced by audience so the same catalogue can be scanned for "every
 * feature academy plans may define" vs. "every feature corporate plans
 * may define" without a second table.
 */
export interface FeatureKeyDefinition {
  key: string;
  name: string;
  category: string;
  audience: PlanAudience;
  description?: string;
}

export const FEATURE_KEYS = {
  ACADEMY_STAFF_ACCOUNTS: 'academy_staff_accounts',
  CANDIDATE_ACCOUNTS: 'candidate_accounts',
  EXAM_ATTEMPTS: 'exam_attempts',
  PUBLISHED_EXAMINATIONS: 'published_examinations',
  QUESTION_BANK_CAPACITY: 'question_bank_capacity',
  ACTIVE_CERTIFICATIONS: 'active_certifications',
  ADVANCED_ANALYTICS: 'advanced_analytics',
  CUSTOM_EXAMINATION_CREATION: 'custom_examination_creation',
  EXAMINATION_SCHEDULING: 'examination_scheduling',
  BRANDING_CUSTOMIZATION: 'branding_customization',
  API_ACCESS: 'api_access',
  EXPORT_FUNCTIONALITY: 'export_functionality',
  CORPORATE_EMPLOYEES: 'corporate_employees',
  CORPORATE_DEPARTMENTS: 'corporate_departments',
  BULK_EMPLOYEE_MANAGEMENT: 'bulk_employee_management',
  CORPORATE_REPORTING: 'corporate_reporting',
  AI_BLUEPRINT_DISCOVERY: 'ai_blueprint_discovery',
  AI_QUESTION_GENERATION: 'ai_question_generation',
  AI_QUALITY_REVIEW: 'ai_quality_review',
  AI_EVALUATION_ASSIST: 'ai_evaluation_assist',
} as const;

export type FeatureKey = (typeof FEATURE_KEYS)[keyof typeof FEATURE_KEYS];

export const FEATURE_KEY_CATALOGUE: readonly FeatureKeyDefinition[] = [
  {
    key: FEATURE_KEYS.ACADEMY_STAFF_ACCOUNTS,
    name: 'Academy staff accounts',
    category: 'Team',
    audience: PlanAudience.academy,
  },
  {
    key: FEATURE_KEYS.CANDIDATE_ACCOUNTS,
    name: 'Candidate accounts',
    category: 'Candidates',
    audience: PlanAudience.academy,
  },
  {
    key: FEATURE_KEYS.EXAM_ATTEMPTS,
    name: 'Examination attempts',
    category: 'Examinations',
    audience: PlanAudience.academy,
  },
  {
    key: FEATURE_KEYS.PUBLISHED_EXAMINATIONS,
    name: 'Published examinations',
    category: 'Examinations',
    audience: PlanAudience.academy,
  },
  {
    key: FEATURE_KEYS.QUESTION_BANK_CAPACITY,
    name: 'Question bank capacity',
    category: 'Content',
    audience: PlanAudience.academy,
  },
  {
    key: FEATURE_KEYS.ACTIVE_CERTIFICATIONS,
    name: 'Active certifications',
    category: 'Content',
    audience: PlanAudience.academy,
  },
  {
    key: FEATURE_KEYS.ADVANCED_ANALYTICS,
    name: 'Advanced analytics',
    category: 'Analytics',
    audience: PlanAudience.both,
  },
  {
    key: FEATURE_KEYS.CUSTOM_EXAMINATION_CREATION,
    name: 'Custom examination creation',
    category: 'Examinations',
    audience: PlanAudience.academy,
  },
  {
    key: FEATURE_KEYS.EXAMINATION_SCHEDULING,
    name: 'Examination scheduling',
    category: 'Examinations',
    audience: PlanAudience.academy,
  },
  {
    key: FEATURE_KEYS.BRANDING_CUSTOMIZATION,
    name: 'Branding and customization',
    category: 'Workspace',
    audience: PlanAudience.both,
  },
  {
    key: FEATURE_KEYS.API_ACCESS,
    name: 'API access',
    category: 'Platform',
    audience: PlanAudience.both,
  },
  {
    key: FEATURE_KEYS.EXPORT_FUNCTIONALITY,
    name: 'Export functionality',
    category: 'Platform',
    audience: PlanAudience.both,
  },
  {
    key: FEATURE_KEYS.CORPORATE_EMPLOYEES,
    name: 'Corporate employees',
    category: 'Workforce',
    audience: PlanAudience.corporate,
  },
  {
    key: FEATURE_KEYS.CORPORATE_DEPARTMENTS,
    name: 'Corporate departments',
    category: 'Workforce',
    audience: PlanAudience.corporate,
  },
  {
    key: FEATURE_KEYS.BULK_EMPLOYEE_MANAGEMENT,
    name: 'Bulk employee management',
    category: 'Workforce',
    audience: PlanAudience.corporate,
  },
  {
    key: FEATURE_KEYS.CORPORATE_REPORTING,
    name: 'Corporate reporting',
    category: 'Analytics',
    audience: PlanAudience.corporate,
  },
  {
    key: FEATURE_KEYS.AI_BLUEPRINT_DISCOVERY,
    name: 'AI blueprint discovery',
    category: 'AI',
    audience: PlanAudience.academy,
    description:
      'Milestone 14 — run AI-assisted certification blueprint discovery from source documents. Academy-only: Corporate accounts do not own certifications.',
  },
  {
    key: FEATURE_KEYS.AI_QUESTION_GENERATION,
    name: 'AI question generation',
    category: 'AI',
    audience: PlanAudience.academy,
  },
  {
    key: FEATURE_KEYS.AI_QUALITY_REVIEW,
    name: 'AI question quality review',
    category: 'AI',
    audience: PlanAudience.academy,
  },
  {
    key: FEATURE_KEYS.AI_EVALUATION_ASSIST,
    name: 'AI-assisted subjective evaluation',
    category: 'AI',
    audience: PlanAudience.academy,
  },
] as const;
