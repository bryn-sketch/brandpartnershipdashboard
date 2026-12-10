export const CLICKUP_API = "https://api.clickup.com/api/v2";

// Clients are discovered automatically (see scripts/discover.mjs) from every
// folder in this space, by finding each folder's partnership list — no more
// hand-typed client list.
export const SPACE_ID = "60255589";

// A folder's partnership list is matched by its normalized name (emoji and
// whitespace stripped, lowercased). "partnership draft" and "partner
// onboarding" are real lists in several folders and must never match.
export const LIST_NAME_PATTERNS = [
  "partnership update", // current template name, most clients
  "partner update", // Dr. Sirisha Vadali
  "partner development", // older, unmigrated clients (Jordyn, Maisy, Dr. Neusha, Dr Vandana)
];
export const LIST_NAME_EXCLUDE = ["partnership draft", "partner onboarding"];

// Custom field IDs, shared across every client's partnership list.
export const FIELD_IDS = {
  conversationStart: "c726262e-f8c3-41b0-82dd-16ee5e757ef2",
  dealClosed: "f7e4cc2a-ae02-4336-b36c-5559eedb8201",
  paidValue: "2ff5cfa9-6c4e-4b3c-bbbe-1b18248e847c",
  giftedValue: "4c355692-440a-4d74-8c34-a9d9d7a1b124",
  partnershipType: "8cde1916-1096-40f2-b087-5b096226cad1",
  clientOnboardingDate: "1c94ae99-bb73-47d5-a3a1-21a2b2c60e0b",
};

// One status map for every client, covering the current Partnerships
// Template plus every older naming variant still in use. Statuses are
// matched case-insensitively with surrounding whitespace trimmed. Any
// status not listed here is treated as "unknown" — excluded from every
// count, and reported in the build log/data.json so it can be added.
//
// - hidden: no movement yet, never counted.
// - outreach / in_conversation / deal_pending: the active pipeline.
// - secured: a landed deal, of whatever type.
// - closed_out: done (good or bad) and not actionable — never counted.
export const STATUS_GROUPS = {
  hidden: ["pending approval", "target"],
  outreach: ["outreach begun", "initial outreach"],
  in_conversation: [
    "in communication",
    "meeting booked",
    "client meeting booked",
    "follow up",
    "meetings",
    "rescheduling",
  ],
  deal_pending: ["deal pending"],
  secured: ["deal secured", "paid", "gifted", "affiliate", "unpaid", "active partnership"],
  closed_out: ["passed/inactive", "passed", "inactive", "complete"],
};

// Partnership Type labels (field 8cde1916-...), grouped for the "Deals
// secured" type breakdown. A secured deal with labels spanning more than one
// group is counted under each and flagged as a data gap ("type not
// narrowed").
export const TYPE_GROUPS = {
  "PAID BRAND PARTNERSHIP": "Brand partnership",
  "UNPAID BRAND PARTNERSHIP": "Brand partnership",
  "PAID SPEAKING": "Speaking",
  "UNPAID SPEAKING": "Speaking",
  "EVENT INVITATION": "Event",
  "PRODUCT GIFTING": "Gifting",
  "AFFILIATE BRAND PARTNERSHIP": "Affiliate",
};

export const PLACEHOLDER_NAME_PATTERN = /^\s*\[.*\]\s*$/;

// A brand in an active (not-yet-secured) status with no update in this many
// days surfaces under "Needs attention" / a client's "Stalled" list.
export const AGING_DAYS_THRESHOLD = 21;

// A client folder whose partnership list has had no task activity at all in
// this many days is dropped from the dashboard entirely (not even in the
// "no outreach yet" line) — it's not being worked, not just early.
export const CLIENT_INACTIVITY_DAYS_THRESHOLD = 14;

// Folder IDs to leave off the dashboard entirely (internal/test folders),
// and per-folder overrides (e.g. a campaign start date to use when
// Client Onboarding Date isn't set and the oldest task's created date isn't
// a good stand-in). Both keyed by folder ID, never by name — folder names
// change, IDs don't.
export const EXCLUDE_FOLDER_IDS = [];
export const FOLDER_OVERRIDES = {};
