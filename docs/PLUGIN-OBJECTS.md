# Plugin objects

DAOP phase 5. A plugin object is software Assimilis runs as a World object. Each one is named after the software plus
"assimilated", like `AppFlowy · assimilated`, and works like every other object: ports, wires and the canvas card.
**Full view** opens the plugin's own GUI.

## The rules (AGENTS.md section 7)

- **AGPL or GPL software comes in only as a plugin.** It runs as its own program, and Assimilis talks to it only over a
  connection: HTTP, MCP, the command line or IPC. Its code is never imported, linked or loaded inside Assimilis. Our
  changed version is published in its own public repo under its own licence.
- **Base Assimilis works without any plugin.** Removing one breaks nothing.
- **MIT and Apache software may be coded in directly**, keeping its copyright notice and licence file. Until it is, it
  runs as a plugin.
- Licences come from each repo's LICENSE file, not from a summary. The catalog records the date they were read.

## Where things are

| Part | File |
|---|---|
| The catalog: every plugin, its licence, how it connects | `webui/static/assimilis-plugins.json` |
| Health checks and protocol runs (the World's own server) | `webui/api/plugin_objects.py`, `POST /api/world/plugins` |
| Who may use each plugin (decided on the server) | `controlplane/business.py`, `GET` and `POST business/plugins` |
| The plugin gate: plugin GUIs behind Assimilis's sign-in | `webui/deployment/assimilis-plugin-gate/`, `GET business/plugins/<id>/access` |
| The object in the World | `webui/static/assimilis-notes.js`, section "Plugin objects (DAOP phase 5)" |

The health checks run on the World's own server because it sits next to the plugins: on the desktop, or on the VPS for
hosted ones. The accounts service has no network of its own.

## Assimilis versions: a card that works with nothing else running
A card used to show nothing until the owner ran the original somewhere and typed its address. A catalog entry may now
name its Assimilis version (`"native"`):
* **Until the owner says where their own copy runs,** the card is that Assimilis version.
* **With an address,** it's the original again, and Full view opens the original's GUI.
* **Clearing the address** brings the Assimilis version back.

Each version is one entry in `PLUG_NATIVE` (in `assimilis-notes.js`) plus that catalog field, so adding or removing one
touches nothing else. An Assimilis version makes things only when its own button is pressed: a flow's Run never
starts a paid run.

### The studio (Open Higgsfield · assimilated)
* **What it is.** One prompt bar, Image or Video, the shape (and for video the resolution and length), how many to
  make (1 to 4), and one gallery. Each result can be placed on the canvas as an Image or Video object, or taken out
  of the gallery.
* **How it makes things.** `POST /api/world/studio` (`webui/api/world_studio.py`) calls the agent's own image and video
  tools, so it uses whatever backend the owner set up for the agent (FAL, or a provider plugin). The key never
  reaches the browser.
* **What it costs.** Each run costs what that backend charges, and the card says so. A press of ×4 is four runs.
  At most two runs go at once, and up to eight can wait.
* **Runs go in the background** (ops `start`, `jobs`, `cancel`). The card shows a skeleton tile in the run's shape,
  asks every 4 s, and gives up after 10 minutes. Waiting runs are kept in memory only: after a server restart the card
  says they were lost. Cancel can't stop the model, so a result that still arrives is kept and marked "came after
  Cancel". The old one-call ops (`image`, `video`) stay for the Image object's Generate.
* **The gallery** is kept on the server (`<STATE_DIR>/assimilis-studio.json`: the newest 200 runs, plus up to 500
  favorites past that). A file made on this server is shown through `/api/media`.
  * Scopes: All, Images, Videos, Favorites and Failed, in a masonry grid at each run's shape.
  * A failed, refused or canceled run stays as a tile with its reason and Retry.
  * The viewer: the full image or video, the prompt with Copy, the model and settings, when it was made, Download,
    Favorite, Recreate (puts the prompt and settings back on the bar), Place on canvas and Delete. Escape closes only
    the viewer.
  * Select: click tiles or shift-click a range, then download, favorite or delete them. A delete can be undone for
    6 seconds before it reaches the server.
  * Selection, the open viewer and the undo bar live in the page only; they are never saved with the canvas.
* **With no image model set up,** the card says how to set one up and its button is off.
* **The Image object's Generate** uses the same route. With no model, or no prompt, it draws a sketch and says it's a
  sketch. When the agent edits an Image object, it only gets the sketch: the agent makes real images with its own
  tool.
* **Checked:** in the built-in browser, on a scratch server running the real module with stand-in tools. An image was
  made, shown and kept in the gallery, then placed on the canvas. The Video tab said no video model was set up, and
  the Image object showed "Making…" and then the image. The gallery pass was checked the same way: a batch of four
  16:9 images with skeleton tiles, a refused run with its reason and Retry, the viewer, Favorites and Failed, Recreate,
  a shift-click selection with bulk favorite, delete and Undo, Cancel with the late result, and 375 px with no
  sideways scroll. **Not checked:** a paid image or video model, and a server restart with runs waiting.
* **Open Higgsfield has no licence file.** Its code was copied in under Darnell's copy-first order (2026-11-17), which
  leaves the licence question to him: the studio runs its model catalog, settings parser and labels; the studio's
  server and gallery are our own code (`NOTICE.md`).

### The SEO checks (Open SEO · assimilated)
* **Whose code.** The site audit and the page checks run OpenSEO's own crawler (duckduckdeploy/openseo, MIT, copied
  into `components/openseo/` on 2026-11-17 and made runnable in Node as `webui/api/openseo/`; `NOTICE.md`). The
  checks, their words, the order and both scores are OpenSEO's. Node is needed on the server for these two.
* **Site audit.** It crawls one site from the address given and runs OpenSEO's checks (117 issue types in its catalog)
  on every page and on the site. It stays on that host, follows robots.txt and the sitemap, checks the images,
  scripts and styles pages use, and stops at the page limit (10, 30 or 100) or at 40 seconds. Findings come by
  importance (errors, warnings, notices), each with what it means, how to fix it, its report section and the pages
  it's on with what was found on each. Two scores:
  * **health:** the share of the pages crawled (all but those robots.txt keeps out) with no error on them;
  * **AI search:** how well AI assistants can reach, read and cite the site: half for the answering bots robots.txt
    lets in, 30% for pages readable without JavaScript with a title and description, 15% for fast pages, 5% for an
    `llms.txt`.
* **One page.** The address's redirects are followed, then OpenSEO's checks run on the page it ends on, with its
  headings, links, structured data, and the words and phrases it uses most (that count is ours).
* **Speed.** Google's Lighthouse, through the free PageSpeed Insights API. The address goes to Google. Without a key,
  every keyless caller shares one daily quota, and on 2026-11-17 it was used up. A free key from Google in
  `PAGESPEED_API_KEY` gives the server its own quota. The key stays on the server. Failed audits are rated by
  OpenSEO's rule: critical when fixing it saves 300 ms or 150 KB or more, or it scores under 50; a warning at 100 ms,
  50 KB or under 90; info otherwise.
* **AI answers** (AI visibility):
  * **What it asks:** the owner writes up to 8 questions a buyer would ask, the brand, up to 8 competitors and,
    optionally, the site.
  * **How it asks:** the World's own model (the owner's chosen model, no extra key) answers each question, one per
    request, so a long run never waits on one connection. The system prompt never names the brand.
  * **What it measures:**
    * how often the brand is named;
    * its share of all the tracked names;
    * its average position among them;
    * how often its own site is cited.
  * **How it counts:** names are counted as whole words outside addresses. An address counts as a citation. The
    server scores every answer again before keeping the run.
  * **Trend:** earlier runs for the same brand show the trend.
  * **Limit:** one model at a time, not several chat models side by side.
* **Only public addresses are fetched.** `POST /api/world/seo` (`webui/api/world_seo.py`) resolves each host and
  refuses it if any of its addresses is private, loopback, link-local, multicast or reserved. It then connects to
  the address it checked, and checks every redirect the same way. One audit runs at a time, and three page or speed
  checks.
* **Past checks** are kept on the server (`<STATE_DIR>/assimilis-seo.json`, 20 at most) under Earlier. The card's
  output port carries the last result as plain text.
* **Not here:** keyword volumes, backlinks, rank tracking, traffic and authority. They need a paid SEO data source,
  which the original asks for.
* **Checked:** in the built-in browser, on a scratch server running the real module.
  * The site audit and the one-page check ran against a sample site on this machine.
  * One live Lighthouse call reached Google and was refused for quota.
  * AI answers ran twice with a stub model giving canned answers: the progress, the scores, the competitor table, the
    answers and the trend.

    A real model wasn't asked.
* **Neither Open SEO is copied.** Both are MIT, but this is our own code, following their idea (`NOTICE.md`).

### The booking pages (Cal.com · assimilated)
* **Event types.** On the card the owner makes event types, each with:
  * a title, one or more lengths, a description, and where it happens;
  * weekly hours in its own time zone, and days off or other hours, one date a line;
  * gaps before and after, minimum notice, how far ahead, the slot step, the most a day and a week, and the most minutes a day;
  * seats per time, "I confirm each booking first", and up to 10 questions;
  * repeats: the most times in a row a booker may book (up to 12), every 1 to 4 weeks or months;
  * video: the place above, or a new Jitsi room for each booking (no account needed);
  * the websites that may show the page inside theirs (https only, up to 10).
* **Repeats.** The booker picks "3 times, every week" (or month) under the form.
  * Every time keeps the same clock time in the owner's zone, also across a clock change. A monthly repeat keeps the
    date; the 31st becomes a shorter month's last day.
  * It's all or nothing: if one of the times isn't free, nothing is booked and the page says which time.
  * Each booking gets its own link. The booker's page lists the whole series, can cancel "this one and the later
    ones", and the calendar file has every time (a cancelled one says so).
* **Time off and trips** (on the card, for every event type):
  * time off is a list of dates, one range a line (`2026-12-24 2026-12-31 Holidays`); those days show no times;
  * a trip is a date range and a time zone (`2026-12-01 2026-12-05 America/New_York`); on those days the owner's
    hours are read in the trip's zone.
* **Embedding.** When an event type is on and lists websites, the card shows two snippets to paste: the page inside
  theirs (an iframe), and a button that opens it on top of their page (a dialog with the iframe).
  * The page's CSP says `frame-ancestors 'self'` plus that type's websites, only while `embed=1` is asked for. Every
    other page keeps `frame-ancestors 'self'`.
  * Embed mode carries through the links and forms, so the booker stays inside the frame.
* **The link.** Each event type has a secret link, `https://<server>/book/<token>`.
  * "New link" replaces it, and the old one stops at once.
  * Switching the type off makes its link show nothing.
* **The page people book on** is served by the server, with no sign-in (`webui/api/world_booking.py`, `public_get` and
  `public_post`).
  * It shows the free times in the booker's time zone. A tiny script picks the zone, under a nonce CSP; everything
    else is plain HTML and forms.
  * After booking, the page redirects to the booker's own link, where they can cancel, move it, or get a calendar
    file.
* **Nothing is emailed.** This server has no mail set up for it, and the page tells the booker to keep their link.
* **Free times:** a time is free when it's inside the hours, clear of every other booking the owner has (with the
  gaps), and within the limits. A booking that waits for the owner's confirmation holds its time too.
  * **They come from Cal.com's own code** (copy-first, 2026-11-17): its `buildDateRanges`, `subtract` and `getSlots`
    (`components/calcom/packages/features/schedules/lib/`) run in Node as they are, made runnable by
    `webui/scripts/gen_calcom.mjs` (types erased, imports pointed here) over dayjs 1.11.2, the version Cal.com pins.
    Its busy-time rule (both event types' buffers; a seat doesn't block until the time is full) is ported line for line
    in `webui/api/calcom/__init__.py`. The limits per day, per week and minutes a day, and how far ahead, are still
    applied by `world_booking.py` afterwards.
  * Cal.com lines the times up from the start of the hour, so hours from 09:05 offer 10:00 and 11:00 for an hour's
    call, where the World's own code offered 09:05 and 10:05.
  * Without Node on the server, or if Cal.com's code fails (it's logged), the World's own slot code gives the times.
    For plain hours they are the same.
* **Safety:**
  * nginx rate limits the page (30 a minute per address), allows GET and POST only, takes bodies up to 16 KB, and
    forwards no cookies or owner header;
  * the page sends a strict CSP, `no-referrer` and `no-store`;
  * there's a hidden field that only bots fill in;
  * a cap of 200 new bookings a day and 500 open ones;
  * every value is escaped;
  * the owner's list never shows a booker's secret.
* **Not here:** calendar sign-ins (Google, Outlook), team scheduling, payments, reminders, webhooks, an API, holiday
  calendars, and Zoom, Meet or Teams rooms (each needs a sign-in).
* **Checked:** the tests (DST, overrides, buffers, limits, seats, the booking flow, escaping), then in the built-in
  browser on a scratch server running the real module:
  * the owner made an event type;
  * the booker's page picked the browser's zone under the CSP;
  * two sample bookings went through and redirected to their own links;
  * both showed on the owner's card.
* **Checked, second pass (2026-11-17):** the tests (repeats all or nothing, monthly dates, cancelling the rest, the
  series calendar file, a room per booking, time off and trips, embedding only on listed sites), then in the built-in
  browser on a scratch server running the real module:
  * the new fields saved; a bad time-off line showed its error beside the box and kept what was typed;
  * the booker's page left out the day off and showed the trip days at 04:00 New York, which is 09:00 London;
  * a sample booking "3 times, every week" made three bookings, each with its own Jitsi room, all listed on the
    booker's page, the calendar file (three events) and the owner's card ("repeats: 2 of 3");
  * curl showed `frame-ancestors 'self' https://example.com https://shop.example.com` with `embed=1` and
    `frame-ancestors 'self'` without it; the page was not framed from a real https site here;
  * the card and the booking page fit 375 px with no sideways scroll.
* **Checked, Cal.com's code (2026-11-17):** Cal.com's own 93 tests for `date-ranges.ts` and `slots.ts` pass against the
  copy, in UTC as Cal.com runs them (2 more are skipped by Cal.com itself), and the World's booking tests pass on it.
  The real booking page, rendered by the module for a sample event type with hours 09:05 to 12:00, listed 10:00 and
  11:00 (136 ms on this Mac, most of it starting Node), and 09:05 and 10:05 with Node switched off. Not run on the
  server.
* **Cal.com is MIT**; its files are in `components/calcom/` and dayjs's in `components/dayjs/`, with their licences
  (`NOTICE.md`).

### The recorder (Cap · assimilated)
* **Recording** happens in the owner's browser: the screen, a window or a tab, the camera, or both, with the
  microphone and the screen's own sound mixed in (`webui/static/assimilis-notes.js`, `recStart`).
  * While recording, a small dock at the bottom right of the window shows the time and the preview. It has Pause,
    Stop and Cancel, the camera bubble ("Float the camera" puts it on top of everything) and the teleprompter.
  * The dock lives on the page, not in the card, so redrawing the World never stops a recording.
  * The browser's own "Stop sharing" stops it too.
* **Two modes:**
  * **Instant:** a piece goes to the server every 2 seconds. The link is shown while recording and works the moment
    recording stops.
  * **Studio:** the recording stays in the browser until the owner saves it or throws it away.
* **The watch page** is `https://<server>/v/<token>`, served without sign-in (`webui/api/world_recorder.py`). It
  has:
  * the player, with seeking (Range requests) and captions;
  * the summary and the chapters;
  * six reactions, and comments pinned to a moment of the video;
  * `?embed=1`, a bare player that other sites may frame.
* **Owner settings:** "Anyone with the link" on or off, "New link" (the old link stops), a password (viewers type it
  once; the key lasts six hours), comments on or off, and downloads on or off.
* **Edits** keep the original:
  * Trim and cuts apply at once, in the card's player and on the watch page.
  * Crop, a background with padding, and zooms apply to an MP4 export (ffmpeg on the server).
  * While the export matches the edits, the watch page plays the export.
* **Exports:** MP4, and GIF (the first 30 seconds).
* **Captions:** the audio goes to the server's speech to text in 15-second pieces. A model then writes a title, a
  summary and chapters from the captions.
* **Library:** folders, thumbnails, views, different viewers and how much they watched on average. Viewers are told
  apart by a salted hash; no address is kept.
* **Screenshots:** one frame of the screen, with box, arrow, pen, text, crop and undo, saved as a PNG with its own link.
* **Add a video or picture** takes an MP4, WebM, PNG or JPEG file.
* **Without ffmpeg on the server:** recordings still record, share and play. Exports, captions, posters and the fixed
  length of browser recordings need ffmpeg, and the card says so.
* **Safety:**
  * nginx rate limits the watch page (120 a minute per address, for the player's range requests), allows GET and
    POST only, takes bodies up to 16 KB, forwards no cookies or owner header, and streams video without buffering it
    to disk;
  * the page sends a strict CSP with a nonce, `no-referrer` and `no-store`;
  * comments have a hidden field for bots, and comments and reactions together are capped at 1,000 a day;
  * every value is escaped;
  * uploads are the owner's only, behind sign-in and the CSRF check, in order, with a size limit per recording and
    in all (`ASSIMILIS_RECORDER_MAX_MB`, default 2048; `ASSIMILIS_RECORDER_TOTAL_MB`, default 20480).
* **Not here:**
  * the camera drawn into the file when only one window is recorded;
  * cursor effects;
  * a readable transcript;
  * own S3 storage;
  * teams;
  * notifications;
  * a developer API;
  * importing from Loom.
* **Checked:** the tests (11), then in the built-in browser on a scratch server running the real module, with a
  drawn test stream standing in for the screen picker, which needs a person. Speech to text and the model were
  stubs. What ran:
  * an Instant recording with Pause and Resume; it was fixed up by ffmpeg and played and seeked on its watch page;
  * a reaction and a comment through the page's forms;
  * trim and a cut in the card's player;
  * an MP4 export with crop, padding and a zoom, which the watch page then played at the cut length;
  * captions, and a title, summary and chapters;
  * a Studio draft, saved;
  * an annotated screenshot;
  * the password page.
* **Cap is AGPL-3.0, so none of its code is in this.** It is our own code, written from the idea (`NOTICE.md`).
* **Cap's MIT crates are in, as files** (2026-11-17): the `cap-camera*` and `scap-*` crates, Rust code for camera and
  screen capture, display and window lists, and camera background blur, in `components/cap/`
  (`components/cap/ASSIMILIS.md`). Nothing builds or runs them yet: there's no Rust toolchain on this Mac. They are
  for Assimilis Desktop's native capture later; the browser recorder above doesn't use them.

### Projects (OpenProject · assimilated)
* **What it is:** the planning layer, in the OpenProject card (`webui/api/world_projects.py`, `POST /api/world/projects`,
  and `PLUG_NATIVE.projects`). It is separate from the agents' kanban (`webui/api/kanban_bridge.py`), which stays the
  agents' own task queue and has no dates or links.
* **Projects and sub-projects**, each with its working weekdays, days off (holidays), an hour budget, an hourly rate
  and a currency.
* **Work packages:** task, feature, bug or milestone, with status, priority, who, start, length in working days, an
  estimate in hours, a version, a sprint, a parent, and notes.
* **Links and scheduling:**
  * "Starts after" links one package to another, with a lag in working days. A link that would make a loop is
    refused.
  * Every change and every link reschedules at once: a package that would start before what it follows has
    finished moves to the first working day it can start. Nothing moves earlier, and "Keep my dates" pins a package.
  * The critical path is worked out by the critical path method; each package's slack is in the state.
* **Views:**
  * **List**, with the critical path marked;
  * **Gantt**: bars by day, days off shaded, milestones as diamonds, link arrows and a today line;
  * **Team**: the planner, a band per person with their open work;
  * **Calendar**: a month;
  * **Board**: columns by status, for every package or one sprint;
  * **Sprints**: the backlog, "Add to sprint", and the burndown with its ideal line;
  * **Roadmap**: versions with their progress;
  * **Time**: log hours, a weekly timesheet per person, and hours and cost against the budget;
  * **All projects**: progress, late work, the next milestone, dates and hours for each project.
* **Export CSV** of a project's packages. A cell that looks like a formula is made text, so a spreadsheet won't run it.
* **For the agents:** the card's report lists the project's packages, their dates and which are critical.
* **Not here:** meetings, wikis and forums per project; attachments; notifications; members and roles per project;
  "blocks", "relates to" and "duplicates" links; cost types; PDF export; GitHub and GitLab links.
* **Checked:** the tests (14), then in the built-in browser on a scratch server running the real module with example
  data: every view, an edit that rescheduled two followers, a time entry in the timesheet, and the phone width (no
  sideways scroll; the Gantt scrolls inside its box).
* **OpenProject is GPL-3.0, so none of its code is in this.** It is our own code, written from the idea (`NOTICE.md`).

### Voice studio (VoiceStudio · assimilated)
* **What it is:** speech in the VoiceStudio card (`webui/api/world_voice.py`, `POST /api/world/voice`, raw upload
  pieces at `POST /api/world/voice/upload`, files at `GET /api/world/voice/file`, and `PLUG_NATIVE.voice`). It speaks
  with the server's Edge voices, the same engine as `/api/tts`, and transcribes with the recorder's speech-to-text.
* **Voices:** the gallery lists every Edge voice by language and gender, with search, a preview and starred
  favourites. **Voice profiles** keep a name, a voice, a speed and a pitch.
* **Stories:**
  * a script with `# Chapter` headings, `Name:` lines for each speaker, a mood at the start of a line
    (`(happy)`, `(whisper)`, …, which set speed and pitch) and pauses (`[pause]`, `[pause 2s]`, `[long pause]`,
    `[breath]`);
  * a profile for the narrator and one per speaker;
  * "Save and make it" renders it in the background: one file per chapter and the whole, and a render that resumes
    keeps the pieces already made (each piece is named by a hash of its voice, speed, pitch and words).
* **Transcribe & dub:**
  * upload an audio or video file in 4 MB pieces; it is cut into 15-second pieces with ffmpeg and transcribed, with
    the times;
  * edit the words, then download SRT or text;
  * **Dub it:** give a language and a voice. The model translates the numbered pieces (a reply that doesn't line up
    is refused rather than misplaced), the voice says each piece at its time, and a video comes back with the new
    sound, plus its SRT.
* **Export:** MP3 or 16-, 24- or 32-bit WAV, with "Even out the loudness" (ffmpeg `loudnorm`).
* **Workflows** (second pass, 2026-11-17):
  * a workflow is up to 8 saved steps: say it with a voice, translate, write down the words, clean up (ffmpeg
    high-pass, low-pass and `afftdn` noise reduction), even out the loudness, and save as MP3 or 16-, 24- or 32-bit
    WAV;
  * a step must take what the one before gives (sound or words). The card warns while you edit, and the server
    refuses the save;
  * a run takes up to 50 inputs: sound files from the library ("Add sound files to use" keeps an upload as a sound
    file), each sound a run made (so one workflow's results can go through another), or lines of words;
  * each input makes its own output (`out-01.wav`, or text and SRT when the last step writes words). One failed
    input never stops the rest, and the run names the ones that stopped. Cancel stops between steps;
  * runs are in the library with "Run again".
* **Speech for other tools:**
  * on the Voices tab, "Use these voices from other tools" makes speech keys (the owner only). A key is shown once,
    kept only as a SHA-256 with its first 9 characters, and can be deleted;
  * `POST /assimilis-speech/v1/audio/speech` takes OpenAI's request: `input` (4,096 characters at most), `voice` (a
    profile's name, an Edge voice, or one of OpenAI's names, mapped to Edge voices), `response_format` mp3 or wav,
    and `speed` 0.25 to 4. MP3 streams a sentence group at a time. `GET /assimilis-speech/v1/audio/voices` lists the
    voices. Both need `Authorization: Bearer aspk_…` (`webui/api/world_speech_api.py`);
  * nginx sends those two paths to the app's `/api/public/speech/v1/audio/…` with no cookies and no owner header,
    limited to 60 a minute for each address; the app allows 20 a minute for each key;
  * `webui/scripts/assimilis_speech_mcp.py` is an MCP server (stdio, standard library only) with `speak` and
    `list_voices`. It runs on the agent's computer with `ASSIMILIS_SPEECH_URL` and `ASSIMILIS_SPEECH_KEY` set in
    the agent's settings, sends the key only over https (or http to localhost), and saves each sound in
    `~/Assimilis/speech`.
* **Library:** every story, transcript, dub, sound file and workflow run, to reopen, make again or delete. One worker
  runs them in order; Cancel keeps what was made.
* **Labelled:** every file it makes has "AI-generated speech (Assimilis)" in its metadata. No voice is copied from a
  recording.
* **Needs:** `edge-tts` for speech (optional in `requirements.txt`; without it the card says so and transcripts
  still work) and ffmpeg for transcripts, dubs and WAV export (as the recorder does).
* **Not here:** voice cloning and voice design, local speech models, diarization, separating a voice from music,
  laughter and sighs, watch folders. All but watch folders need a local model.
* **Checked:** the tests (9), then in the built-in browser on a scratch server running the real module, with
  ffmpeg tones in place of Edge (edge-tts isn't installed on this Mac): profiles and favourites, a two-chapter story
  with two voices (three players and a 24-bit WAV export), a video upload, its transcript and SRT, a French dub
  with the dubbed video playing, the library, and the phone width (no sideways scroll). Edge's own voices were
  not heard here.
  * Second pass: the tests (22 with the first pass's), then the same kind of scratch server, now also running the
    real speech API route:
    * a "Translate to French, say it, save as WAV 16" workflow on three lines made three 16-bit WAVs (checked with
      ffprobe);
    * a mismatched step showed the warning, and the save was refused;
    * an upload kept as a sound file, then "Clean up, even out, save as WAV 24" on it and on the first run;
    * a key shown once and deleted (it was never in the page's saved state);
    * curl: 401 without a key, the voice list, a chunked MP3 and a WAV, and OpenAI's error shape for an unknown
      voice;
    * the MCP script against that route: `speak` saved an MP3 and `list_voices` answered;
    * at 375 px, no sideways scroll.
  * Not checked: the nginx location on the VPS (VPS step 71 says how), and a real agent using the MCP tool.
* **VoiceStudio is AGPL-3.0, so none of its code is in this.** It is our own code, written from the idea
  (`NOTICE.md`).

### Workspace (AppFlowy · assimilated)
* **What it is:** pages and databases in the AppFlowy card (`webui/api/world_workspace.py`, `POST /api/world/workspace`,
  and `PLUG_NATIVE.workspace`). Everything is a page: a page of blocks, a database, or a database's row (a row is a
  page whose parent is its database). They are saved on the server in `assimilis-workspace.json` in the state folder.
* **Pages:**
  * a tree in the sidebar with pages inside pages; drag to nest or reorder; an icon and a title each;
  * blocks: headings 1–3, text, bullet, numbered and to-do lists, quote, callout, toggle, code, maths (KaTeX), a
    diagram (a code block in the `mermaid` language), divider, image by address, a sub-page and an inline database;
  * add blocks with the + beside a block, or type `prompt(todo)`, `prompt(h2)`, `prompt(table)`, `prompt(page)`…
    and Enter (AGENTS.md: never slash commands); `#`, `-`, `1.`, `[]` and `>` at the start of a line also work;
  * `**bold**`, `*italic*`, `__underline__`, `~~strike~~`, `` `code` `` and `[links](https://…)`; `@` links a page,
    and the linked page lists "Linked from".
* **Databases:** properties of type text, number, date, select, multi-select, checkbox, URL, checklist, relation,
  created and edited time. Views: grid, board (grouped by a select, multi-select or checkbox), calendar (by a date)
  and list, each with its own filters, sorts, shown columns, widths and footer calculations. Drag rows, cards and
  calendar entries. Open a row as its own page: its properties above its own blocks.
* **Comments** on a page or one block, with reactions; **history** (a snapshot when you come back to edit after two
  minutes, 30 kept); **trash** for 30 days; **templates** (four built in, and Save as template); **search** across
  titles, blocks and row cells.
* **Import and export:** Markdown pages and CSV databases both ways (a CSV's types are guessed; cells that start like
  a formula are escaped on export), and Print / PDF through the browser.
* **AI (the World's model):** on a block, summarise, continue, improve, shorter, longer, fix or translate; on a
  column, fill the empty cells (20 rows a press; a select only takes an option it already has).
* **Not here:** live co-editing of one page, per-page permissions, publishing a page to the web (it needs a public
  route and an nginx change), an offline copy of the workspace, and the native mobile apps.
* **Checked:** the tests (10), then in the built-in browser on a scratch server running the real module with a stub
  model: a template page, typing with `prompt(todo)`, Markdown shortcuts and an @ link, a sub-page and an inline
  database, the project tracker's board (drag to Done), grid (count, a filter, a sort, a new multi-select property,
  AI fill), calendar (drag to a day) and a new list view, a row page, a comment with a reaction, search, trash and
  restore, Markdown and CSV import and export, history, a diagram and a maths block, Print (the print dialog opened),
  and the phone width (no sideways scroll; the page tree folds behind ☰ Pages).
* **AppFlowy is AGPL-3.0, so none of its code is in this.** It is our own code, written from the idea (`NOTICE.md`).

### Dictation (OpenWhispr · assimilated)
* **What it is:** the OpenWhispr card (`webui/api/world_dictation.py`, `POST /api/world/dictation`, and
  `PLUG_NATIVE.dictation`) and Assimilis Desktop's voice typing, which now sends what it heard through the World
  before typing it. Saved on the server in `assimilis-dictation.json` in the state folder.
* **The card:**
  * **Try it:** type what was said and the app, pick a mode, and see what would be typed. Tries are not counted.
  * **Settings:** clean up (on); **Tone & Style**, OpenWhispr's own: for personal messages, work messages, emails and
    other apps, pick the example that sounds most like you (its sample texts); the language Left Shift translates
    into; editing a selection (off); and keeping the words in the history (off).
  * **Dictionary:** a word and what the speech model hears instead; import a text or CSV list, export it. Everyone on
    the World shares it.
  * **Apps:** your own tone for an app (as said, personal, work, email, chat, notes), matched against the app's name;
    it wins over the kind of app.
  * **History:** search, copy, delete, clear, forget the words. Counts are always kept; the words only when asked.
    With the words kept, **Fix the words** takes how it should have read, and OpenWhispr's correction learner offers
    the words the speech model got wrong for the dictionary (the Try-it answer has the same button).
  * **Insights:** dictations, words, minutes spoken, words a minute, minutes saved against typing, by app and by day.
* **On the desktop** (`components/assimilis-desktop/main.js` `voiceTypeIt`, `lib/dictate.js`, `lib/talk.js`):
  * the World's settings are fetched when its window loads and after each dictation;
  * Left Shift held with the talk keys translates (only when a language is set; otherwise Left Shift is any key);
  * with editing on, a marker copy reads the selection, and the edited text is pasted over it;
  * the kind of app comes from OpenWhispr's classifier file, run as it is (`lib/openwhispr/toneAppCategories.js`),
    on the app's name, bundle id and window title; only the kind goes to the World;
  * the World's answer is typed with the same paste-at-the-cursor as before. If the World can't help, plain typing
    types the words as heard; a translation or an edit types nothing;
  * without a World (the brain on this computer) voice typing works as it did.
* **Safety:** OpenWhispr's prompts: the cleanup prompt says the speaker is never talking to the model and puts the
  words in `<transcript>` tags; a selection edit comes back as one checked JSON object; an answer much longer than
  what was said, or one that repeats the transcript, is not typed. The desktop's own log keeps the mode and a count, never the
  words.
* **Not here:** local speech models with a picker, meeting transcription with speakers, a hotkey you record
  yourself, and feeding the dictionary to the speech model as hotwords (it corrects the text after).
* **Checked:** the World tests (6), the desktop's node tests (105, with the new `dictate.test.js` and the translate
  key in `talk.test.js`), and in the built-in browser on a scratch server running the real module with a stub model:
  Try it in each mode, an app style, settings, a dictionary word and an imported list, `dictationPolish` the way the
  desktop calls it, history with search, delete and forget the words, insights, and the phone width (no sideways
  scroll). Not run: Assimilis Desktop itself in Electron, typing into a real app, and the real model.
* **OpenWhispr is MIT, and its code is in** (2026-11-17, commit `1611a290440c`): the paste-at-the-cursor code
  (`lib/voicetype.js`), the classifier (run as it is in the desktop), and the prompts, Tone & Style, output checks,
  translate chain, selection editing and correction learner (`webui/api/openwhispr/`, ported file by file from the
  originals kept in `upstream/`; `webui/tests/test_openwhispr_port.py` runs both on the same inputs). See `NOTICE.md`.

### The help desk (Chatwoot · assimilated)
* **What it is:** the Chatwoot card (`"native": "helpdesk"`, `PLUG_NATIVE.helpdesk`) and the help desk in the
  Communication object's inbox. The data lives in the hub (`organelle/channels/wahgwan/hub/helpdesk.py`, one route
  `POST /assimilis-api/v1/wahgwan/helpdesk` with an `op`), so the owner and their staff share it. Five new hub tables
  are made when the hub starts.
* **The card** (the owner sets it up; staff see the saved replies only):
  * **Reports:** 7, 30 or 90 days. Conversations, new customers, messages in, replies by the AI and by people, taken
    over, given back, waiting now, median first reply and time to give back; by person, label, channel and day, in
    the business's time zone. **CSV** downloads it.
  * **Labels** with colours, **Saved replies** (`{name}` becomes the customer's name), **Attributes** (text, number,
    date, list, checkbox).
  * **Hours:** a week in the business's time zone, up to three spans a day, and an away message with `{opens}` and
    `{ref}`. While closed, a customer waiting for a person gets the away message instead of the holding message. The
    AI still answers.
  * **Rules:** on each customer message (WhatsApp and the web chat). When words, channels, a first message or closed
    hours match, they add labels, fill attributes and leave a note that tells people. They never reply, assign or
    pause the AI, and a broken rule never loses the message.
* **In the inbox:** labels on the open conversation and a dot on each row, a chip per label to filter, filters by
  channel and attribute, **Details** for the attributes, **Private notes** with **@ Tell…** (only people who can see
  the conversation), **Saved reply…** in the reply box, each person's own **Views…**, the hours badge, and **@ n**
  for the notes that told you.
* **For staff:** the Communication object is the owner's. Staff see **Notes for you** and the open conversation's
  **Team notes** (add one, tell someone) on the Wha Gwan page's team panel (`webui/deployment/wahgwan.js`).
* **Deleting a customer** (and the retention purge) deletes their labels, attributes, notes and mentions too.
* **Not here:** CSAT surveys, teams, auto-assignment, macros, the web chat bubble showing away or online, a
  pre-chat form, and saved replies in the Wha Gwan staff reply box.
* **Checked:** the hub's help desk tests (10), the control plane's route test, the World tests, and in the built-in
  browser on a scratch server running the real hub behind the real control-plane routing, with sample customers:
  every card tab saving (with the errors for bad hours and a rule that does nothing), the report and CSV, labels,
  details, a note telling Pat, saved replies, a saved view, Pat's **Notes for you** and a note back on the Wha Gwan
  page, and the phone width (no sideways scroll). Not run: a live WhatsApp number and the VPS.
* **The chat bubble on a business's website is Chatwoot's own** (2026-11-17). **Website code** on a web chat
  Communication object copies Chatwoot's embed code (its `app/models/channel/web_widget.rb`). That loads Chatwoot's
  website SDK, unchanged, from this server (`/assimilis-api/v1/wahgwan/webchat/sdk/…`, made from
  `components/chatwoot/` by `webui/scripts/gen_chatwoot.mjs`). The SDK draws Chatwoot's bubble and window, keeps the
  visitor in its `cw_conversation` cookie, and takes Chatwoot's calls on the site (`window.$chatwoot.setUser`,
  `toggle`, `setColorScheme`, …).
  * Inside the window is our own page (`controlplane/webchat_frame.js`, `.css`), because Chatwoot's widget there is
    a Vue app this server can't build. It speaks the SDK's messages and uses Chatwoot's widget words. Messages go to
    the same visitor routes as before, so they land in the same inbox with the same rules, holds and handoffs.
  * Only the websites on the account's allowed list may show the window; with no list, any site may, as before.
  * What the SDK's other calls do here: `setUser` passes the name; `setLabel`, custom attributes, locale and
    `popoutChatWindow` do nothing (no popout).
  * Sites that pasted the old code keep working: `webchat_widget.js` is still served.
  * **Checked:** `controlplane/tests/test_webchat_chatwoot.py` (11, with Chatwoot's own 67 tests for those files),
    the web chat API tests, and in the built-in browser on a sample shop page with the World's code, against a scratch
    server running the real control plane: the bubble, the window, sending, the owner's reply, the unread dot while
    closed, the visitor coming back after a reload, `setUser`'s name reaching the inbox, dark mode, and the phone
    width (full screen, the close button, no sideways scroll). Not run: the VPS behind nginx.
* **Chatwoot is MIT except `enterprise/`.** Its website SDK is copied in and runs as it is; the help desk is our own
  code, written from its feature list; nothing from `enterprise/` (`NOTICE.md`).

## Health checks

- The owner says where each plugin runs, on the plugin's card. The address is saved in
  `<STATE_DIR>/assimilis-plugins.json`.
- A check asks that address, and only that address, for the plugin's health page.
  - Any answer below 500 means up. A redirect counts as an answer, and it is never followed.
  - Assimilis reads at most 2 KB of the answer, and never passes it on.
- Results are kept for 15 seconds. Check now asks again.
- A plugin with no address to check (a desktop app, a command-line tool, an MCP server) shows why.

## Who may use each plugin

- The owner ticks the tiers on each plugin's card. Until then, only admins may use it.
- A member is told only the plugins their tier may use. The World refuses to add the others, and the + menu leaves
  them out.
- A member with no position, or with a role that can't be read, gets none.
- **Strix** is the owner's alone, and only against systems the owner runs.
- Every change is in the business audit log (`plugin.allow`).

## The plugin gate

On the hosted World, a plugin runs on the server's own loopback, where no browser can reach it. Its GUI is reached
through the gate at `/assimilis-plugins/<id>/` instead, and only by people the owner allows.

- **How it decides.** nginx asks the accounts service `GET /v1/business/plugins/<id>/access` (`auth_request`) before
  every request.
  - `200` means this person may use the plugin, so nginx passes the request on.
  - `403` means they may not. An unknown plugin is a `403` too, never a `404`, so nginx refuses rather than fails.
  - Someone not signed in is sent to the sign-in page.
- **What the plugin gets.** Only the request. Assimilis's cookies, the `Authorization` header and the owner header are
  removed, and any cookie the plugin tries to set is dropped.
- **Why the sandbox.** Through the gate a plugin page shares Assimilis's address, so its scripts could otherwise call
  the Assimilis API as the person signed in.
  - The gate sends `Content-Security-Policy: sandbox` without `allow-same-origin`, so the page runs in an opaque
    origin. The accounts API refuses those, because it checks `Origin` on every change.
  - The World's Full view frame leaves out `allow-same-origin` for gated plugins as well.
  - A plugin that needs its own sign-in or its own cookies won't work through the gate. It needs a subdomain of its
    own; that is Shakir's call.
- **Where the World sends Full view.** When the World is hosted and the plugin's address is on loopback, Full view and
  Own window open `/assimilis-plugins/<id>/<gui>`. On the desktop, they open the plugin's address directly.
- **Turning it on (the server).** Include the gate inside the `elevedenbot.tech` server block, above
  `location /assimilis/`, then check and reload:

  ```nginx
  include /opt/assimilis/webui/deployment/assimilis-plugin-gate/nginx-plugin-gate.conf;
  ```

  ```bash
  sudo nginx -t && sudo systemctl reload nginx
  ```

- **Adding a hosted plugin.** Copy the Roamies block in `nginx-plugin-gate.conf`, then change the id and the loopback
  port. The id must be in the catalog; `tests/test_plugin_gate.py` checks that each block is gated and matches it.

## The Assimilis plugin protocol

A plugin we change to fit Assimilis (Roamies first) speaks this small protocol on its own address, loopback by default:

| Request | Answer |
|---|---|
| `GET /assimilis/health` | `200` with `{"ok": true, "name": "...", "version": "..."}` |
| `POST /assimilis/run` with `{"port": "in", "input": "<text>"}` | `200` with `{"output": "<text>"}` |
| `GET /assimilis/panel` | The plugin's full GUI, for Full view |

- When the object runs, the text on its IN port goes to `/assimilis/run`, and the answer goes out of OUT.
- Answers are at most 64 KB, and a run waits up to 30 seconds.
- Plugins that don't speak the protocol are checked by asking for their own page. Running one only checks it again.

Roamies' default address is `http://127.0.0.1:47811`. The fork (`wearecyberrock/Roamies`) needs this protocol added
to its sidecar before its object can do more than show that it isn't running.

## Adding a plugin

1. Read the repo's LICENSE file. AGPL or GPL means `"comes_in": "plugin"`; MIT or Apache means `"comes_in": "code"`.
2. Add an entry to the catalog. Give it an `id`, a `software` name and the matching `name` "<software> · assimilated".
   Fill in `repo`, `licence`, `connect` (`protocol`, `url`, `health`, `gui`, `hint`) and `does`.
3. Run `tests/test_plugin_objects.py`. It checks the licence rules and the names.
