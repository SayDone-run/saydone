import { validateBic, validateIban } from "../main/business/validators";

/** What a person may save about themselves and their companies. Every field is optional. */
export interface ProfileField {
  key: string;
  label: string;
  placeholder?: string;
  type?: "email" | "tel" | "date" | "url";
  /** Ready choices; any other text is fine too. */
  options?: string[];
  wide?: boolean;
}

export interface ProfileGroup {
  title: string;
  fields: ProfileField[];
}

export const JOB_TITLES = [
  "Owner", "Founder", "CEO", "Director", "Manager", "Administrator", "Accountant", "Sales manager", "Assistant", "Employee",
];

export const PERSON_GROUPS: ProfileGroup[] = [
  {
    title: "Name and contacts",
    fields: [
      { key: "first_name", label: "First name" },
      { key: "last_name", label: "Last name" },
      { key: "email", label: "Email", type: "email", placeholder: "name@example.com" },
      { key: "phone", label: "Phone", type: "tel", placeholder: "+1 555 010 0199" },
      { key: "birth_date", label: "Date of birth", type: "date" },
    ],
  },
  {
    title: "Address",
    fields: [
      { key: "street", label: "Street and house", wide: true },
      { key: "postcode", label: "Postcode" },
      { key: "city", label: "City" },
      { key: "region", label: "State or region" },
      { key: "country", label: "Country" },
    ],
  },
];

export const COMPANY_GROUPS: ProfileGroup[] = [
  {
    title: "Company",
    fields: [
      { key: "name", label: "Company name", wide: true },
      { key: "legal_form", label: "Legal form", options: ["LLC", "Ltd", "Inc.", "GmbH", "UG", "OÜ", "SRL", "SAS", "ООО", "ИП", "Sole trader"] },
      { key: "registration_no", label: "Registration number" },
      { key: "tax_id", label: "Tax number" },
      { key: "vat_id", label: "VAT ID" },
    ],
  },
  {
    title: "My role here",
    fields: [
      { key: "my_position", label: "My position", options: JOB_TITLES, placeholder: "Manager, CEO, Owner..." },
      { key: "my_email", label: "My work email", type: "email" },
      { key: "my_phone", label: "My work phone", type: "tel" },
      { key: "signer_name", label: "Who signs documents", placeholder: "Leave empty if you do" },
      { key: "signer_position", label: "Signer's position", options: JOB_TITLES },
    ],
  },
  {
    title: "Company contacts",
    fields: [
      { key: "email", label: "Company email", type: "email" },
      { key: "phone", label: "Company phone", type: "tel" },
      { key: "website", label: "Website", type: "url" },
      { key: "street", label: "Street and house", wide: true },
      { key: "postcode", label: "Postcode" },
      { key: "city", label: "City" },
      { key: "region", label: "State or region" },
      { key: "country", label: "Country" },
    ],
  },
];

/** Never asked for. Saved only after the person ticks that they enter it themselves. */
export const BANK_GROUP: ProfileGroup = {
  title: "Bank details",
  fields: [
    { key: "bank", label: "Bank" },
    { key: "iban", label: "Account number (IBAN)", wide: true },
    { key: "bic", label: "BIC / SWIFT" },
  ],
};

export type ProfileValues = Record<string, string>;

/** What looks mistyped in the bank details. It warns and never stops saving. */
export function bankProblems(v: ProfileValues): Record<string, string> {
  const out: Record<string, string> = {};
  if (v.iban && /^[a-z]{2}\s*\d/i.test(v.iban) && !validateIban(v.iban).valid) out.iban = "This account number does not look right. Check the digits.";
  if (v.bic && !validateBic(v.bic).valid) out.bic = "This BIC does not look right.";
  return out;
}

export interface CompanyProfile {
  id: string;
  values: ProfileValues;
  hasLogo?: boolean;
  /** The person ticked that they enter bank details by hand, by their own choice. */
  bankConsent?: boolean;
  /** What looks mistyped, by field. Filled in by the app; it never stops saving. */
  problems?: Record<string, string>;
}

export type ProfileMode = "personal" | "business";

export interface ProfileSnapshot {
  enabled: boolean;
  /** In "personal" the companies stay saved but are not used. */
  mode: ProfileMode;
  me: ProfileValues;
  /** The first company is the one meant by "my company". */
  companies: CompanyProfile[];
  /** Sites where the person allowed filling in this data. */
  sites: string[];
  /** False when this computer has no protected key store; the file is then only readable by its owner. */
  encrypted: boolean;
}

export type ProfilePatch = Partial<Pick<ProfileSnapshot, "enabled" | "mode" | "me" | "sites">> & {
  companies?: Array<Pick<CompanyProfile, "id" | "values" | "bankConsent">>;
};
