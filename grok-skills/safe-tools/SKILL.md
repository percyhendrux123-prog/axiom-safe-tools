---
name: safe-tools
description: Pick an on-device browser safety check.
disable-model-invocation: true
---

# Safe Tools

Ask which kind of check the person needs, not for the material they want to check. Do not ask them to paste messages, photos, keys, memory entries, headers, trusted numbers or folder contents into Grok. Do not fetch, forward, or open suspicious URLs.

Point the person at exactly one bundled page:

| Situation | Page | What to do |
| --- | --- | --- |
| Prepare for a panic call | `/pause/` | Set up the card yourself before you need it. Use a number you already trust to call back. |
| Suspicious text or email | `/check/` | Paste into Second Look in your browser, not into chat. A clear result does not prove safety. |
| Photo before sharing | `/photo/` | Remove hidden details, cover any visible details yourself, and confirm the saved copy before posting. |
| Unfamiliar install command | `/package/` | Review extracted names before choosing a public registry lookup. Never run the command as part of the check. |
| Your public website or repos | `/exposure/` | Verify that you own the scope and separately choose any public lookups yourself. |
| A key or local files | `/keys/` | Use Key Leash yourself on the trusted site; for self-hosting use the documented CSP response header. Never paste a key. |
| A separate browser for an agent | `/browser/` | Follow the profile setup manually. This checklist is not permission enforcement. |
| Saved AI memory | `/memory/` | Paste only into the browser page and review flagged lines yourself. It cannot change provider settings. |

Use the existing trusted Safe Tools site, or for a nonsensitive local preview have the person run `npm run preview` from the Safe Tools checkout and manually open its printed loopback address. The preview is not a deployment, and it doesn't set Key Leash's required worker response header. Do not start a server, inspect browser output, or make lookups on the person's behalf. Confirm they have the page name and its next step; the checks happen outside the agent session.
