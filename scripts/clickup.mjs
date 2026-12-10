import { CLICKUP_API } from "./config.mjs";

async function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function clickupGet(path, token, { retried = false } = {}) {
  const res = await fetch(`${CLICKUP_API}${path}`, {
    headers: { Authorization: token },
  });
  if (res.status === 429 && !retried) {
    await sleep(5000);
    return clickupGet(path, token, { retried: true });
  }
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`ClickUp API ${res.status} on ${path}: ${body}`);
  }
  return res.json();
}

// Every folder in a space (not archived).
export async function getFolders(spaceId, token) {
  const data = await clickupGet(`/space/${spaceId}/folder?archived=false`, token);
  return data.folders || [];
}

// Every list in a folder (not archived).
export async function getLists(folderId, token) {
  const data = await clickupGet(`/folder/${folderId}/list?archived=false`, token);
  return data.lists || [];
}

// Fetches every task in a list, including closed ones, with custom fields
// inlined (ClickUp's task endpoint includes custom_fields by default).
export async function getAllTasks(listId, token) {
  const tasks = [];
  let page = 0;
  for (;;) {
    const data = await clickupGet(
      `/list/${listId}/task?include_closed=true&subtasks=true&page=${page}`,
      token,
    );
    const batch = data.tasks || [];
    tasks.push(...batch);
    if (batch.length < 100) break;
    page += 1;
  }
  return tasks;
}
