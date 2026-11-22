// GENERATED from components/omniroute/open-sse/services/providerAdapters.ts (https://github.com/cheaper-inference/OmniRoute at 5b6c0af52deb, MIT (original LICENSE and THIRD_PARTY_NOTICES.md preserved unchanged))
// by webui/scripts/gen_omniroute.mjs, which only erases the TypeScript types and points the imports at the files here.
// Don't edit this file: change the original or the script, and run it again.
import * as yaml from "../../../vendor/js-yaml/index.mjs";




























const trimUrl = (url        )         => url.replace(/\/+$/, "");

function authHeaders(config                )                         {
  return config.apiKey ? { Authorization: `Bearer ${config.apiKey}` } : {};
}

const openaiAdapter                  = {
  kind: "openai",
  complete: (request, config, fetchImpl = fetch) =>
    fetchImpl(`${trimUrl(config.baseUrl)}/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", ...authHeaders(config) },
      body: JSON.stringify({ ...request, model: request.model || config.model }),
    }),
};

const localAdapter                  = { ...openaiAdapter, kind: "local" };

const anthropicAdapter                  = {
  kind: "anthropic",
  complete: (request, config, fetchImpl = fetch) => {
    const { system, ...body } = request                                      ;
    const headers                         = {
      "content-type": "application/json",
      "anthropic-version": "2023-06-01",
      ...(config.apiKey ? { "x-api-key": config.apiKey } : {}),
    };
    return fetchImpl(`${trimUrl(config.baseUrl)}/messages`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        ...body,
        ...(system === undefined ? {} : { system }),
        model: request.model || config.model,
      }),
    });
  },
};

const ADAPTERS                                        = {
  openai: openaiAdapter,
  anthropic: anthropicAdapter,
  local: localAdapter,
};

export function getProviderAdapter(kind              )                  {
  return ADAPTERS[kind];
}





/** Parse self-hosted YAML without persisting or logging credentials. */
export function parseProviderConfig(source        )                     {
  const document = yaml.load(source);
  if (!document || typeof document !== "object" || Array.isArray(document))
    throw new Error("Provider config must be a mapping");
  const providers = (document                           ).providers;
  if (!Array.isArray(providers)) throw new Error("Provider config requires a providers list");
  const parsed = providers.map((value, index) => {
    if (!value || typeof value !== "object" || Array.isArray(value))
      throw new Error(`Provider ${index} must be a mapping`);
    const item = value                           ;
    const id = typeof item.id === "string" && item.id.trim();
    const kind = item.kind;
    const baseUrl = typeof item.baseUrl === "string" && item.baseUrl.trim();
    const model = typeof item.model === "string" && item.model.trim();
    if (
      !id ||
      !baseUrl ||
      !model ||
      !(kind === "openai" || kind === "anthropic" || kind === "local")
    )
      throw new Error(`Invalid provider ${index}`);
    const provider                 = {
      id,
      kind,
      baseUrl,
      model,
      ...(typeof item.apiKey === "string" && item.apiKey ? { apiKey: item.apiKey } : {}),
    };
    return provider;
  });
  return { providers: parsed };
}

export function publicProviderConfigs(
  config
)                                        {
  return config.providers.map(({ apiKey: _apiKey, ...safe }) => safe);
}

export class ProviderRouter {
                   providers                             ;
  constructor(config                    ) {
    this.providers = new Map(config.providers.map((provider) => [provider.id, provider]));
  }
  select(id         )                 {
    const selected = id ? this.providers.get(id) : this.providers.values().next().value;
    if (!selected) throw new Error(id ? `Unknown provider: ${id}` : "No providers configured");
    return selected;
  }
  complete(request             , id         , fetchImpl               )                    {
    const config = this.select(id);
    return getProviderAdapter(config.kind).complete(request, config, fetchImpl);
  }
}
