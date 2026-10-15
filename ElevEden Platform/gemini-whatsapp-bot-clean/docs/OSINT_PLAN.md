# God's Red Eye — OSINT plan

*15 Oct 2026 · OSINT first; defence comes after · working name: God's Red Eye (trademark check pending)*

God's Red Eye's OSINT side answers one question for the people it serves: **"what can an outsider see about me, my domains and my brand, and what should I fix?"** It is built from open-source tools we already wrap in Chappa, plus a report layer that Eden explains in plain words.

## What already exists (Chappa)
Chappa already wraps these tools as catalogue entries: **Sherlock** (username search), **Maigret** (deeper username search), **Holehe** (checks which sites an email is registered on), **theHarvester** (emails, hosts and subdomains for a domain), **httpx** (live web services), and a **God's Eye** 3D geospatial viewer. The OSINT build wraps the rest and turns raw output into findings.

## Scope and the authorised-use rule
Every scan is attached to a **target the user owns or has written permission to test**. The user confirms this once per target by ticking a box, the tick is logged with a timestamp, and scans on targets with no confirmation are refused. This keeps God's Red Eye a defensive product.

## The five modules

| # | Module | Input | What it finds | Tools |
|---|---|---|---|---|
| 1 | **Own footprint** | The user's name, usernames, emails | Public profiles, accounts tied to an email, what is exposed | Sherlock, Maigret, Holehe |
| 2 | **Domain & infrastructure map** | An owned domain | DNS records, subdomains, live web services, certificates, open ports on owned hosts | theHarvester, httpx, certificate transparency lookups |
| 3 | **Brand & impersonation watch** | Brand name, domain | Lookalike domains, fake accounts using the brand | Permutation generator, Holehe, Sherlock on brand handles |
| 4 | **Breach check** | Emails, domain | Whether emails or domains appear in known breach dumps (no passwords stored or shown) | Breach-check API (e.g. Have I Been Pwned) |
| 5 | **Report builder** | Findings from 1–4 | A ranked list: what's exposed, why it matters, how to fix it | Rules + Eden for the plain-English explanation |

## How findings are handled
- **Raw output is parsed into findings**, each with a severity (low / medium / high), a source, and a date.
- **Nothing is published or sent anywhere** except to the user's own dashboard or report.
- **Passwords and personal details from breach dumps are never stored or displayed in full** (only "your email appeared in a 2023 breach").
- **Eden explains each finding** and suggests the fix ("remove this old forum account", "add SPF and DMARC to stop spoofed email").

## Build order
1. **Module 2 first**, domain and infrastructure map. Highest value for businesses, and the tools are already wrapped.
2. **Module 1**, own footprint, using the existing Sherlock, Maigret and Holehe wrappers.
3. **Module 4**, breach check, which needs an API key.
4. **Module 3**, brand and impersonation watch.
5. **Module 5**, report builder, which ties everything together.

## Collecting and fusing tools (Antigravity)
The build plan for collecting free OSINT tools and fusing them into one product is in the next session with Antigravity. Each tool is added through a wrapper that:
- declares its licence (only permissive licences such as MIT, Apache-2.0 or BSD are bundled; GPL or AGPL tools are run as external programs, never copied in);
- runs with timeouts, no shell access, and only the arguments we define;
- writes its output into the same finding format, so the report reads the same whatever tool produced it.

## Open questions for you
- Breach checks need an API key from a provider. Which one do you want to use, and is there a budget?
- Should reports be a PDF, a dashboard page, or both?
- Who is the first customer, to test the report against a real domain they own?

## Done when
- A user adds a domain they own, ticks the authorisation box, and gets a findings report with severities and fixes in under 10 minutes.
- A user scanning a target without authorisation is refused, and the refusal is logged.
- Every finding shows its source and date, and nothing sensitive is shown in full.
