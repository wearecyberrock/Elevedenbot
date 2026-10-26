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

MCP_NAME = re.compile(r'[a-z0-9][a-z0-9_-]{0,31}')
MCP_ENV_REF = re.compile(r'\$\{([A-Z][A-Z0-9_]*)\}')
NPM_PACKAGE = re.compile(r'(@[a-z0-9][a-z0-9._-]*/)?[a-z0-9][a-z0-9._-]*(@[A-Za-z0-9._-]+)?')


def tool_key_name(name):
    if not isinstance(name, str) or not (name in TOOL_KEYS or MCP_KEY.fullmatch(name)):
        raise ValueError('Unknown tool key')
    return name


def mcp_servers(value):
    """Validate a workspace's MCP servers: https servers (headers may use ${KEY}) or npm packages via npx."""
    if not isinstance(value, dict) or len(value) > 8:
        raise ValueError('At most 8 MCP servers')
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


def hermes_mcp_config(servers):
    """The workspace's servers in Hermes' config.yaml shape (npm packages run through npx)."""
    out = {}
    for name, server in servers.items():
        if 'url' in server:
            out[name] = dict(server)
        else:
            out[name] = dict(command='npx', args=['-y', server['npm'], *server['args']])
    return out
