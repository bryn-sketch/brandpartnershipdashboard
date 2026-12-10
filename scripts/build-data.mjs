import { writeFile } from "node:fs/promises";
import { CLIENT_INACTIVITY_DAYS_THRESHOLD } from "./config.mjs";
import { discoverClients } from "./discover.mjs";
import { getAllTasks } from "./clickup.mjs";
import { computeClientMetrics, lastTouchedAt } from "./metrics.mjs";

const token = process.env.CLICKUP_API_TOKEN;
if (!token) {
  console.error("Missing CLICKUP_API_TOKEN environment variable.");
  process.exit(1);
}

const now = new Date();
const inactivityCutoffMs = now.getTime() - CLIENT_INACTIVITY_DAYS_THRESHOLD * 86400000;

function sumAllClients(clients, pick) {
  return clients.reduce((sum, c) => sum + pick(c), 0);
}

async function main() {
  console.log("Discovering client folders in UL ROSTER...");
  const discovered = await discoverClients(token);
  console.log(`Found ${discovered.length} folders with a partnership list.`);

  const clients = [];
  const notStarted = [];
  const unknownStatusesSet = new Set();

  for (const client of discovered) {
    const tasks = await getAllTasks(client.listId, token);
    const lastTouched = lastTouchedAt(tasks);

    if (!lastTouched || lastTouched < inactivityCutoffMs) {
      console.log(`  Skipping ${client.name}: no activity in the last ${CLIENT_INACTIVITY_DAYS_THRESHOLD} days.`);
      continue;
    }

    const metrics = computeClientMetrics(client, tasks, now);
    for (const s of metrics.unknownStatuses) unknownStatusesSet.add(s);

    if (!metrics.hasStarted) {
      notStarted.push({ folderId: client.folderId, name: client.name });
      console.log(`  ${client.name}: no outreach yet.`);
      continue;
    }

    clients.push(metrics);
    console.log(`  ${client.name}: ${metrics.counts.secured} secured ($${metrics.totalValueSecured}), ${metrics.counts.dealPending} pending, ${metrics.counts.inConversation} in conversation.`);
  }

  clients.sort((a, b) => b.totalValueSecured - a.totalValueSecured);

  const allClientTotals = {
    valueSecured: sumAllClients(clients, (c) => c.totalValueSecured),
    securedCount: sumAllClients(clients, (c) => c.counts.secured),
    securedTypeCounts: clients.reduce((totals, c) => {
      for (const [type, n] of Object.entries(c.securedTypeCounts)) totals[type] = (totals[type] || 0) + n;
      return totals;
    }, {}),
    dealPending: sumAllClients(clients, (c) => c.counts.dealPending),
    inConversation: sumAllClients(clients, (c) => c.counts.inConversation),
    outreach: sumAllClients(clients, (c) => c.counts.outreach),
    securedThisMonth: sumAllClients(clients, (c) => c.securedThisMonth),
    securedLastMonth: sumAllClients(clients, (c) => c.securedLastMonth),
    needsAttention: sumAllClients(clients, (c) => c.stalledCount),
  };

  const data = {
    generatedAt: now.toISOString(),
    updateIntervalHours: 3,
    allClientTotals,
    clients,
    notStarted,
    unknownStatuses: [...unknownStatusesSet],
  };

  await writeFile(new URL("../docs/data.json", import.meta.url), JSON.stringify(data, null, 2));
  console.log("Wrote docs/data.json");
  if (unknownStatusesSet.size > 0) {
    console.log("Unrecognized statuses (add these to STATUS_GROUPS in config.mjs):", [...unknownStatusesSet]);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
