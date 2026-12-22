/* Certification Blueprint Catalogue — seed data (Blueprint Milestone 1).
   Loaded from src/data/seed/certifications/*.json through the demo-data initialization (see docs/DATA_ARCHITECTURE.md).
   The JSON files are never written at runtime: admin review changes live in the browser's saved demo state only.
   Blueprints hold official exam structure, parameters, domains and rules — never exam questions. */
import { dataset } from '@/services/dataInitialization';
import type { BlueprintDiscoveryJob, Certification, CertificationBlueprint, CertificationProvider, SourceEvidence } from '@/types/certifications';
export type * from '@/types/certifications';

export const PROVIDERS: CertificationProvider[] = dataset('certifications/providers');
export const CERTIFICATIONS0: Certification[] = dataset('certifications/certifications');
export const BLUEPRINTS0: CertificationBlueprint[] = dataset('certifications/blueprints');
export const EVIDENCE0: SourceEvidence[] = dataset('certifications/blueprint-sources');
export const DISCOVERY_JOBS0: BlueprintDiscoveryJob[] = dataset('certifications/blueprint-discovery-jobs');

export const providerById = (id: string) => PROVIDERS.find((p) => p.id === id);
