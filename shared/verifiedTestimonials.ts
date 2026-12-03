export const TESTIMONIAL_QUOTE_LIMIT = 5_000;
export const TESTIMONIAL_ATTRIBUTION_LIMIT = 160;
export const TESTIMONIAL_SOURCE_REFERENCE_LIMIT = 2_000;

export const CLIENT_TESTIMONIAL_PATH = "/share-your-experience";
export const CLIENT_TESTIMONIAL_CONSENT_VERSION = "1";
export const CLIENT_TESTIMONIAL_CONSENT =
  "These are my own words about my experience of Lifework. I give permission for Lifework to quote this testimonial publicly with the display name I have chosen.";

export const TESTIMONIAL_PAGE_OPTIONS = [
  { key: "webinar", label: "Webinar page" },
  { key: "lifework_home", label: "Lifework home page" },
] as const;

export const TESTIMONIAL_PAGE_KEYS = TESTIMONIAL_PAGE_OPTIONS.map((page) => page.key) as [
  (typeof TESTIMONIAL_PAGE_OPTIONS)[number]["key"],
  ...(typeof TESTIMONIAL_PAGE_OPTIONS)[number]["key"][],
];

export type TestimonialPageKey = (typeof TESTIMONIAL_PAGE_OPTIONS)[number]["key"];

export type TestimonialApprovalInput = {
  sourceReference: string;
  consentConfirmed: boolean;
};

export function canApproveTestimonial(input: TestimonialApprovalInput): boolean {
  return input.consentConfirmed && input.sourceReference.trim().length > 0;
}
