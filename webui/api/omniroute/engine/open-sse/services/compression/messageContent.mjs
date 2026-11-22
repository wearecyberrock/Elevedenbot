// GENERATED from components/omniroute/open-sse/services/compression/messageContent.ts (https://github.com/cheaper-inference/OmniRoute at 5b6c0af52deb, MIT (original LICENSE and THIRD_PARTY_NOTICES.md preserved unchanged))
// by webui/scripts/gen_omniroute.mjs, which only erases the TypeScript types and points the imports at the files here.
// Don't edit this file: change the original or the script, and run it again.












export function isTextBlock(value         )                     {
  return (
    !!value &&
    typeof value === "object" &&
    "text" in value &&
    typeof (value             ).text === "string" &&
    ((value             ).type === undefined ||
      (value             ).type === "text" ||
      (value             ).type === "input_text")
  );
}

export function isToolResultBlock(value         )          {
  return (
    !!value && typeof value === "object" && (value                      ).type === "tool_result"
  );
}

export function extractTextContent(content                            )         {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";

  const textParts           = [];
  for (const part of content) {
    if (isTextBlock(part) && part.text) {
      textParts.push(part.text);
    }
  }
  return textParts.join("\n");
}

export function mapTextContent(
  msg                 ,
  transform
)                  {
  if (typeof msg.content === "string") {
    return { ...msg, content: transform(msg.content, 0) };
  }
  if (!Array.isArray(msg.content)) return msg;

  let textIndex = 0;
  let changed = false;
  const content = msg.content.map((part) => {
    if (!isTextBlock(part)) return part;
    const nextText = transform(part.text ?? "", textIndex);
    textIndex++;
    if (nextText === part.text) return part;
    changed = true;
    return { ...part, text: nextText };
  });

  return changed ? { ...msg, content } : msg;
}

export function replaceTextContent(msg                 , newText        )                  {
  if (typeof msg.content === "string" || !Array.isArray(msg.content)) {
    return { ...msg, content: newText };
  }

  // The first text block receives `newText`. Trailing text blocks are normally
  // already subsumed by `newText` (callers build it from the JOIN of all text
  // blocks via extractTextContent), so we drop them to avoid duplicating content.
  // But if a caller's `newText` does NOT contain a trailing block's text, dropping
  // it would silently lose content the model can no longer see (B-AGG-TEXTDROP) —
  // so in that case we keep the trailing block instead of returning [].
  let replaced = false;
  const content = msg.content.flatMap((part) => {
    if (!isTextBlock(part)) return [part];
    if (!replaced) {
      replaced = true;
      return [{ ...part, text: newText }];
    }
    const partText = part.text ?? "";
    if (partText && !newText.includes(partText)) return [part];
    return [];
  });

  if (!replaced) {
    // Anthropic requires every `tool_result` block to sit at the start of the
    // user turn that answers a `tool_use`; a text block in front of them makes
    // upstream reject the whole request with "tool_use ids were found without
    // tool_result blocks immediately after" (#12890). Append the annotation in
    // that case, and keep prepending everywhere else.
    return msg.content.some(isToolResultBlock)
      ? { ...msg, content: [...msg.content, { type: "text", text: newText }] }
      : { ...msg, content: [{ type: "text", text: newText }, ...msg.content] };
  }

  return { ...msg, content };
}
