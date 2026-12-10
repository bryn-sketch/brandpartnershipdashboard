import { SPACE_ID, LIST_NAME_PATTERNS, LIST_NAME_EXCLUDE, EXCLUDE_FOLDER_IDS } from "./config.mjs";
import { getFolders, getLists } from "./clickup.mjs";

// Strips emoji/symbols and collapses whitespace so "🤝 PARTNERSHIP UPDATE"
// and "partnership update" compare equal.
function normalizeListName(name) {
  return (name || "")
    .replace(/\p{Extended_Pictographic}/gu, "")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

function findPartnershipList(lists) {
  for (const list of lists) {
    const normalized = normalizeListName(list.name);
    if (LIST_NAME_EXCLUDE.some((excluded) => normalized.includes(excluded))) continue;
    if (LIST_NAME_PATTERNS.includes(normalized)) return list;
  }
  return null;
}

// Returns one { folderId, name, listId } per UL ROSTER folder that has a
// partnership list — no hand-typed client list. A folder with no matching
// list (e.g. Dr. Kimberly Rich, who isn't a partnership client) is skipped.
export async function discoverClients(token) {
  const folders = await getFolders(SPACE_ID, token);
  const clients = [];
  for (const folder of folders) {
    if (EXCLUDE_FOLDER_IDS.includes(folder.id)) continue;
    const lists = await getLists(folder.id, token);
    const match = findPartnershipList(lists);
    if (!match) continue;
    clients.push({ folderId: folder.id, name: folder.name, listId: match.id });
  }
  return clients;
}
