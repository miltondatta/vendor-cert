/* Types for the marketplace demo data. Moved from the module's original data file in Milestone 3; generated seed shapes at the end. */
import type { IconName } from '@/components/icons';

export type TaxNode = { id: string; name: string; desc: string; icon?: IconName; children?: TaxNode[] };
export type Academy = { id: string; name: string; initials: string; tagline: string; about: string; industries: string[]; languages: string[]; website?: string; verified: boolean; since: string; expertise: string[] };
export type Cert = { id: string; name: string; code: string; categoryId: string; body: string; level: 'Foundation' | 'Associate' | 'Professional' | 'Expert' };
export type ProductType = 'Mock examination' | 'Practice bundle' | 'Readiness assessment' | 'Question set';
export type Product = {
  id: string; title: string; certId: string; academyId: string; type: ProductType; questions: number; duration: number; languages: string[];
  price: number; currency: 'USD'; difficulty: 'Beginner' | 'Intermediate' | 'Advanced'; availability: 'Available' | 'Coming soon'; added: string; popularity: number;
  rating?: { avg: number; count: number }; sections: { name: string; weight: number; /** Exact question count, when the product delivers an Academy mock examination (Blueprint M4). */ count?: number }[]; questionTypes: string[]; attempts: number; accessDays: number; passMark?: number; includes: string[]; couponEligible: boolean; featured?: boolean;
  /** Not shown in browse lists (invitation-based exam access); opened through its link. */ unlisted?: boolean;
  /** Set when the product gives access to one Academy mock examination published with direct candidate access. */ examId?: string;
};

/* ---------------- seed dataset shapes ---------------- */
/** `TAXONOMY` · marketplace/taxonomy.json */
export type TaxonomySeed = TaxNode[];
/** `ACADEMIES` · marketplace/vendors.json */
export type AcademiesSeed = Academy[];
/** `CERTS` · marketplace/certs.json */
export type CertsSeed = Cert[];
/** `PRODUCTS` · marketplace/products.json */
export type ProductsSeed = Product[];
/** `ALL_LANGS` · marketplace/all-langs.json */
export type AllLangsSeed = string[];
