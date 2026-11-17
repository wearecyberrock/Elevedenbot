// GENERATED from components/omniroute/src/shared/constants/pricing/default-pricing.ts (https://github.com/diegosouzapw/OmniRoute at 16c9247c236d, MIT)
// by webui/scripts/gen_omniroute.mjs, which only erases the TypeScript types and points the imports at the files here.
// Don't edit this file: change the original or the script, and run it again.
/**
 * Pricing data — DEFAULT_PRICING barrel (god-file decomposition). Merges the semantic family files
 * via spread; preserves every entry. Keys are grouped by provider family (was partN order);
 * pricing lookups are by-key (getPricingForModel) so this is a cosmetic-only ordering change.
 */
import { DEFAULT_PRICING_OAUTH } from "./oauth-subscriptions.mjs";
import { DEFAULT_PRICING_FRONTIER } from "./frontier-labs.mjs";
import { DEFAULT_PRICING_INFERENCE } from "./inference-hosts.mjs";
import { DEFAULT_PRICING_REGIONAL } from "./regional.mjs";
import { DEFAULT_PRICING_DEVIN } from "./devin.mjs";

export const DEFAULT_PRICING = {
  ...DEFAULT_PRICING_OAUTH,
  ...DEFAULT_PRICING_FRONTIER,
  ...DEFAULT_PRICING_INFERENCE,
  ...DEFAULT_PRICING_REGIONAL,
  ...DEFAULT_PRICING_DEVIN,
};
