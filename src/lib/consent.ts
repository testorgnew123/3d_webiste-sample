// Consent text shown on every lead form. Bump the version whenever the wording
// changes; each lead stores the version the visitor agreed to (DPDP Act 2023).
export const CONSENT_VERSION = "2026-11-v1";

export function consentText(builderName: string): string {
  const who = builderName.trim() || "the developer";
  return `I agree that ${who} may contact me about this project by call, WhatsApp, SMS or email, even if my number is registered on the DND list. My details will be used only for this enquiry and I can ask for them to be deleted at any time.`;
}
