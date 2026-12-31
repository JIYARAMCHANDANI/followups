# FollowUpOS — Claude-powered follow-up CRM (no AI inside)

A focused MVP for the Volopay Product & Tech assignment. Claude performs the language/reasoning work through MCP; FollowUpOS persists lead and follow-up data, serves a browser dashboard, and lets a person edit records. There are no AI provider keys or AI API calls in this app.

## What's included

- Responsive dashboard with pipeline metrics, pending follow-ups, lead search, and editable lead form
- SQLite persistence (sample records are seeded once on first launch)
- REST endpoints for the dashboard
- Remote MCP Streamable HTTP endpoint at `/mcp`
- MCP tools: `create_lead`, `schedule_followup`, `list_followups`, `update_lead`, `complete_followup`
- Health endpoint at `/health`

## Run locally

Requirements: Node.js 20+ (recommended) and npm.

```bash
npm install
npm start
```

Open http://localhost:3000. The SQLite file `followupos.db` is created automatically in the project directory.

## Deploy (example: Render)

1. Create a new **Web Service** from this folder/repository.
2. Build command: `npm install`
3. Start command: `npm start`
4. Add a persistent disk mounted at `/var/data`.
5. Set environment variable `DB_PATH=/var/data/followupos.db`.
6. Deploy and verify `https://YOUR-DOMAIN/health` returns `{"ok":true,...}`.
7. MCP URL is `https://YOUR-DOMAIN/mcp`.

SQLite needs a persistent disk on hosts where local filesystem contents are ephemeral. This starter is a single-instance demo, not production multi-tenant infrastructure.

## Connect remote MCP to Claude

In Claude's Connectors page:

1. Click **Add** / **Add custom connector** (the wording differs by account/client).
2. Enter the remote MCP URL: `https://YOUR-DOMAIN/mcp`.
3. Choose **No sign-in** for this assignment demo (this starter endpoint is unauthenticated).
4. Add/connect the connector and enable it in the conversation.
5. Ask Claude: “Create a lead for Acme Technologies, contact Rohan Mehta, deal value ₹200,000, stage Proposal, and schedule a follow-up for 2027-01-03 to send the annual plan proposal.”
6. Open the FollowUpOS dashboard; the saved record should appear. Edit it in the UI.

Official connector guidance: https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp

## Demo prompts

- “Create a lead for Acme Technologies, contact Rohan Mehta, deal value 200000 INR, stage Proposal, notes interested in annual plan.”
- “Schedule a follow-up for lead ID 1 on 2027-01-03 titled Send annual plan proposal.”
- “List my pending follow-ups.”
- “Update lead ID 1's deal value to 250000 and stage to Negotiation.”
- “Mark follow-up ID 1 completed.”

## MCP tool schemas / behavior

- `create_lead`: Company, contact; optional email, deal value, stage, notes, follow-up date.
- `schedule_followup`: lead_id, title, due_date (`YYYY-MM-DD`), optional notes.
- `list_followups`: optional status filter (`Pending` or `Completed`).
- `update_lead`: lead_id and optional mutable lead fields.
- `complete_followup`: followup_id.

## Important demo/security note

This starter's public MCP endpoint is unauthenticated and uses a single shared database. Use synthetic demo data only. Before any real customer use, add authentication, tenant isolation, authorization, rate limiting, audit logs, and secure deployment. Don't expose real contact or financial data in this assignment prototype.
