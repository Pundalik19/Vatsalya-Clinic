export const caseCategories = [
  { value: 'consultation', label: 'Consultation' },
  { value: 'procedures', label: 'Procedures' },
  { value: 'surgeries', label: 'Surgery' },
] as const;

export type CaseCategory = (typeof caseCategories)[number]['value'];
