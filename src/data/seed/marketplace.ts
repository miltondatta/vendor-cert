/* ILLUSTRATIVE SAMPLE DATA — stands in for the marketplace API (NestJS → PostgreSQL).
   The taxonomy is a recursive tree of unlimited depth owned by the Platform Admin;
   the UI walks it generically and never hardcodes industries or categories.
   Organizations, certification names and figures are fictional. */
import type { IconName } from '@/components/icons';

export type TaxNode = { id: string; name: string; desc: string; icon?: IconName; children?: TaxNode[] };

export const TAXONOMY: TaxNode[] = [
  { id: 'it', name: 'Information Technology', icon: 'cpu', desc: 'Cloud, security, networking, data and software delivery.', children: [
    { id: 'it-cloud', name: 'Cloud Computing', desc: 'Architecture, operations and cloud security.', children: [
      { id: 'it-cloud-sec', name: 'Cloud Security', desc: 'Identity, data protection and compliance in the cloud.' },
      { id: 'it-cloud-arch', name: 'Cloud Architecture', desc: 'Designing resilient, scalable cloud systems.' },
    ] },
    { id: 'it-net', name: 'Networking', desc: 'Routing, switching and network infrastructure.' },
    { id: 'it-data', name: 'Data & Analytics', desc: 'Data engineering, analytics and machine learning.' },
    { id: 'it-sec', name: 'Cybersecurity', desc: 'Defensive security, incident response and governance.' },
  ] },
  { id: 'health', name: 'Healthcare', icon: 'heart', desc: 'Nursing, pharmacy, clinical data and allied health.', children: [
    { id: 'h-nursing', name: 'Nursing', desc: 'Registered and specialist nursing preparation.', children: [
      { id: 'h-n-critical', name: 'Critical Care', desc: 'Intensive and acute care nursing.', children: [
        { id: 'h-n-c-paeds', name: 'Paediatric Critical Care', desc: 'Critical care for infants and children.' },
      ] },
      { id: 'h-n-community', name: 'Community Nursing', desc: 'Public and community health nursing.' },
    ] },
    { id: 'h-pharm', name: 'Pharmacy', desc: 'Pharmacy technician and pharmacist preparation.' },
    { id: 'h-clin', name: 'Clinical Data', desc: 'Clinical research and health data management.' },
  ] },
  { id: 'eng', name: 'Engineering', icon: 'wrench', desc: 'Civil, structural, mechanical and electrical engineering.', children: [
    { id: 'e-struct', name: 'Structural Engineering', desc: 'Structural analysis and design fundamentals.' },
    { id: 'e-elec', name: 'Electrical Engineering', desc: 'Power systems and electrical safety.' },
    { id: 'e-mech', name: 'Mechanical Engineering', desc: 'Thermodynamics, machine design and maintenance.' },
  ] },
  { id: 'fin', name: 'Finance & Accounting', icon: 'calculator', desc: 'Accounting, audit, risk and financial analysis.', children: [
    { id: 'f-acc', name: 'Accounting', desc: 'Financial reporting and management accounting.' },
    { id: 'f-risk', name: 'Risk & Compliance', desc: 'Financial risk, AML and regulatory compliance.' },
    { id: 'f-audit', name: 'Audit', desc: 'Internal and external audit practice.' },
  ] },
  { id: 'pm', name: 'Project Management', icon: 'target', desc: 'Predictive, agile and hybrid project delivery.', children: [
    { id: 'pm-pred', name: 'Predictive Delivery', desc: 'Planning, scheduling and controlling projects.' },
    { id: 'pm-agile', name: 'Agile Practice', desc: 'Scrum, Kanban and agile leadership.' },
  ] },
  { id: 'edu', name: 'Education', icon: 'grad-cap', desc: 'Teaching practice, assessment and instructional design.', children: [
    { id: 'ed-teach', name: 'Teaching Practice', desc: 'Classroom practice and pedagogy.' },
    { id: 'ed-id', name: 'Instructional Design', desc: 'Designing effective learning experiences.' },
  ] },
  { id: 'biz', name: 'Business Management', icon: 'briefcase', desc: 'Operations, HR, supply chain and leadership.', children: [
    { id: 'b-hr', name: 'Human Resources', desc: 'People management and HR operations.' },
    { id: 'b-sc', name: 'Supply Chain', desc: 'Procurement, logistics and operations.' },
  ] },
  { id: 'con', name: 'Construction', icon: 'hardhat', desc: 'Site safety, estimating and construction management.', children: [
    { id: 'c-safety', name: 'Site Safety', desc: 'Occupational health and safety on site.' },
    { id: 'c-est', name: 'Estimating & Cost', desc: 'Quantity surveying and cost estimating.' },
  ] },
  { id: 'avi', name: 'Aviation', icon: 'plane', desc: 'Flight operations, maintenance and aviation safety.', children: [
    { id: 'a-maint', name: 'Aircraft Maintenance', desc: 'Maintenance technician knowledge areas.' },
    { id: 'a-ops', name: 'Flight Operations', desc: 'Dispatch, ground and operations knowledge.' },
  ] },
  { id: 'other', name: 'Other Professional', icon: 'scale', desc: 'Legal, hospitality, real estate and more.', children: [
    { id: 'o-legal', name: 'Legal & Paralegal', desc: 'Legal research and paralegal practice.' },
    { id: 'o-hosp', name: 'Hospitality', desc: 'Hospitality and food safety management.' },
  ] },
];

/* generic tree helpers — work at any depth */
export const findPath = (id: string, nodes = TAXONOMY, trail: TaxNode[] = []): TaxNode[] | null => {
  for (const n of nodes) { const t = [...trail, n]; if (n.id === id) return t; if (n.children) { const r = findPath(id, n.children, t); if (r) return r; } }
  return null;
};
export const descendants = (n: TaxNode): string[] => [n.id, ...(n.children ?? []).flatMap(descendants)];
export const countNodes = (n: TaxNode): number => (n.children ?? []).reduce((a, c) => a + 1 + countNodes(c), 0);

export type Vendor = { id: string; name: string; initials: string; tagline: string; about: string; industries: string[]; languages: string[]; website?: string; verified: boolean; since: string; expertise: string[] };
export const VENDORS: Vendor[] = [
  { id: 'v-northwind', name: 'Northwind Certification Co.', initials: 'NC', tagline: 'Practice exams for cloud and security professionals.', about: 'Northwind builds scenario-based practice examinations written and reviewed by working practitioners. Content is mapped to publicly available exam objectives and refreshed when those objectives change.', industries: ['it', 'pm'], languages: ['English', 'French', 'Spanish'], website: 'northwind.example', verified: true, since: '2023', expertise: ['Cloud security', 'Identity & access', 'Agile delivery'] },
  { id: 'v-meridian', name: 'Meridian Health Academy', initials: 'MH', tagline: 'Clinical readiness assessments for nursing and pharmacy.', about: 'Meridian Health Academy prepares healthcare professionals with case-based question sets developed by registered clinicians and educators.', industries: ['health'], languages: ['English', 'Arabic'], website: 'meridianhealth.example', verified: true, since: '2022', expertise: ['Critical care', 'Pharmacology', 'Patient safety'] },
  { id: 'v-atlas', name: 'Atlas Engineering Group', initials: 'AE', tagline: 'Engineering and construction exam simulations.', about: 'Atlas provides discipline-specific engineering practice exams with worked calculation explanations.', industries: ['eng', 'con'], languages: ['English', 'Bengali'], verified: true, since: '2024', expertise: ['Structural analysis', 'Electrical safety', 'Site safety'] },
  { id: 'v-harbor', name: 'Harbor Finance Institute', initials: 'HF', tagline: 'Accounting, audit and risk exam preparation.', about: 'Harbor Finance Institute focuses on accounting, audit and financial-crime compliance readiness.', industries: ['fin', 'biz'], languages: ['English', 'French'], website: 'harborfinance.example', verified: false, since: '2025', expertise: ['Financial reporting', 'AML compliance', 'Internal audit'] },
  { id: 'v-skyward', name: 'Skyward Aviation Training', initials: 'SA', tagline: 'Aviation maintenance and operations practice tests.', about: 'Skyward produces knowledge-test simulations for aviation maintenance technicians and operations staff.', industries: ['avi'], languages: ['English', 'Spanish', 'Arabic'], verified: true, since: '2024', expertise: ['Airframe systems', 'Human factors', 'Regulations'] },
  { id: 'v-lumen', name: 'Lumen Learning Partners', initials: 'LL', tagline: 'Education and HR professional assessments.', about: 'Lumen supports educators and HR practitioners with readiness assessments and practice question sets.', industries: ['edu', 'biz', 'other'], languages: ['English', 'Bengali', 'Spanish'], verified: true, since: '2023', expertise: ['Instructional design', 'HR operations', 'Hospitality'] },
];

export type Cert = { id: string; name: string; code: string; categoryId: string; body: string; level: 'Foundation' | 'Associate' | 'Professional' | 'Expert' };
export const CERTS: Cert[] = [
  { id: 'c-csa', name: 'Cloud Security Associate', code: 'CSA-200', categoryId: 'it-cloud-sec', body: 'Sample Cloud Security Council', level: 'Associate' },
  { id: 'c-cap', name: 'Cloud Architecture Professional', code: 'CAP-300', categoryId: 'it-cloud-arch', body: 'Sample Cloud Security Council', level: 'Professional' },
  { id: 'c-cir', name: 'Cyber Incident Responder', code: 'CIR-210', categoryId: 'it-sec', body: 'Sample Security Board', level: 'Associate' },
  { id: 'c-rccn', name: 'Critical Care Nursing Certification', code: 'CCN', categoryId: 'h-n-critical', body: 'Sample Nursing Credentialing Body', level: 'Professional' },
  { id: 'c-pccn', name: 'Paediatric Critical Care Nursing', code: 'PCCN', categoryId: 'h-n-c-paeds', body: 'Sample Nursing Credentialing Body', level: 'Expert' },
  { id: 'c-ptc', name: 'Pharmacy Technician Certification', code: 'PTC', categoryId: 'h-pharm', body: 'Sample Pharmacy Board', level: 'Foundation' },
  { id: 'c-sef', name: 'Structural Engineering Fundamentals', code: 'SEF', categoryId: 'e-struct', body: 'Sample Engineering Council', level: 'Associate' },
  { id: 'c-ees', name: 'Electrical Engineering Safety', code: 'EES', categoryId: 'e-elec', body: 'Sample Engineering Council', level: 'Associate' },
  { id: 'c-cma', name: 'Certified Management Accountant', code: 'CMA', categoryId: 'f-acc', body: 'Sample Accounting Institute', level: 'Professional' },
  { id: 'c-aml', name: 'Anti-Money Laundering Specialist', code: 'AMLS', categoryId: 'f-risk', body: 'Sample Compliance Association', level: 'Professional' },
  { id: 'c-ppp', name: 'Project Delivery Professional', code: 'PDP', categoryId: 'pm-pred', body: 'Sample Project Institute', level: 'Professional' },
  { id: 'c-asp', name: 'Agile Scrum Practitioner', code: 'ASP', categoryId: 'pm-agile', body: 'Sample Agile Alliance', level: 'Foundation' },
  { id: 'c-idp', name: 'Instructional Design Practitioner', code: 'IDP', categoryId: 'ed-id', body: 'Sample Learning Society', level: 'Associate' },
  { id: 'c-hrp', name: 'Human Resources Professional', code: 'HRP', categoryId: 'b-hr', body: 'Sample HR Society', level: 'Professional' },
  { id: 'c-ohs', name: 'Construction Site Safety Supervisor', code: 'CSSS', categoryId: 'c-safety', body: 'Sample Safety Council', level: 'Associate' },
  { id: 'c-amt', name: 'Aircraft Maintenance Technician – General', code: 'AMT-G', categoryId: 'a-maint', body: 'Sample Aviation Authority', level: 'Foundation' },
  { id: 'c-fsm', name: 'Food Safety Manager', code: 'FSM', categoryId: 'o-hosp', body: 'Sample Food Safety Board', level: 'Foundation' },
];

export type ProductType = 'Mock examination' | 'Practice bundle' | 'Readiness assessment' | 'Question set';
export type Product = {
  id: string; title: string; certId: string; vendorId: string; type: ProductType; questions: number; duration: number; languages: string[];
  price: number; currency: 'USD'; difficulty: 'Beginner' | 'Intermediate' | 'Advanced'; availability: 'Available' | 'Coming soon'; added: string; popularity: number;
  rating?: { avg: number; count: number }; sections: { name: string; weight: number }[]; questionTypes: string[]; attempts: number; accessDays: number; passMark?: number; includes: string[]; couponEligible: boolean; featured?: boolean;
};
const P = (o: Partial<Product> & Pick<Product, 'id' | 'title' | 'certId' | 'vendorId'>): Product => ({
  type: 'Mock examination', questions: 65, duration: 90, languages: ['English'], price: 29, currency: 'USD', difficulty: 'Intermediate', availability: 'Available', added: '2026-11-02', popularity: 50,
  sections: [{ name: 'Domain 1', weight: 40 }, { name: 'Domain 2', weight: 35 }, { name: 'Domain 3', weight: 25 }], questionTypes: ['Single choice', 'Multiple choice'], attempts: 3, accessDays: 90, passMark: 70,
  includes: ['Full-length timed simulation', 'Domain-level readiness report', 'Answer explanations after submission'], couponEligible: true, ...o,
});
export const PRODUCTS: Product[] = [
  P({ id: 'p-csa-mock', title: 'Cloud Security Associate – Full Mock Examination', certId: 'c-csa', vendorId: 'v-northwind', questions: 65, duration: 90, languages: ['English', 'French', 'Spanish'], price: 34, popularity: 96, featured: true, rating: { avg: 4.6, count: 128 }, added: '2026-09-14',
    sections: [{ name: 'Identity & access management', weight: 30 }, { name: 'Data protection', weight: 25 }, { name: 'Threat detection & response', weight: 25 }, { name: 'Governance & compliance', weight: 20 }], questionTypes: ['Single choice', 'Multiple choice', 'Scenario-based', 'Drag-and-drop ordering'] }),
  P({ id: 'p-csa-bundle', title: 'Cloud Security Associate – 3 Practice Exams Bundle', certId: 'c-csa', vendorId: 'v-northwind', type: 'Practice bundle', questions: 195, duration: 270, languages: ['English'], price: 79, popularity: 88, added: '2026-10-20', includes: ['3 full-length timed simulations', 'Domain-level readiness reports', 'Answer explanations', 'Progress comparison across attempts'] }),
  P({ id: 'p-ccn-ready', title: 'Critical Care Nursing – Readiness Assessment', certId: 'c-rccn', vendorId: 'v-meridian', type: 'Readiness assessment', questions: 150, duration: 180, languages: ['English', 'Arabic'], price: 49, difficulty: 'Advanced', popularity: 91, featured: true, added: '2026-08-30',
    sections: [{ name: 'Cardiovascular', weight: 25 }, { name: 'Respiratory', weight: 20 }, { name: 'Neurology', weight: 15 }, { name: 'Multisystem', weight: 25 }, { name: 'Professional caring', weight: 15 }], questionTypes: ['Single choice', 'Case-based'] }),
  P({ id: 'p-pccn', title: 'Paediatric Critical Care Nursing – Mock Examination', certId: 'c-pccn', vendorId: 'v-meridian', questions: 125, duration: 150, languages: ['English'], price: 45, difficulty: 'Advanced', popularity: 60, availability: 'Coming soon', added: '2026-12-10' }),
  P({ id: 'p-ptc-qs', title: 'Pharmacy Technician – Practice Question Set', certId: 'c-ptc', vendorId: 'v-meridian', type: 'Question set', questions: 400, duration: 0, languages: ['English', 'Arabic'], price: 19, difficulty: 'Beginner', popularity: 74, added: '2026-11-28', passMark: undefined, includes: ['400 untimed practice questions', 'Instant explanations', 'Topic filters'] }),
  P({ id: 'p-sef-mock', title: 'Structural Engineering Fundamentals – Mock Exam', certId: 'c-sef', vendorId: 'v-atlas', questions: 110, duration: 360, languages: ['English', 'Bengali'], price: 39, popularity: 82, featured: true, added: '2026-07-11', questionTypes: ['Single choice', 'Numeric entry'] }),
  P({ id: 'p-ees', title: 'Electrical Engineering Safety – Readiness Assessment', certId: 'c-ees', vendorId: 'v-atlas', type: 'Readiness assessment', questions: 80, duration: 120, languages: ['English'], price: 29, popularity: 55, added: '2026-12-05' }),
  P({ id: 'p-cma', title: 'Management Accountant Part 1 – Mock Examination', certId: 'c-cma', vendorId: 'v-harbor', questions: 100, duration: 240, languages: ['English', 'French'], price: 42, difficulty: 'Advanced', popularity: 77, added: '2026-10-02', questionTypes: ['Single choice', 'Essay (self-assessed)'] }),
  P({ id: 'p-aml', title: 'AML Specialist – Practice Exam', certId: 'c-aml', vendorId: 'v-harbor', questions: 120, duration: 210, languages: ['English'], price: 36, popularity: 69, added: '2026-12-12' }),
  P({ id: 'p-pdp', title: 'Project Delivery Professional – Full Simulation', certId: 'c-ppp', vendorId: 'v-northwind', questions: 180, duration: 230, languages: ['English', 'Spanish', 'French'], price: 44, popularity: 93, featured: true, rating: { avg: 4.4, count: 86 }, added: '2026-06-18' }),
  P({ id: 'p-asp', title: 'Agile Scrum Practitioner – Mock Exam', certId: 'c-asp', vendorId: 'v-northwind', questions: 60, duration: 60, languages: ['English'], price: 0, difficulty: 'Beginner', popularity: 85, added: '2026-12-14', couponEligible: false, includes: ['Full-length timed simulation', 'Readiness report'] }),
  P({ id: 'p-idp', title: 'Instructional Design Practitioner – Readiness Assessment', certId: 'c-idp', vendorId: 'v-lumen', type: 'Readiness assessment', questions: 70, duration: 90, languages: ['English', 'Bengali', 'Spanish'], price: 25, popularity: 48, added: '2026-11-15' }),
  P({ id: 'p-hrp', title: 'Human Resources Professional – Mock Examination', certId: 'c-hrp', vendorId: 'v-lumen', questions: 115, duration: 165, languages: ['English', 'Spanish'], price: 32, popularity: 63, added: '2026-09-01' }),
  P({ id: 'p-ohs', title: 'Site Safety Supervisor – Practice Exam', certId: 'c-ohs', vendorId: 'v-atlas', questions: 90, duration: 120, languages: ['English', 'Bengali'], price: 27, difficulty: 'Beginner', popularity: 58, added: '2026-12-01' }),
  P({ id: 'p-amt', title: 'Aircraft Maintenance Technician (General) – Mock Exam', certId: 'c-amt', vendorId: 'v-skyward', questions: 60, duration: 120, languages: ['English', 'Spanish', 'Arabic'], price: 31, popularity: 71, featured: true, added: '2026-10-28' }),
  P({ id: 'p-fsm', title: 'Food Safety Manager – Practice Question Set', certId: 'c-fsm', vendorId: 'v-lumen', type: 'Question set', questions: 250, duration: 0, languages: ['English', 'Spanish'], price: 15, difficulty: 'Beginner', popularity: 52, added: '2026-12-16', passMark: undefined }),
];

export const vendorOf = (id: string) => VENDORS.find((v) => v.id === id)!;
export const certOf = (id: string) => CERTS.find((c) => c.id === id)!;
export const productOf = (id: string) => PRODUCTS.find((p) => p.id === id)!;
export const industryOfCert = (c: Cert) => findPath(c.categoryId)![0];
export const categoryOfCert = (c: Cert) => { const p = findPath(c.categoryId)!; return p[p.length - 1]; };
export const certCountUnder = (n: TaxNode) => { const ids = descendants(n); return CERTS.filter((c) => ids.includes(c.categoryId)).length; };
export const productCountUnder = (n: TaxNode) => { const ids = descendants(n); return PRODUCTS.filter((p) => ids.includes(certOf(p.certId).categoryId)).length; };
export const fmtPrice = (n: number, cur = 'USD') => (n === 0 ? 'Free' : new Intl.NumberFormat('en-US', { style: 'currency', currency: cur }).format(n));
export const fmtDuration = (m: number) => (m === 0 ? 'Untimed' : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`);
export const ALL_LANGS = ['English', 'Bengali', 'Arabic', 'French', 'Spanish'];
