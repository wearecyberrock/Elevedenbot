// GENERATED from components/omniroute/open-sse/services/contextManager.ts (https://github.com/cheaper-inference/OmniRoute at 5b6c0af52deb, MIT (original LICENSE and THIRD_PARTY_NOTICES.md preserved unchanged))
// by webui/scripts/gen_omniroute.mjs, which only erases the TypeScript types and points the imports at the files here.
// Don't edit this file: change the original or the script, and run it again.
// Only INLINE_BASE64_IMAGE_RE, isInlineBase64ImageUrl, matchesOpenAIImageUrlShape, matchesAiSdkImageShape, matchesClaudeSourceShape, matchesGeminiInlineDataShape, isInlineBase64ImageBlock, in that order: what compression/stats.ts takes from it.

const INLINE_BASE64_IMAGE_RE = /^data:image\/[a-zA-Z0-9.+-]+;base64,/;

function isInlineBase64ImageUrl(value         )          {
  return typeof value === "string" && INLINE_BASE64_IMAGE_RE.test(value);
}

function matchesOpenAIImageUrlShape(node                         )          {
  const imageUrl = node.image_url;
  if (isInlineBase64ImageUrl(imageUrl)) return true;
  return (
    !!imageUrl &&
    typeof imageUrl === "object" &&
    isInlineBase64ImageUrl((imageUrl                           ).url)
  );
}

function matchesAiSdkImageShape(node                         )          {
  return node.type === "image" && isInlineBase64ImageUrl(node.image);
}

function matchesClaudeSourceShape(node                         )          {
  if (node.type !== "image") return false;
  const source = node.source;
  if (!source || typeof source !== "object") return false;
  const src = source                           ;
  return src.type === "base64" && typeof src.data === "string";
}

function matchesGeminiInlineDataShape(node                         )          {
  const inlineData = node.inlineData ?? node.inline_data;
  if (!inlineData || typeof inlineData !== "object") return false;
  return typeof (inlineData                           ).data === "string";
}

export function isInlineBase64ImageBlock(node                         )          {
  return (
    matchesOpenAIImageUrlShape(node) ||
    matchesAiSdkImageShape(node) ||
    matchesClaudeSourceShape(node) ||
    matchesGeminiInlineDataShape(node)
  );
}
