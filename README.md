# Axiom Safe Tools

Free tools for people who aren't technical. Each one is a plain web page that runs on your own phone or computer. No account, no tracking, and no Axiom back end. Only Package check and Exposure snapshot make outside requests, and only if you ask.

| Tool | For | What it does |
|---|---|---|
| **Pause card** (`pause/`) | A panic call | Set a family or office code word and save the numbers you trust before anything goes wrong. When a scary call comes, one tap shows three lines to say and your numbers, ready to call back. Prints as a wallet card. Add it to your home screen and the icon opens straight to the steps. |
| **Second look** (`check/`) | A scary text or email | Paste it. Fixed rules (not AI) flag pressure to hurry, money asks, look-alike senders and links, secrecy, code and password asks, fake authorities, "family on a new number", remote access and surprise prizes, then show one safe next step. The same message always gets the same answer, and nothing written in the message can change the rules. |
| **Photo Safe** (`photo/`) | Before you post | Shows what the photo file gives away (exact location, date, camera, owner name or serial), lets you cover anything in view with solid boxes, and saves a clean copy. It has no image recognition, so it says so and walks you through a checklist instead of guessing. |
| **Package check** (`package/`) | Before you install | Paste one npm or pip install command. Review the extracted names locally, then ask npm or PyPI whether those names exist. Shows age and npm download counts when available, warns about lookalikes of common names, and tells you how to check the right name. |
| **Exposure snapshot** (`exposure/`) | Your own website and public repos | Review and approve a public record lookup, optionally sample your own public GitHub repos for email/hostnames in commits, and check a pasted HTTPS response. Shows what to fix first. |
| **Key leash** (`keys/`) | AI keys and your own files | Give each key a numbered name, confirm a spending cap in the provider’s dashboard, and scan a local folder or unpacked snapshot of your own public repo. Findings show file and line with the entire value hidden. |
| **Clean agent browser** (`browser/`) | Before an AI agent clicks for you | Three steps for Chrome, Safari on Mac, or Edge: make a separate profile, sign out of bank and email, and turn off payment autofill, then check the agent can’t pay. Finish with a manual self-check. |
| **Memory check-up** (`memory/`) | Your AI assistant’s saved memories | Find the memory settings in ChatGPT, Claude or Gemini. Paste selected entries to get line numbers and fixed-rule reasons for phrases that sound like instructions. |

## Use it

Open <https://deployaxiom.com/safe/>, or serve this folder yourself with `npm run preview` and open `http://127.0.0.1:8907`. Opening the HTML files straight from disk does not work, because browsers block the scripts.

Example: paste "Hi Grandma, it's me. I lost my phone. Please send $500 by gift card today and don't tell Mom." into Second look. It says to stop, names three warning signs (money, secrecy, family on a new number) and tells you to call the person on the number you already have.

## Grok Build

On Grok: `/safe-tools` helps you pick one of the bundled browser pages. The skill is opt-in and performs no checks itself. Open the page and enter material yourself, never in the agent chat. It adds no MCP server, automatic lookup, browser control, or protection against what an agent can do.

## How the privacy promise is kept

- Every page has `default-src 'none'`. Pages without optional lookups have `connect-src 'none'`. Package check can connect only to `registry.npmjs.org`, `api.npmjs.org` and `pypi.org`; Exposure snapshot can connect only to `dns.google` and `api.github.com`. Both require an explicit second tap, use no credentials or referrer, reject redirects, and do not send or save pasted text. Google receives only the domain record queries. Optional GitHub requests use the entered username and the returned names of sampled owned public repos. Pasted headers are read in the browser and cleared after analysis; no server-side scanner or relay.
- No third-party scripts, fonts, analytics or cookies. The one font (Cinzel, SIL OFL) is self-hosted.
- Memory check-up sends and saves no pasted text. Its official provider help links are ordinary links, not background lookups. Reports show line numbers and fixed reasons, not excerpts.
- The Pause card is saved only in the browser's local storage on that device, under one key, and can be deleted from the page.
- Photo Safe cleans JPEG and PNG files without re-compressing them (it removes the hidden blocks and anything tucked after the picture). When you cover a spot, or the photo needs turning, it redraws the picture instead, which leaves every hidden detail behind. Either way it re-reads the saved copy and tells you what, if anything, is left.

## Known limits

- Pause card can't tell you who is really calling and can't stop a call. It only helps if you set it up before the scary call comes, and it is saved only on the phone or computer where you made it (clearing the browser or switching phones loses it, so print the card too).
- Second look catches common tricks, not every trick. "No warning signs" never means safe.
- Photo Safe can't see what's in the picture, can't stop an app from knowing where you are when you post, and can't take a photo back once shared.
- Package check looks at up to 8 directly named public packages per command. It rejects custom sources, files, links, compound commands and syntax it doesn't understand. It does not check versions, dependencies, source code or whether the package is safe. The lookalike list is intentionally small; fewer than 100 downloads per week or an age under 30 days are caution signals, not proof of wrongdoing.
- npm dates come from the [public registry](https://registry.npmjs.org/); counts are from its [download API](https://github.com/npm/registry/blob/main/docs/download-counts.md). PyPI dates are the earliest file upload visible in its [Index API](https://docs.pypi.org/api/index-api/), not necessarily the project's first release. [PyPI doesn't expose download counts in its package APIs](https://docs.pypi.org/api/json/); the [separate dataset](https://packaging.python.org/en/latest/guides/analyzing-pypi-package-downloads/) needs a Google account/project, so this tool doesn't query it.
- Exposure snapshot is for your own domain and account only; ownership is self-attested, not verified. Enter only a name that is already public; the lookup sends it to Google. DNS checks the entered name (following an alias if it is one), not every subdomain or inherited mail policy. GitHub lists up to 20 recently pushed public repos and checks up to 5 owned non-forks from that list, with at most 10 commits per default branch, reading only each commit's author email (not committer, message or files). Email names are hidden, and unlinked addresses aren't attributed to the owner. The header check needs a user-supplied response because browsers can't reliably see arbitrary sites' security headers. It checks what was pasted, not the whole site or whether settings work. It does not follow redirects or run the displayed command for you; that command is run by you, from your own computer, and uses its normal network settings.
- Key leash cannot check or change provider account settings. Its checklist and results live only on the page. A browser worker checks selected plain-text files for common provider key formats, suspicious credential assignments and private-key markers. It cannot check Git history, unopened archives, all credential formats or whether a detected value is active. A clean result is not a guarantee. File names that share six or more characters in a row with a found value are hidden. If you host it yourself, serve `keys/` with a `Content-Security-Policy` header that sets `connect-src 'none'`; the page's own meta policy does not cover its background worker.
- Clean agent browser is a manual guide, not a security barrier or a settings check. Browser autofill is separate from an agent’s checkout permissions or a store’s saved cards. If you can’t confine the agent to the profile or keep it from paying, don’t give it browser control.
- Memory check-up checks up to 20,000 characters for a small set of English phrases. It can miss directions, flag benign preferences, and can’t see or edit anything in the provider’s account.
- The rules and wording are written for US readers (FTC reporting link, US bank habits).
- Second look matches brand names loosely. It can flag a real site whose name contains a brand (`applebees.com`) or a brand's site in another country (`google.co.uk`). It knows a short list of brands and look-alike letters.
- Second look has no length limit. 30,000 characters takes under a second, but a paste of more than 100,000 characters can freeze the tab for several seconds or longer.
- Photo Safe can read hidden details only in JPEG and PNG files. Other kinds are redrawn as a new JPEG. The clean copy keeps the color profile, which can carry a name of its own. On phones, Save opens the share sheet, and the app you pick there gets the copy.
- These pages cannot stop your browser, keyboard or extensions from reading what you type or choose, for example through translation or sync. The security policy is set inside each page and depends on the browser enforcing it; it does not govern links you follow yourself.
- The Pause card is not encrypted. Anyone using that browser can read it, and so can any other script served from the same web address if you host these pages alongside other things.

## Run it locally

```
npm test           # all tests, run offline with Node 22 or newer
npm run preview    # serves on http://127.0.0.1:8907
```

`scripts/make_fixtures.py` rebuilds the test photos (a public landmark and made-up names). `scripts/shots.mjs` takes preview screenshots at 390 and 1440 wide with Playwright.

## License

MIT, © 2026 P. K. Stewart. Cinzel font: SIL Open Font License (`assets/fonts/OFL-Cinzel.txt`).
