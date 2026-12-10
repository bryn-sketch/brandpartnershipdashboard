# Partnership Performance Dashboard

Pulls from ClickUp's **UL ROSTER** space every 3 hours. Clients are
**discovered automatically** — no hand-typed client list. Every folder in
UL ROSTER is checked for a partnership list (matched by name: "Partnership
Update", "Partner Update", or "Partner Development", case-insensitive,
emoji stripped); a folder with no such list (or no activity in the last 14
days) is skipped. See `scripts/discover.mjs` for the discovery logic and
`scripts/config.mjs` for the status/type mapping.

Answers two questions per client: what are we actually getting them (value
secured, deal types), and what's close to closing (deals pending, pipeline
in conversation). A brand's ClickUp status is normalized and grouped via
`STATUS_GROUPS` in `scripts/config.mjs`, which covers the current
Partnerships Template plus every older naming variant still in use across
client lists. Any status it doesn't recognize is excluded from every count
and reported in `data.json`'s `unknownStatuses` (and the build log) so it
can be added.

## One-time setup

1. **Add the ClickUp API token as a repo secret.**
   Go to Settings → Secrets and variables → Actions → New repository secret,
   name it `CLICKUP_API_TOKEN`, and paste your ClickUp personal API token
   (Settings → Apps in ClickUp). Never commit this token to the repo.

2. **Turn on GitHub Pages.**
   Go to Settings → Pages → Source → "GitHub Actions". The
   `update-dashboard` workflow deploys the `docs/` folder there.

3. **Run the workflow once manually** (Actions → Update partnership
   dashboard → Run workflow) to do the first data pull and deploy.

After that it refreshes itself every 3 hours
(`.github/workflows/update-dashboard.yml`), pulling fresh data from
ClickUp, rebuilding `docs/data.json`, committing it, and redeploying the
Pages site.

## Local development

```
CLICKUP_API_TOKEN=pk_your_token node scripts/build-data.mjs
python3 -m http.server -d docs 8080   # then open localhost:8080
```

## Excluding a folder, or overriding its campaign start date

Both are keyed by **folder ID**, never by name (names change). In
`scripts/config.mjs`:

- `EXCLUDE_FOLDER_IDS`: folder IDs to leave off the dashboard entirely
  (internal/test folders).
- `FOLDER_OVERRIDES`: `{ "<folderId>": { campaignStart: <ms-epoch> } }` —
  used only when ClickUp's Client Onboarding Date field isn't set on any
  task in that folder's list and the oldest task's created date isn't a
  good stand-in.

## Known data gaps

- **Paid Value** / **Gifted Value** dollar totals only reflect what's
  actually filled in on each secured deal — a deal with no dollar amount
  logged still counts toward "Deals secured", just contributes $0, and
  shows up under that client's "Gaps" column (and in the clicked-in detail
  as a data gap).
- A secured deal with more than one Partnership Type label selected is
  counted under each type in the breakdown, and flagged as a gap
  ("type not narrowed") — the data should be narrowed to one label.
