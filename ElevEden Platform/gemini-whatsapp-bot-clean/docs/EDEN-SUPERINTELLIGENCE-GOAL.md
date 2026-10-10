# Eden's long-term goal: collective superintelligence

Eden's north star is a system in which AI models, APIs, deterministic tools, reusable skills and local/open-source models work together as one useful intelligence. The ambition is to solve progressively harder problems better than a single participating model, with evidence, controlled costs and accountable results. This is the founder's long-term goal, not a capability claim about the current software.

The current product name is **ElevEden**; “Eden collective intelligence” describes this architecture. Adding ten agents or ten API keys does not establish superintelligence. Different keys for the same model do not provide ten independent model judgments. Future upgrades must demonstrate improvements on representative tasks rather than treating agent count or model agreement as proof.

## What research supports

- [Mixture-of-Agents Enhances Large Language Model Capabilities (2024)](https://arxiv.org/abs/2406.04692) reports improvements on particular evaluations by combining multiple language-model proposals in layers. It supports testing proposal/synthesis workflows, not a universal guarantee or a superintelligence claim.
- [Anthropic: Building effective agents (2024)](https://www.anthropic.com/engineering/building-effective-agents) describes routing, parallel work, orchestration and evaluator/optimizer workflows. Clear criteria and measurable benefits matter; extra stages also add cost and latency.
- [Google Research: Towards a science of scaling agent systems](https://research.google/blog/towards-a-science-of-scaling-agent-systems-when-and-why-agent-systems-work/) and [the associated study](https://arxiv.org/abs/2512.08296) show that coordination benefits depend on task structure. Sequential tasks, communication overhead and propagated mistakes can make larger teams worse.

These architectures have been built before. Eden's opportunity is to make them practical for its businesses, connect the right tools, preserve tenant boundaries and measure improvements over time. Open-source models add control and deployment choices; they do not automatically improve quality.

## The foundation implemented in 2.2.0

1. **One brief, bounded execution.** The task workspace offers direct execution, draft/review/revise, compare/synthesize and a business creative package. The existing optional AI planner can also specify specialist roles, assigned providers, dependencies, reviews and artifact handoffs. The server validates the plan before execution.
2. **Assigned specialists.** A step can pin an assigned provider/model. It cannot silently fall back to a different provider when pinned. Independent proposals can use two to ten participants; a synthesizer reconciles them and a reviewer applies stated criteria. There is no recursive swarm of ten unbounded platforms.
3. **Checks with a stopping condition.** The revision skill makes one revision and one final check. The reviewer must return a strict verdict. A rejected final check produces **Needs review** and retains drafts; malformed verdicts fail. A model's approval remains an assessment, not proof of correctness.
4. **Business boundaries.** Roles, bot assignments, per-user tool permissions, provider eligibility, budgets, concurrency, cancellation and step limits remain enforced. Cross-business work needs administrator delegation and a capability/billing grant. Text, structured data and attachments are separate allowed fields; customer history is not automatically shared.
5. **Actual deliverables.** Files returned by adapters are stored under the initiating business. The GUI previews supported images, audio and video, offers individual downloads, and produces an organized ZIP with results, files, reviews and a model/step manifest. Other file formats download as attachments. Arbitrary HTML/SVG output is not rendered inline.
6. **A place to extend.** Trusted local modules can register adapters, tools, bots and reusable skills. New registry entries become discoverable through the existing dashboards. Entries without implementation remain **Not implemented**; entries awaiting providers or executables show **Needs setup**.
7. **A way to compare.** Administrators can compare a single-model baseline against a selected collective skill on one to three small, specified cases. The report records exact/phrase checks, failures, regressions, estimated cost and duration. These checks are a starting harness, not a comprehensive intelligence benchmark.

The manifest counts distinct configured adapter/model identities. Repeated participants or credential copies do not increase this count. Even different configured models may have correlated training, reasoning errors or shared providers; the count does not establish statistical independence.

## Story: Island Kitchen asks for a launch package

The administrator duplicates the Burmonte business template into **Island Kitchen**, assigns its owner and staff, and configures the food company's own approved facts, personality, credentials and WhatsApp phone. The duplicate starts isolated: it has no Burmonte customer conversations, team, phone session or secret bindings. The administrator edits protected prompts/playbooks; the owner supplies approved menu details and operational settings through the business interface.

The administrator enables a creative-capable bot for Island Kitchen, assigns the approved text, image, speech and vision providers, assigns the local media tool and sets its limits. The owner signs in and writes: “Create a launch package for Friday's lunch special: a caption, food illustration, spoken narration and a short square video. Use these approved menu facts. Do not invent prices.” They select the creative skill, writer, reviewer and acceptance criteria, then **Check workflow setup**. Missing providers or FFmpeg stop the process before paid work begins.

The configured workflow then performs eight stages:

1. A text model proposes structured caption, narration and image instructions.
2. The selected reviewer critiques the script against the brief.
3. The writer revises the script once, preserving the structured fields.
4. The image provider generates an image from the revised visual instructions.
5. The speech provider speaks only the narration field, without review notes or the whole conversation.
6. A vision model inspects the actual image against the brief. Rejection stops the dependent work and retains drafts.
7. Local FFmpeg combines the image and narration into an MP4 using fixed rendering controls.
8. The final reviewer checks the script and package metadata. It is explicitly told that it has not watched the video or heard the audio.

The owner receives a readable result, image/audio/video previews, individual downloads and one ZIP. They preview the voice, spelling, factual claims and video before publishing. Assigned staff can run permitted tasks and download their business's results but cannot change system providers, budgets beyond their controls, protected playbooks, owner configuration or another company's resources. Administrators can inspect failures and adjust assignments without giving staff system privileges.

This is image generation, speech generation and **local video assembly**. It is not implemented photorealistic AI video generation, music production or a general video-editing suite. The local tool also supports bounded trimming of an uploaded video. Other media APIs can be added through trusted adapters with real output bytes and accurate pricing.

For text work, the same owner can choose draft/review/revise or compare/synthesize. Ten contributors are supported when the administrator sets a sufficient step allowance, but two good contributors may be cheaper and better. The system records the participants so the owner can inspect what actually happened.

## Setup and delivery decisions

Use the [collective workflow setup guide](COLLECTIVE-WORKFLOWS.md). Paid services require configured accounts, current model IDs, eligible credential bindings and pricing. No funded account, extra model, free quota or installed local model is assumed. Ordinary WhatsApp customer replies retain their existing path; the creative example currently starts in the authenticated task GUI. It does not automatically expose every skill to incoming WhatsApp messages.

The GUI provides the requested downloadable delivery path, so automatic Gmail delivery is not required for this release. No Gmail messages were sent and no email-delivery integration is claimed. An eventual email adapter must have explicit recipient authorization, a sender connection, attachment/link limits, a durable outbox, idempotent retry and auditable delivery status. Automatic workflows currently reject tools with external side effects; an email/publishing action needs a separately authorized delivery flow.

Local use remains the release scope. Outbound calls to approved model services and WhatsApp may still be required. Public internet access, access from other devices, cloud deployment, distributed storage and multi-host execution remain the deferred deployment phase.

## How progress should be measured over the next year

Keep an anonymized task set approved for testing: Burmonte factual answers and escalation, food-company content, document work and creative deliverables. Include unsupported requests, contradictory evidence, outage behavior and attempts to access another business's data. Use held-out cases and human assessment for media; an agent grading itself is insufficient.

For each candidate model/tool/skill revision, compare direct execution, a small team and a larger team under the same permissions and comparable spend limits. Record correctness, useful completion, unsupported claims, human corrections, latency, estimated/billed cost, review rejection and tenant violations. A larger team wins only when its measured benefit justifies the added time and money. Do not automatically promote a configuration because its reviewers agree.

Future work should improve routing from these results, connect specialized APIs only where needed, add local/open-source models through the existing gateway, and use evidence-driven review. Administrator approval remains necessary for protected logic changes. Budget and execution limits must stop failed or circular work.

The immediate stopping point is **test the local release with Burmonte**. Fix defects and verify client behavior before more feature work. A stronger future model and a larger budget should be able to build on this foundation without replacing the registry, permissions, workflow contracts, artifact store or evaluation history. No architecture can promise that it will eventually become superintelligent; Eden's goal is to pursue that ambition through demonstrated gains.
