import {
  FIELD_IDS,
  STATUS_GROUPS,
  TYPE_GROUPS,
  PLACEHOLDER_NAME_PATTERN,
  AGING_DAYS_THRESHOLD,
  FOLDER_OVERRIDES,
} from "./config.mjs";

const AVG_DAYS_PER_MONTH = 30.437;

// Flatten STATUS_GROUPS into a single lookup: normalized status -> group.
const STATUS_TO_GROUP = new Map();
for (const [group, statuses] of Object.entries(STATUS_GROUPS)) {
  for (const s of statuses) STATUS_TO_GROUP.set(s, group);
}

function normalizeStatus(status) {
  return (status || "").trim().toLowerCase();
}

function groupForStatus(status) {
  return STATUS_TO_GROUP.get(normalizeStatus(status)) || "unknown";
}

function findCustomField(task, fieldId) {
  return (task.custom_fields || []).find((f) => f.id === fieldId) || null;
}

function cfNumber(task, fieldId) {
  const f = findCustomField(task, fieldId);
  if (!f || f.value === undefined || f.value === null) return null;
  const n = Number(f.value);
  return Number.isFinite(n) ? n : null;
}

function cfDateMs(task, fieldId) {
  const f = findCustomField(task, fieldId);
  if (!f || f.value === undefined || f.value === null) return null;
  const n = Number(f.value);
  return Number.isFinite(n) ? n : null;
}

// Raw Partnership Type labels selected on a task (e.g. "PRODUCT GIFTING").
function cfRawLabels(task, fieldId) {
  const f = findCustomField(task, fieldId);
  if (!f || !Array.isArray(f.value) || f.value.length === 0) return [];
  const options = (f.type_config && f.type_config.options) || [];
  const byId = new Map(options.map((o) => [o.id, o.label || o.name]));
  return f.value.map((id) => byId.get(id)).filter(Boolean);
}

function isPlaceholder(task) {
  return PLACEHOLDER_NAME_PATTERN.test(task.name || "");
}

function monthsActive(startMs, now) {
  if (!startMs) return null;
  const days = (now.getTime() - startMs) / 86400000;
  return Math.max(Math.round((days / AVG_DAYS_PER_MONTH) * 10) / 10, 0);
}

const ROLLING_WINDOW_DAYS = 28;

function enrichTask(t) {
  const status = t.status && t.status.status ? t.status.status : t.status || "";
  return {
    id: t.id,
    name: t.name,
    status: normalizeStatus(status),
    group: groupForStatus(status),
    dateUpdated: Number(t.date_updated) || null,
    dateCreated: Number(t.date_created) || null,
    dateDone: Number(t.date_done) || null,
    conversationStart: cfDateMs(t, FIELD_IDS.conversationStart),
    dealClosed: cfDateMs(t, FIELD_IDS.dealClosed),
    paidValue: cfNumber(t, FIELD_IDS.paidValue) || 0,
    giftedValue: cfNumber(t, FIELD_IDS.giftedValue) || 0,
    types: cfRawLabels(t, FIELD_IDS.partnershipType),
    clientOnboardingDate: cfDateMs(t, FIELD_IDS.clientOnboardingDate),
  };
}

// The most recent task update across every non-placeholder task,
// regardless of status — used to decide whether a client's list is still
// being worked on at all.
export function lastTouchedAt(rawTasks) {
  let latest = null;
  for (const t of rawTasks) {
    if (isPlaceholder(t)) continue;
    const ms = Number(t.date_updated) || null;
    if (ms && (!latest || ms > latest)) latest = ms;
  }
  return latest;
}

export function computeClientMetrics(client, rawTasks, now = new Date()) {
  const enriched = rawTasks.filter((t) => !isPlaceholder(t)).map(enrichTask);
  const unknownStatuses = new Set();
  for (const t of enriched) if (t.group === "unknown") unknownStatuses.add(t.status);

  const outreachTasks = enriched.filter((t) => t.group === "outreach");
  const inConversationTasks = enriched.filter((t) => t.group === "in_conversation");
  const dealPendingTasks = enriched.filter((t) => t.group === "deal_pending");
  const securedTasks = enriched.filter((t) => t.group === "secured");
  const activeTasks = [...outreachTasks, ...inConversationTasks, ...dealPendingTasks];
  const trackedTasks = [...activeTasks, ...securedTasks];

  // Last activity + stalled/"needs attention": only active (not-yet-secured)
  // work can go stale — a secured deal is done, nothing to chase.
  let lastActivityAt = null;
  const stalled = [];
  for (const t of trackedTasks) {
    if (t.dateUpdated && (!lastActivityAt || t.dateUpdated > lastActivityAt)) lastActivityAt = t.dateUpdated;
  }
  for (const t of activeTasks) {
    if (!t.dateUpdated) continue;
    const daysSince = Math.floor((now.getTime() - t.dateUpdated) / 86400000);
    if (daysSince >= AGING_DAYS_THRESHOLD) {
      stalled.push({ name: t.name, status: t.status, daysSinceUpdate: daysSince });
    }
  }
  stalled.sort((a, b) => b.daysSinceUpdate - a.daysSinceUpdate);

  // Secured deals: dollar value (Paid + Gifted — an affiliate deal's dollars
  // can land in either field), type breakdown, and data gaps.
  let paidValueTotal = 0;
  let giftedValueTotal = 0;
  const typeCounts = {};
  let noValueGaps = 0;
  let typeNotNarrowedGaps = 0;
  const securedList = [];

  for (const t of securedTasks) {
    paidValueTotal += t.paidValue;
    giftedValueTotal += t.giftedValue;
    const value = t.paidValue + t.giftedValue;
    if (value <= 0) noValueGaps += 1;

    const groups = [...new Set(t.types.map((label) => TYPE_GROUPS[label]).filter(Boolean))];
    if (groups.length > 1) typeNotNarrowedGaps += 1;
    for (const g of groups) typeCounts[g] = (typeCounts[g] || 0) + 1;

    const securedAt = t.dealClosed || t.dateDone || null;

    securedList.push({
      name: t.name,
      types: groups,
      paidValue: t.paidValue,
      giftedValue: t.giftedValue,
      securedAt,
    });
  }
  securedList.sort((a, b) => (b.securedAt || 0) - (a.securedAt || 0));

  // Rolling 28-day window ("4-Week Run Rate"). In Conversation / Deal
  // Pending have no dated "entered this status" event in ClickUp, so the
  // 28-day figure is a recency proxy: currently in that status AND touched
  // (date_updated) in the last 28 days. Secured/Total are a true rolling
  // metric, dated by when the deal actually closed.
  const rollingCutoffMs = now.getTime() - ROLLING_WINDOW_DAYS * 86400000;
  const touchedRecently = (t) => t.dateUpdated && t.dateUpdated >= rollingCutoffMs;
  const securedRecently = (t) => {
    const at = t.dealClosed || t.dateDone;
    return at && at >= rollingCutoffMs;
  };
  const inConversation28d = inConversationTasks.filter(touchedRecently).length;
  const dealPending28d = dealPendingTasks.filter(touchedRecently).length;
  const secured28dTasks = securedTasks.filter(securedRecently);
  const secured28d = secured28dTasks.length;
  const total28d = secured28dTasks.reduce((sum, t) => sum + t.paidValue + t.giftedValue, 0);

  const pendingList = dealPendingTasks
    .map((t) => ({
      name: t.name,
      types: [...new Set(t.types.map((label) => TYPE_GROUPS[label]).filter(Boolean))],
      daysSinceUpdate: t.dateUpdated ? Math.floor((now.getTime() - t.dateUpdated) / 86400000) : null,
    }))
    .sort((a, b) => (b.daysSinceUpdate || 0) - (a.daysSinceUpdate || 0));

  // Months active: Client Onboarding Date field, else a per-folder override,
  // else the oldest task's created date.
  let campaignStartAt = null;
  for (const t of enriched) {
    if (t.clientOnboardingDate) { campaignStartAt = t.clientOnboardingDate; break; }
  }
  if (!campaignStartAt) campaignStartAt = FOLDER_OVERRIDES[client.folderId]?.campaignStart || null;
  if (!campaignStartAt) {
    for (const t of enriched) {
      if (t.dateCreated && (!campaignStartAt || t.dateCreated < campaignStartAt)) campaignStartAt = t.dateCreated;
    }
  }

  return {
    folderId: client.folderId,
    name: client.name,
    monthsActive: monthsActive(campaignStartAt, now),
    lastActivityAt,
    last28d: {
      inConversation: inConversation28d,
      dealPending: dealPending28d,
      secured: secured28d,
      total: total28d,
    },
    allTime: {
      inConversation: inConversationTasks.length,
      dealPending: dealPendingTasks.length,
      secured: securedTasks.length,
      total: paidValueTotal + giftedValueTotal,
    },
    counts: {
      outreach: outreachTasks.length,
      inConversation: inConversationTasks.length,
      dealPending: dealPendingTasks.length,
      secured: securedTasks.length,
    },
    securedTypeCounts: typeCounts,
    paidValueTotal,
    giftedValueTotal,
    totalValueSecured: paidValueTotal + giftedValueTotal,
    stalledCount: stalled.length,
    securedList,
    pendingList,
    stalledList: stalled,
    dataGaps: { noValue: noValueGaps, typeNotNarrowed: typeNotNarrowedGaps },
    unknownStatuses: [...unknownStatuses],
    hasStarted: outreachTasks.length + inConversationTasks.length + dealPendingTasks.length + securedTasks.length > 0,
  };
}
