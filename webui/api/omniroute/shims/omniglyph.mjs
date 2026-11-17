// Ours: a stand-in for the omniglyph package, which OmniRoute's compression/stats.ts uses only to count the tokens of
// PNG images in a request. The card compresses and routes text, so these are rough counts from the formulas the two
// vendors publish, not omniglyph's measured ones; nothing here is omniglyph's code.

/** Anthropic: an image fitted within 1568 px on its long side costs about width × height / 750 tokens. */
export function anthropicImageTokens(width, height) {
  let w = Math.max(1, Number(width) || 1), h = Math.max(1, Number(height) || 1);
  const scale = Math.min(1, 1568 / Math.max(w, h));
  w = Math.round(w * scale); h = Math.round(h * scale);
  return Math.ceil((w * h) / 750);
}

/** omniglyph adds a per-block overhead it measured; this stand-in has no measurement, so it adds none. */
export const ANTHROPIC_IMAGE_BLOCK_OVERHEAD_TOKENS = 0;

/** OpenAI (high detail): fit within 2048 × 2048, shortest side to 768, then 85 + 170 per 512-pixel tile. */
export function openAIVisionTokens(_model, width, height) {
  let w = Math.max(1, Number(width) || 1), h = Math.max(1, Number(height) || 1);
  let s = Math.min(1, 2048 / Math.max(w, h)); w *= s; h *= s;
  s = Math.min(1, 768 / Math.min(w, h)); w *= s; h *= s;
  return 85 + 170 * Math.ceil(w / 512) * Math.ceil(h / 512);
}
