"""Assimilis tool catalog: the API keys, skills and MCP servers a workspace's agent may use.

Assimilis custom runtime on the Hermes agent core. Key names are the ones Hermes' own tools
and skills read (hermes_cli/config_defaults.py OPTIONAL_ENV_VARS and skill frontmatter), so
a key saved here simply turns that Hermes tool on inside the workspace's sandbox.
"""
import re

# name -> (label, what it unlocks, where to get it)
TOOL_KEYS = {
    'AGENTMAIL_API_KEY': ('AgentMail', 'Its own email inbox: send, receive and reply to email', 'https://console.agentmail.to'),
    'FAL_KEY': ('fal.ai', 'Image and video generation', 'https://fal.ai/dashboard/keys'),
    'KREA_API_KEY': ('Krea', 'Krea image generation', 'https://www.krea.ai'),
    'ELEVENLABS_API_KEY': ('ElevenLabs', 'Premium voices and transcription', 'https://elevenlabs.io/app/settings/api-keys'),
    'VOICE_TOOLS_OPENAI_KEY': ('OpenAI voice', 'Whisper transcription and OpenAI voices', 'https://platform.openai.com/api-keys'),
    'MISTRAL_API_KEY': ('Mistral voice', 'Voxtral voices and transcription', 'https://console.mistral.ai'),
    'TAVILY_API_KEY': ('Tavily', 'AI web search and page reading', 'https://app.tavily.com'),
    'EXA_API_KEY': ('Exa', 'AI web search and page contents', 'https://dashboard.exa.ai'),
    'FIRECRAWL_API_KEY': ('Firecrawl', 'Web search and scraping', 'https://www.firecrawl.dev/app/api-keys'),
    'PARALLEL_API_KEY': ('Parallel', 'AI web search and extract', 'https://platform.parallel.ai'),
    'PERPLEXITY_API_KEY': ('Perplexity', 'Ranked web search', 'https://www.perplexity.ai/settings/api'),
    'BRAVE_SEARCH_API_KEY': ('Brave Search', 'Web search (free tier: 2,000 a month)', 'https://api-dashboard.search.brave.com'),
    'BROWSERBASE_API_KEY': ('Browserbase', 'Cloud web browser', 'https://www.browserbase.com'),
    'BROWSERBASE_PROJECT_ID': ('Browserbase project', 'Browserbase project ID (with the key above)', 'https://www.browserbase.com'),
    'BROWSER_USE_API_KEY': ('Browser Use', 'Cloud web browser', 'https://cloud.browser-use.com'),
    'NOTION_API_KEY': ('Notion', 'Read and write Notion pages and databases', 'https://www.notion.so/my-integrations'),
    'AIRTABLE_API_KEY': ('Airtable', 'Read and write Airtable bases', 'https://airtable.com/create/tokens'),
    'LINEAR_API_KEY': ('Linear', 'Linear issues and projects', 'https://linear.app/settings/api'),
    'SHOPIFY_ACCESS_TOKEN': ('Shopify', 'Shopify store products and orders', 'https://admin.shopify.com'),
    'GITHUB_TOKEN': ('GitHub', 'GitHub repositories and the skills hub', 'https://github.com/settings/tokens'),
    'TENOR_API_KEY': ('Tenor', 'GIF search', 'https://developers.google.com/tenor'),
    'MEM0_API_KEY': ('Mem0', 'Extra long-term memory service', 'https://app.mem0.ai'),
    'SUPERMEMORY_API_KEY': ('Supermemory', 'Extra long-term memory service', 'https://console.supermemory.ai'),
    'HONCHO_API_KEY': ('Honcho', 'Extra long-term memory service', 'https://app.honcho.dev'),
}
# Assimilis's own keys (not Hermes'): the Google Bridge Apps Script in the client's Google account.
ASSIMILIS_KEYS = {
    'CLAWLINK_API_KEY': ('ClawLink', 'One key for every app you connect in ClawLink', 'https://claw-link.dev'),
    'AGENTMAIL_INBOX_ID': ('AgentMail inbox id', 'The inbox the agent sends from (shown in the AgentMail console)', 'https://console.agentmail.to'),
    'COMPOSIO_API_KEY': ('Composio', 'One key for 250+ apps (Gmail, Sheets, Slack, Notion and more)', 'https://app.composio.dev'),
    'GOOGLE_BRIDGE_URL': ('Google Bridge address', 'Your Apps Script web app URL (Connect -> Google Bridge)', None),
    'GOOGLE_BRIDGE_TOKEN': ('Google Bridge secret', 'The secret in your Apps Script (Connect -> Google Bridge)', None),
}
TOOL_KEYS.update(ASSIMILIS_KEYS)
# Keys for the workspace's own MCP servers, referenced in a server's headers as ${MCP_NAME}.
MCP_KEY = re.compile(r'MCP_[A-Z0-9_]{1,40}')

# Hermes optional skills worth having in every business agent (copied into each workspace's home).
# Payments, phone calls and security-testing skills stay out on purpose.
OPTIONAL_SKILLS = (
    'email/agentmail',
    'finance/excel-author', 'finance/pptx-author', 'finance/3-statement-model', 'finance/dcf-model', 'finance/comps-analysis',
    'productivity/live-dashboard', 'productivity/shop', 'productivity/shopify', 'productivity/property-listings',
    'productivity/decision-questionnaire',
    'research/duckduckgo-search', 'research/rss-feeds', 'research/blogwatcher', 'research/domain-intel',
    'social-media/reddit-reading',
    'creative/creative-ideation', 'creative/excalidraw', 'creative/concept-diagrams', 'creative/social-media-content-calendar',
    'creative/baoyu-article-illustrator',
    'mcp/mcporter',
)
# Assimilis's own skills, shipped in this repo (organelle/channels/wahgwan/link/skills/<name>).
ASSIMILIS_SKILLS = ('assimilis/google-bridge', 'assimilis/clawlink', 'assimilis/memory')

MAX_MCP = 20
MCP_NAME = re.compile(r'[a-z0-9][a-z0-9_-]{0,31}')
MCP_ENV_REF = re.compile(r'\$\{([A-Z][A-Z0-9_]*)\}')
NPM_PACKAGE = re.compile(r'(@[a-z0-9][a-z0-9._-]*/)?[a-z0-9][a-z0-9._-]*(@[A-Za-z0-9._-]+)?')


def tool_key_name(name):
    if not isinstance(name, str) or not (name in TOOL_KEYS or MCP_KEY.fullmatch(name)):
        raise ValueError('Unknown tool key')
    return name


def mcp_servers(value):
    """Validate a workspace's MCP servers: https servers (headers may use ${KEY}) or npm packages via npx."""
    if not isinstance(value, dict) or len(value) > MAX_MCP:
        raise ValueError('At most %d MCP servers' % MAX_MCP)
    clean = {}
    for name, server in value.items():
        if not isinstance(name, str) or not MCP_NAME.fullmatch(name) or not isinstance(server, dict):
            raise ValueError('MCP server names use a-z, 0-9, - and _')
        if set(server) <= {'url', 'headers'} and isinstance(server.get('url'), str):
            url = server['url']
            if not re.fullmatch(r'https://[^\s/$.?#][^\s]{0,500}', url):
                raise ValueError('An MCP server address must start with https://')
            headers = server.get('headers') or {}
            if not isinstance(headers, dict) or len(headers) > 8 or not all(
                    isinstance(k, str) and re.fullmatch(r'[A-Za-z0-9-]{1,64}', k) and isinstance(v, str) and len(v) <= 500 and '\n' not in v
                    for k, v in headers.items()):
                raise ValueError('Invalid MCP headers')
            for value_ in [url, *headers.values()]:
                for ref in MCP_ENV_REF.findall(value_):
                    tool_key_name(ref)  # only saved tool keys, never server secrets
            clean[name] = dict(url=url, headers=headers) if headers else dict(url=url)
        elif set(server) <= {'npm', 'args'} and isinstance(server.get('npm'), str):
            package, args = server['npm'], server.get('args') or []
            if not NPM_PACKAGE.fullmatch(package):
                raise ValueError('Give an npm package name, for example @modelcontextprotocol/server-everything')
            if not isinstance(args, list) or len(args) > 16 or not all(isinstance(a, str) and len(a) <= 200 and '\n' not in a for a in args):
                raise ValueError('Invalid MCP arguments')
            clean[name] = dict(npm=package, args=args)
        else:
            raise ValueError('An MCP server is either {url, headers} or {npm, args}')
    return clean


CLAWLINK_MCP = dict(url='https://claw-link.dev/api/mcp', headers={'x-clawlink-api-key': '${CLAWLINK_API_KEY}'})


def hermes_mcp_config(servers, tool_env=None):
    """The workspace's servers in Hermes' config.yaml shape (npm packages run through npx). A saved ClawLink
    key plugs in ClawLink's MCP server, unless the workspace added its own server under that name."""
    out = {}
    if (tool_env or {}).get('CLAWLINK_API_KEY') and 'clawlink' not in servers:
        out['clawlink'] = dict(CLAWLINK_MCP, headers=dict(CLAWLINK_MCP['headers']))
    for name, server in servers.items():
        if 'url' in server:
            out[name] = dict(server)
        else:
            out[name] = dict(command='npx', args=['-y', server['npm'], *server['args']])
    return out


# Shown once, the first time anyone writes to a workspace's agent. Every line here must stay true of the code.
WELCOME = """Welcome to Assimilis! 👋 I'm your own AI agent, and I'm glad you're here. Quick tour of how your space is kept safe, then let's get to work.

🔒 *Your space is yours alone*
- I work in a private, sealed workspace made just for you. Your chats, files and memory stay with you; other users can't see them.
- Your keys are stored encrypted and are never shown in my replies.
- Your WhatsApp customers chat with your Wha Gwan bot. Your agent (me) answers only you: here, on your own WhatsApp chat, and in schedules you set.
- Your connected apps stay under your control: the Google Bridge runs in your own Google account, ClawLink holds your app logins, and you can disconnect either any time in Connect.
- You're always in charge: before I send, pay, post or delete anything, I show you exactly what will happen and wait for your yes.

✨ *What we can do together*
- Research anything and give you clear answers with sources.
- Write scripts, posts, emails, plans and reports.
- Build Word, Excel, PowerPoint and PDF files for you to download.
- Create images, video and voiceovers (add a fal.ai or ElevenLabs key in Tools and keys).
- Remember what matters to you and run tasks on a schedule.
- Work in your Gmail, Calendar and Drive, plus apps like Slack, Notion, Stripe and HubSpot.

Now, let's get to your message:"""


# Payment options a business can give its WhatsApp bot and Assimilis (links or instructions).
PAYMENT_METHODS = {
    'wipay': 'WiPay (cards, Caribbean)', 'lynk': 'Lynk (Jamaica)', 'paypal': 'PayPal', 'stripe': 'Stripe payment link',
    'fygaro': 'Fygaro', 'bank': 'Bank transfer', 'cash': 'Cash or in person', 'other': 'Other',
}


def payments(value):
    if not isinstance(value, list) or len(value) > 8:
        raise ValueError('At most 8 payment options')
    clean = []
    for item in value:
        if not isinstance(item, dict) or set(item) - {'method', 'label', 'link', 'details'} or item.get('method') not in PAYMENT_METHODS:
            raise ValueError('Choose a payment method')
        link, details = str(item.get('link') or '').strip(), str(item.get('details') or '').strip()
        if link and not re.fullmatch(r'https://[^\s<>"]{3,500}', link):
            raise ValueError('A payment link must start with https://')
        if not link and not details or len(details) > 400:
            raise ValueError('Give a payment link or short payment instructions')
        clean.append(dict(method=item['method'], label=str(item.get('label') or PAYMENT_METHODS[item['method']]).strip()[:60],
                          link=link, details=details))
    return clean


def payment_prompt(options):
    """What the WhatsApp bot may send when a customer is ready to pay."""
    if not options:
        return ''
    lines = ['- %s: %s' % (o['label'], ' '.join(x for x in (o['link'], o['details']) if x)) for o in options]
    return ('=== How customers pay ===\n' + '\n'.join(lines) +
            '\nWhen the customer is ready to pay, send the matching option exactly as written. Never invent other links.')


# Everything Assimilis can connect, so owners can see what is live and what is next.
# how: key (save a key), signin (sign in), google, bridge, chatgpt, connection (Hermes app connections),
# payments, whatsapp, model (AI key), clawlink (pair your ClawLink account), planned (not built yet; the note says what it needs).
INTEGRATIONS = [
    # AI brains
    dict(id='chatgpt', group='AI brains', name='ChatGPT subscription', how='chatgpt', note='Sign in with ChatGPT Plus or Pro; no API key needed'),
    dict(id='openai', group='AI brains', name='OpenAI API', how='model', provider='openai'),
    dict(id='anthropic', group='AI brains', name='Anthropic (Claude) API', how='model', provider='anthropic'),
    dict(id='gemini', group='AI brains', name='Google Gemini API', how='model', provider='gemini', note='Free tier available at aistudio.google.com'),
    dict(id='openrouter', group='AI brains', name='OpenRouter (hundreds of models)', how='model', provider='openrouter'),
    dict(id='claude-sub', group='AI brains', name='Claude subscription', how='planned', note='Anthropic does not allow subscriptions in other apps; use an API key'),
    # Google
    dict(id='google', group='Google', name='Google sign-in (Gmail, Calendar, Drive, Docs, Sheets, Slides)', how='google',
         note='Uses the Google client the creator saved; Gmail needs Google review for more than 100 users'),
    dict(id='google-bridge', group='Google', name='Google Bridge (your own Apps Script)', how='bridge', keys=['GOOGLE_BRIDGE_URL', 'GOOGLE_BRIDGE_TOKEN'],
         note='Gmail, Sheets, Docs, Slides, Drive and Calendar through a script in your own Google account; no Google review'),
    # Messaging
    dict(id='whatsapp', group='Messaging', name='WhatsApp (Wha Gwan)', how='whatsapp'),
    dict(id='agentmail', group='Messaging', name='AgentMail (its own email inbox)', how='key', keys=['AGENTMAIL_API_KEY', 'AGENTMAIL_INBOX_ID']),
    dict(id='composio', group='Connections', name='Composio (250+ apps)', how='key', keys=['COMPOSIO_API_KEY']),
    dict(id='slack', group='Messaging', name='Slack', how='connection'),
    dict(id='discord', group='Messaging', name='Discord', how='connection', connector='discordbot'),
    dict(id='sendgrid', group='Messaging', name='SendGrid email', how='connection'),
    dict(id='resend', group='Messaging', name='Resend email', how='connection', connector='resend_mcp'),
    dict(id='instagram', group='Messaging', name='Instagram DMs and posts', how='planned',
         note='Needs a Meta Business account, a Meta app and Meta app review (Instagram Graph API)'),
    dict(id='facebook', group='Messaging', name='Facebook Page and Messenger', how='planned', note='Same Meta app as Instagram'),
    dict(id='telegram', group='Messaging', name='Telegram bot', how='planned', note='A bot token from @BotFather; Hermes already speaks Telegram'),
    dict(id='sms', group='Messaging', name='SMS', how='planned', note='A Twilio or local SMS gateway account'),
    # Work apps
    dict(id='clawlink', group='Work apps', name='ClawLink (1,000+ apps: Slack, Notion, Stripe, HubSpot, QuickBooks, …)', how='clawlink',
         note='Your own ClawLink account (claw-link.dev: 7-day free trial, then from US$6 a month); connect apps on its dashboard'),
    dict(id='notion', group='Work apps', name='Notion', how='key', keys=['NOTION_API_KEY'], connector='notion'),
    dict(id='airtable', group='Work apps', name='Airtable', how='key', keys=['AIRTABLE_API_KEY'], connector='airtable'),
    dict(id='linear', group='Work apps', name='Linear', how='key', keys=['LINEAR_API_KEY'], connector='linear'),
    dict(id='calendly', group='Work apps', name='Calendly bookings', how='connection'),
    dict(id='todoist', group='Work apps', name='Todoist', how='connection', connector='todoist_mcp'),
    dict(id='clickup', group='Work apps', name='ClickUp', how='connection', connector='clickup_mcp'),
    dict(id='asana', group='Work apps', name='Asana', how='connection'),
    dict(id='jira', group='Work apps', name='Jira and Confluence', how='connection'),
    dict(id='canva', group='Work apps', name='Canva', how='connection', connector='canva_mcp'),
    dict(id='box', group='Work apps', name='Box', how='connection'),
    dict(id='microsoft', group='Work apps', name='Microsoft 365 (Outlook, Word, Excel)', how='planned', note='A Microsoft Entra app registration'),
    # Selling and payments
    dict(id='payments', group='Selling and payments', name='Payment links (WiPay, Lynk, PayPal, Stripe, bank)', how='payments',
         note='The WhatsApp bot sends the right link when a customer is ready to pay'),
    dict(id='shopify', group='Selling and payments', name='Shopify', how='key', keys=['SHOPIFY_ACCESS_TOKEN'], connector='shopify'),
    dict(id='stripe-api', group='Selling and payments', name='Stripe account (invoices, payments)', how='connection', connector='stripe_mcp'),
    dict(id='wipay-api', group='Selling and payments', name='WiPay checkout API', how='planned', note='WiPay merchant account and API key'),
    # Creating
    dict(id='images', group='Creating', name='Images and video (fal.ai)', how='key', keys=['FAL_KEY']),
    dict(id='krea', group='Creating', name='Krea images', how='key', keys=['KREA_API_KEY']),
    dict(id='voice', group='Creating', name='Voices (ElevenLabs)', how='key', keys=['ELEVENLABS_API_KEY']),
    dict(id='docs', group='Creating', name='Word, Excel, PowerPoint and PDF files', how='builtin'),
    # Research
    dict(id='search', group='Research', name='Web search and reading', how='builtin', note='Better results with a Tavily, Exa, Firecrawl or Brave key'),
    dict(id='tavily', group='Research', name='Tavily search', how='key', keys=['TAVILY_API_KEY']),
    dict(id='firecrawl', group='Research', name='Firecrawl scraping', how='key', keys=['FIRECRAWL_API_KEY']),
    dict(id='browser', group='Research', name='Cloud browser (Browserbase)', how='key', keys=['BROWSERBASE_API_KEY', 'BROWSERBASE_PROJECT_ID']),
    dict(id='semrush', group='Research', name='Semrush and Ahrefs SEO', how='connection'),
    dict(id='mcp', group='Research', name='Any MCP server', how='builtin', note='Add it under MCP servers'),
]
