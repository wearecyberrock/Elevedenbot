# Assimilis VIP master plan and resource repos (Shakir, 2026-11-15)

**Why this file exists:** Shakir sent this plan, with its list of resource repos, on 2026-11-15. It was never saved in
the repo, so the DAOP plan showed only a few of the repos. It is saved here **word for word** (at the bottom), with a
table of every repo so no agent has to search for them.

**For Darnell's Claude and every agent:** these are the resources to pull from for every DAOP phase
(`plans/pending/2026-11-16-DAOP-PLAN.md`). Follow the licence rules in `AGENTS.md` section 7.

## Shakir's licence rule (2026-11-16, his words)
> if it open source but using it will cause assimlis to be oprnsource change it and use it make it a plugin for
> assimlis ad assimils branding and such just that as a plugin it can be remove from the base code / remove plugin
> object. the plugin object will work exactly as it is just that its made for assimilis

- If a licence would make Assimilis open source (AGPL, GPL): **change it and use it as an Assimilis plugin**, with
  Assimilis branding. It works exactly as the original does, and the plugin object can be removed from the base.
- Code with **no licence** is used, as a plugin (`AGENTS.md` section 7).
- MIT and Apache-2.0 code does not make Assimilis open source. Keep its copyright notice and licence file.

## The repos
Licences were read from each repo's own licence file on 2026-11-16 (default branch).

| Repo | What Shakir listed it for | Licence | How it comes in | In Assimilis now |
|---|---|---|---|---|
| [wearecyberrock/agent-os](https://github.com/wearecyberrock/agent-os) | The VIP / agent OS this plan is for | Ours (no licence file) | Ours | The DAOP plan points to it |
| [wearecyberrock/all-agents-in-one](https://github.com/wearecyberrock/all-agents-in-one) | The agent GUI for the **Main Object** | MIT | Direct or plugin | Ideas only, in the Main Object (DAOP Phase 2) |
| [wearecyberrock/astryx](https://github.com/wearecyberrock/astryx) | Resource | MIT | Direct or plugin | Not yet |
| [wearecyberrock/parallax](https://github.com/wearecyberrock/parallax) | Resource | MIT | Direct or plugin | Not yet |
| [wearecyberrock/nod](https://github.com/wearecyberrock/nod) | Resource | Apache-2.0 | Direct or plugin | Not yet |
| [wearecyberrock/private-agent](https://github.com/wearecyberrock/private-agent) | Resource (a Flutter app) | Ours (no licence file) | Ours | Not yet |
| [go.viralmethod.net/repos](https://go.viralmethod.net/repos) | A page of repos (not a repo) | - | Read it for more resources | Not yet |
| [wide-trace/open-higgsfield](https://github.com/wide-trace/open-higgsfield) | AI video (replaces Higgsfield) | **No licence file** | Plugin | Not yet |
| [debpalash/VoiceStudio](https://github.com/debpalash/VoiceStudio) | Local AI voice (replaces ElevenLabs) | **AGPL-3.0** | **Plugin only** | A Hermes plugin-catalog entry (`ElevEden Platform/eden-agent/plugin-catalog/voicestudio.yaml`) |
| [duckduckdeploy/openseo](https://github.com/duckduckdeploy/openseo) | Rank tracking, backlinks, audits (replaces Semrush) | MIT | Direct or plugin | Checked in Phase 4 slice 2, not taken in |
| [AppFlowy-IO/AppFlowy](https://github.com/AppFlowy-IO/AppFlowy) | Workspace with local AI (replaces Notion) | **AGPL-3.0** | **Plugin only** | Not yet |
| [OpenWhispr/openwhispr](https://github.com/OpenWhispr/openwhispr) | Voice typing online and offline (replaces Wispr Flow) | MIT | Direct or plugin | Not yet |
| [opf/openproject](https://github.com/opf/openproject) | Tasks and projects (replaces Asana) | **GPL-3.0** | **Plugin only** | Not yet |
| [calcom/cal.com](https://github.com/calcom/cal.com) | Scheduling links with Google Calendar (replaces Calendly) | MIT (check any enterprise folder's own licence) | Direct or plugin | Not yet |
| [calcom/cal.diy](https://github.com/calcom/cal.diy) | The do-it-yourself Cal.com | MIT | Direct or plugin | Not yet |
| [chatwoot/chatwoot](https://github.com/chatwoot/chatwoot) | One inbox for customer messages (replaces Intercom) | MIT, except `enterprise/` (its own licence) | Direct or plugin, without `enterprise/` | Not yet |
| [CapSoftware/Cap](https://github.com/CapSoftware/Cap) | Screen and webcam recording (replaces Loom) | MIT | Direct or plugin | Not yet |
| [lfnovo/open-notebook](https://github.com/lfnovo/open-notebook) | Self-hosted NotebookLM | MIT | Direct or plugin | Not yet |
| [petergyang/no-ai-slop](https://github.com/petergyang/no-ai-slop) | Skill: removes AI-writing tells | MIT | Skill | **In** (Phase 4 slice 2, the writing agents) |
| [ayghri/i-have-adhd](https://github.com/ayghri/i-have-adhd) | Skill: short, answer-first replies | MIT | Skill | **In** (Phase 4 slice 2, "Action-first answers") |
| [every-app/open-seo](https://github.com/every-app/open-seo) | SEO suite (replaces Ahrefs) | MIT | Direct or plugin | Checked in Phase 4 slice 2, not taken in |
| [virgiliojr94/book-to-skill](https://github.com/virgiliojr94/book-to-skill) | Books to agent skills | MIT | Skill | Checked in Phase 4 slice 2, not taken in |
| [diegosouzapw/OmniRoute](https://github.com/diegosouzapw/OmniRoute) | One API endpoint across AI providers, with fallbacks and spend limits | MIT | Direct or plugin | Not yet |
| [MadsLorentzen/ai-job-search](https://github.com/MadsLorentzen/ai-job-search) | CV and job-posting tool | MIT | Direct or plugin | Not yet (Phase 4 slice 2 checked a different repo with the same name, `ai-job-search-dev/ai-job-search`) |
| [usestrix/strix](https://github.com/usestrix/strix) | Penetration-testing agents for your own apps | Apache-2.0 | Direct or plugin | Not yet |
| [Anil-matcha/Open-Generative-AI](https://github.com/Anil-matcha/Open-Generative-AI) | A studio for image and video models | MIT | Direct or plugin | Not yet |

Shakir's answer on the skills (2026-11-16): "use the skills they are verified", each as an Assimilis skill used
actively like any other skill.

## Shakir's decisions (2026-11-16): add everything
> everything should be added cause everything is already tested the most is that some opensource will make my code
> opensorce in that case they are plugins that work perfectly and nativly in assimlis as plugin objects but can be
> remove or added.

1. **Every repo in the table above is added to Assimilis.**
2. Code whose licence would make Assimilis open source (AppFlowy, VoiceStudio, OpenProject) comes in as **plugin
   objects**. They work perfectly and natively in Assimilis, and they can be removed or added.
3. **Book to Skill:** add it.
4. **Open SEO (`every-app/open-seo`) vs OpenSEO (`duckduckdeploy/openseo`):** choose the best one and add it.
5. **AI Job Search:** add it (`MadsLorentzen/ai-job-search`, the repo Shakir listed).
6. **"Grok Bot" means `wearecyberrock/all-agents-in-one`.** That is what the Main Object dashboard should be. The
   Main Object already exists, so remake it in that dashboard's style, changed to fit Assimilis and the data
   Assimilis provides.
7. **Assimilis is not server-only software. It is mainly desktop.** Build for the desktop app first; the server is
   optional.

## Shakir's overall instruction (2026-11-16)
> REVERSE ENGINERR, TRANFOMR INTO PLUGIN OR CODE IT IN, FILTER WHAT IS NOT NESSARTY, COMPLETE ROMAIES FIRST.

For every repo: **reverse engineer it**, then **transform it into a plugin or code it in**, and **filter out what is
not necessary**. **Complete Roamies first** (the Roamies exception in `AGENTS.md` section 7: our fork
`wearecyberrock/Roamies`).

---

## Shakir's original message (word for word)

final update for USER WHO WANT ASSIMLIS VIP (https://github.com/wearecyberrock/agent-os.git)


Asimilis AI Platform Strategy and Master Plan
1. Executive Summary & Vision
Asimilis represents a transformative shift in AI platform design, engineered specifically to empower the Caribbean region with native, hyper-efficient AI agent infrastructure. Positioning itself as a sovereign competitor to monolithic AI offerings like ChatGPT and Claude, Asimilis introduces a paradigm where software is commoditized and automatically generated.

Rather than restricting users to traditional linear text chat boxes, Asimilis provides a spatial, visual "digital world"—the Simulacrum Canvas—where software components, autonomous agents, and data streams exist as modular, interconnected objects. By solving the core hardware, financial, and token-cost bottlenecks through shared regional infrastructure and local hardware distribution, Asimilis establishes an unbeatable economic and operational advantage across academia, enterprise, and government sectors.


2. Platform Architecture: The Simulacrum Canvas
The Simulacrum Canvas functions as an infinite digital canvas environment where users and AI agents collaborate visually. Software development is reimagined as object orchestration.

Software Blocks & Objects: In the Asimilis architecture, custom software application features are treated as discrete software objects. An object can represent a WhatsApp automation workflow, an API connector (MCP/Model Context Protocol), a video editing suite, algorithmic trading tools, or specialized databases.
Visual Diagramming & Node Linkage: Objects possess visual inputs and outputs connected via dynamic pipelines. This visual diagramming structure demystifies complex system architectures, enabling non-technical stakeholders—from university students to local business owners—to visualize, build, and adapt enterprise-grade software.
Canvas-within-Canvas (Nested Spatial Structures): Complex multi-agent sub-systems can be encapsulated into single canvas objects, creating nested layers of operational logic and scalable workspace management.
Human-Centric Output Interfaces: Output visualizations are deliberately restricted to hyper-efficient structural formats—text blocks, interactive graphs, data charts, and dynamic numerical dashboards—maximizing clarity while optimizing canvas performance.


3. Specialized Processing & Neural Engine Units
To guarantee peak performance, adaptability, and cost efficiency, Asimilis divides core operations among specialized digital processing engines:

Engine Unit
Core Functionality & Purpose
PPU (Prompt Processing Unit)
Manages prompt execution, context routing, data connection pipelines, and specific instruction logic across all active canvas objects.
TPU (Token Processing Unit)
Optimizes token usage across model calls, executing prompt compression, redundant token elimination, and dynamic context caching.
MPU (Management Processing Unit)
Handles system-wide resource allocation, computational balancing, canvas state persistence, and memory bandwidth optimization.
Assimilating Engine
Autonomously updates platform logic, learns from user workflows, assimilates new software patterns, and continuously improves defensive capabilities to prevent third-party cloning.



Scan assimilis repo and unerstand it archetecture and purpose.

make a plan to improve it

it should be able to run on vps, desktop mac and windows and on phone.
full agent automatic work flow

assimlis is an agent to automate big copperation and small busniess and single bussiness personal owner

see the weekness it has and use the resources bellow to turn it into bussness agent.
with skills specificall and personality for bussness centerd development.
its a sales man, marketer, accountant,IT professional, and security,and every bussiness position as a role and able to use multipe agents and run and can use any ai model both cloude, locally, it uniqie interface the assimlis world is use by both human and agent to create and visualize the system in an interactive and visualal way to get and understand of what is happening with a simple chat assimilis can control the canvas to make templates for anly busness model equiped with speiclize agents, connection, mcp,api or the open source version of each. 

the tpu,mpu and ppu need upgrades to actruall be able to hand multipe users eg a way to use assimlis as a bussiness owener is to have it a vps or personal computer and your staff each having a account on it so 1 assimlis multipe account and each staff can do whatever they want make custom template  or use a existing tempalte for the job role, assimlis uses object which or software inbeded in the canvas and also external software eg blender mcp or software that is on the user computer it can use and show it as a external icon on the canvas.

each system should be able to handle load the communication object should be able to hand multiple connection whatsapp api, gmail and more, the planning and all . its not just a agent os its a interprise managment agent system.

1 assimlis multyle account multiple users template that are connection of object , objects that or software black of code and anything the ai need. 

Very important i realise that the learning curve for assimlis is high so we go need a main object which is a main dashboard at the center of the canvas name main object: use one of exisiting AGENT GUI https://github.com/wearecyberrock/all-agents-in-one.git


easy setup the setup object is a questionaire that users use so assimlis can undertand your bussness, 

roles multiple account mean you have different roles base on the account roles the CEO give to that account  a staff cant use all the token pool or ask for hire level data or permsion.  the account system can use the canvas where each person have a canvas with a main object as always and the CEO canvas cant be asscess or is unseen.   SOC AGENT AND OTHER SECURITY ALSO HELP MAINTAIN AND SYSTEM CHECK FOR SECURITY

THE ASSIMILIS ENGINE ALSO HELP IN ADDING NEW SOFTWARE EVOVLING KEEPING UP WITH NEW AI TECHNOLOGIES AND RESEARCH TO ADD TO ITSELF.


















below are resoruces to pull from and input into assimilis current system and works to there full potential.
(


https://github.com/wearecyberrock/astryx.git  

 https://github.com/wearecyberrock/parallax.git

https://go.viralmethod.net/repos

https://github.com/wearecyberrock/nod.git

https://github.com/wearecyberrock/private-agent.git


https://github.com/wearecyberrock/all-agents-in-one.git

master

### Nine Free Swaps for Paid Apps

* **[Open Higgsfield](https://github.com/wide-trace/open-higgsfield):** Replaces *Higgsfield* for generating AI videos.
* **[Voice Studio](https://github.com/debpalash/VoiceStudio):** Replaces *ElevenLabs* by running AI voice generation locally on your computer.
* **[OpenSEO](https://github.com/duckduckdeploy/openseo):** Replaces *Semrush* for rank tracking, backlinks, and site audits.
* **[AppFlowy](https://github.com/AppFlowy-IO/AppFlowy):** Replaces *Notion* with a subscription-free workspace capable of running local AI models.
* **[OpenWhispr](https://github.com/OpenWhispr/openwhispr):** Replaces *Wispr Flow* for online and offline voice typing across almost any app.
* **[OpenProject](https://github.com/opf/openproject):** Replaces *Asana* for task and project management.
* **[Cal.com](https://github.com/calcom/cal.com):** Replaces *Calendly* by providing scheduling links that integrate with Google Calendar.
* **[Chatwoot](https://github.com/chatwoot/chatwoot):** Replaces *Intercom* by centralizing customer messages into a single inbox.
* **[Cap](https://github.com/CapSoftware/Cap):** Replaces *Loom* for recording both your screen and webcam.

---

### Nine More Free Tools (Repositories & Agent Skills)

* **[Open Notebook](https://github.com/lfnovo/open-notebook):** A self-hosted, Docker-based alternative to NotebookLM that lets you chat over, take notes on, or generate podcasts from links, PDFs, EPUBs, Office files, YouTube videos, audio, and text locally.
* **[No AI Slop](https://github.com/petergyang/no-ai-slop):** An agent skill that removes over 20 common patterns and tells of AI writing while preserving your voice and reporting what it changed.
* **[I Have ADHD](https://github.com/ayghri/i-have-adhd):** A coding agent instruction set that forces concise, answer-first responses with numbered steps, terminal commands up front, and zero filler.
* **[OpenSEO](https://github.com/every-app/open-seo):** An open-source SEO suite (alternative to *Ahrefs*) covering site audits, competitor analysis, content optimization, local SEO, keyword research, rank tracking, and backlinks.
* **[Book to Skill](https://github.com/virgiliojr94/book-to-skill):** Converts technical books (PDF, EPUB, DOCX, HTML, Markdown, TXT, MOBI) chapter-by-chapter into structured frameworks, decision rules, mental models, and anti-patterns for coding agents.
* **[Omni Route](https://github.com/diegosouzapw/OmniRoute):** A unified API endpoint for coding tools (Claude Code, Codex, Cursor, Cline, Copilot) that routes tasks across providers, handles quota fallbacks automatically, and enforces per-request spend limits.
* **[AI Job Search](https://github.com/MadsLorentzen/ai-job-search):** A local tool that evaluates job postings against your CV, tailors your CV and cover letter, and helps you prepare for interviews.
* **[Strix](https://github.com/usestrix/strix):** Autonomous penetration-testing agents equipped with an intercepting proxy, browser exploitation, shell access, and recon tools to probe your own applications and verify vulnerabilities with working exploits.
* **[Open Generative AI](https://github.com/Anil-matcha/Open-Generative-AI):** A self-hosted, unfiltered studio interface aggregating hundreds of image and video generation models (including Flux, Kling, Sora, Veo, Seedream, Nano Banana, and Wan) behind one screen.

master

Here are the explicit repository URLs listed on the page:

* **Open Notebook:** [github.com/lfnovo/open-notebook](https://github.com/lfnovo/open-notebook)
* **No AI Slop:** [github.com/petergyang/no-ai-slop](https://github.com/petergyang/no-ai-slop)
* **I Have ADHD:** [github.com/ayghri/i-have-adhd](https://github.com/ayghri/i-have-adhd)
* **OpenSEO:** [github.com/every-app/open-seo](https://github.com/every-app/open-seo)
* **Book to Skill:** [github.com/virgiliojr94/book-to-skill](https://github.com/virgiliojr94/book-to-skill)
* **Omni Route:** [github.com/diegosouzapw/OmniRoute](https://github.com/diegosouzapw/OmniRoute)
* **AI Job Search:** [github.com/MadsLorentzen/ai-job-search](https://github.com/MadsLorentzen/ai-job-search)
* **Strix:** [github.com/usestrix/strix](https://github.com/usestrix/strix)
* **Open Generative AI:** [github.com/Anil-matcha/Open-Generative-AI](https://github.com/Anil-matcha/Open-Generative-AI)

https://github.com/wide-trace/open-higgsfield

https://github.com/debpalash/VoiceStudio.git

https://github.com/AppFlowy-IO/AppFlowy.git

https://github.com/duckduckdeploy/openseo.git

https://github.com/OpenWhispr/openwhispr.git

https://github.com/opf/openproject.git

https://github.com/calcom/cal.diy.git

https://github.com/chatwoot/chatwoot.git

https://github.com/wearecyberrock/all-agents-in-one.git

https://github.com/CapSoftware/Cap.git

1)AFTER FUNCTIONALITY IS GET

2)A SUPER MEMORY SYSTEM THAT CAN HANDLE ALL THE DATA IN ONE PLACE CONNECTED TO GOOGLE DRIVE LOCALL, VPS ANYTHING THAT STORESD DATA IS STORED HERE.

3) MAKE MORE EFFIECENT AND IMPROVE AND FIX

4) EASY SETUP - SETUP TEMPLATE- MODEL SELECTION SUBSRCIPTION OAUTE SETUP FOR GOOGLE, CHATGPT, CLAUDE, DEEPSEEK, COMMUNICATION, MCO, API, NEEDS , BUSINES TYPE , PERSONAL INFO, COMPOSSIE, EMAIL, A FULL FORM  FOR INSTANT AND EASY SETUP FOR EVERYONE, easy perimsion allow all, allow some, block, shut down



 5) iMPROVE GUI, NAVIGATION AND PRESENTATION, COOL ai brain, system web and note,
animative, clean desgn, best canvas navigation so agent can auto use and users, agent use phone, vps, desktop easy
clean main object - the main dashboard fully implemented and connected to all,  CEO canvas can see all,
canvas type base on roles

better structure.
https://www.youtube.com/watch?v=pi9P6ts62Jg&t=740s   https://www.youtube.com/watch?v=JJz2JnnyhMU&t=1s
above is unstructured thoughts that i will give to someone who will use FABLE 5.2 TO UPGRADE ASSIMILIS TO HIS NEEDS AND BUSSNESS NEED AND AGENT OS BUILD NOT FOR JUST MANAGING A PERSON BUSSNESS BUT AN ORGANIZATION AND ACTIVILY AIMS TO FINAD WAYS TO MAKE MONEY . WITH CONSTANT REPORT AN MONEY AND NEW WAYS TO MAKE MAKE
