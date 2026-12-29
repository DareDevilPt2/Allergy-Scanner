// ============================================================================
// STORE LINKS CONFIG — the only file you need to edit for store links.
// ============================================================================
//
// Each alternative product gets a plain search link on each enabled store,
// built from "{brand} {product name}". Links are added only AFTER the
// alternatives are chosen and ordered, so these settings can never change
// which products appear or their order.
//
// ADDING AN AFFILIATE CODE LATER
//   - Amazon Associates: put your tracking ID (looks like "yourname-20") in
//     affiliate.code. It is added to the link as ?tag=yourname-20.
//   - Programs that use a tracking redirect instead of a URL parameter
//     (for example programs run through Impact): set affiliate.urlTemplate to
//     the redirect link they give you, with {url} where the destination goes,
//     e.g. "https://example.sjv.io/c/123/456/789?u={url}". Check the program's
//     own instructions; this format was not verified for Instacart or DoorDash.
//   - As soon as any store has an affiliate code or template, the disclosure
//     below is shown next to the store links, plus that store's own
//     requiredDisclosure, if it has one.
//
// Do not put made-up codes here. Leave them empty until you have an account.
// ============================================================================

export const STORES = [
  {
    id: 'amazon', // also the name sent to the click counter: keep it short, lowercase
    name: 'Amazon',
    enabled: true,
    searchUrl: 'https://www.amazon.com/s?k={query}',
    affiliate: { param: 'tag', code: '', urlTemplate: '' },
    // Amazon Associates Operating Agreement, section 5 (checked Dec 2026)
    // requires this exact sentence, clearly and prominently on the site.
    requiredDisclosure: 'As an Amazon Associate I earn from qualifying purchases.',
  },
  {
    id: 'instacart',
    name: 'Instacart',
    enabled: true,
    searchUrl: 'https://www.instacart.com/store/s?k={query}',
    affiliate: { param: '', code: '', urlTemplate: '' },
    requiredDisclosure: '', // check Instacart's affiliate terms when you join
  },
  {
    id: 'doordash',
    name: 'DoorDash',
    enabled: true,
    searchUrl: 'https://www.doordash.com/search/store/{query}/',
    affiliate: { param: '', code: '', urlTemplate: '' },
    requiredDisclosure: '', // check DoorDash's affiliate terms when you join
  },
];

// Shown next to the store links once any affiliate code is set (FTC guidance:
// clear, and close to the links).
export const GENERAL_DISCLOSURE = 'We may earn a commission if you buy through these links.';

// Shown next to every set of store links, affiliate or not.
export const DIFFERENT_VERSION_NOTE =
  "The store's listing may be a different version of this product. Check the label when it arrives.";
