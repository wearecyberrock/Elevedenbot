"use strict";
const assert = require("assert/strict"),
  express = require("express"),
  fs = require("fs"),
  os = require("os"),
  path = require("path");
const { FileStore, ArtifactStore } = require("../modules/platform/fileStore");
const { Registry } = require("../modules/platform/registry");
const { registerAdapters } = require("../modules/platform/adapters");
// Keep this SDK protocol test separate from production usage files.
const usagePath = require.resolve("../usage");
require.cache[usagePath] = {
  id: usagePath,
  filename: usagePath,
  loaded: true,
  exports: { instrumentOpenAI() {} },
};
(async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "eden-adapters-"));
  const store = new FileStore(root),
    artifacts = new ArtifactStore(store),
    registry = new Registry(store),
    captured = [];
  const app = express();
  app.use(express.json());
  app.use(express.raw({ type: "multipart/form-data", limit: "1mb" }));
  app.post("/v1/chat/completions", (req, res) => {
    captured.push({ path: req.path, body: req.body });
    res.json({
      model: "test-model",
      choices: [
        { message: { role: "assistant", content: '{"accepted":true}' } },
      ],
      usage: { prompt_tokens: 20, completion_tokens: 5 },
    });
  });
  app.post("/v1/responses", (req, res) => {
    captured.push({ path: req.path, body: req.body });
    res.json({
      object: "response",
      model: "test-model",
      output: [
        {
          type: "message",
          role: "assistant",
          content: [
            { type: "output_text", text: '{"accepted":true}', annotations: [] },
          ],
        },
      ],
      usage: { input_tokens: 30, output_tokens: 5 },
    });
  });
  app.post("/v1/audio/speech", (req, res) => {
    captured.push({ path: req.path, body: req.body });
    res.type("audio/mpeg").send(Buffer.from("speech bytes"));
  });
  app.post("/v1/audio/transcriptions", (req, res) => {
    captured.push({ path: req.path, body: req.body.toString() });
    res.json({ text: "Wah gwaan" });
  });
  app.post("/v1/images/generations", (req, res) => {
    captured.push({ path: req.path, body: req.body });
    res.json({
      data: [{ b64_json: Buffer.from("image bytes").toString("base64") }],
    });
  });
  app.post("/v1beta/models/test-model:generateContent", (req, res) => {
    captured.push({ path: req.path, body: req.body });
    res.json({
      candidates: [
        {
          content: {
            role: "model",
            parts: [{ text: '{"transcript":"Wah gwaan"}' }],
          },
        },
      ],
      usageMetadata: {
        promptTokenCount: 40,
        candidatesTokenCount: 8,
        thoughtsTokenCount: 12,
      },
    });
  });
  app.post("/api/chat", (req, res) => {
    captured.push({ path: req.path, body: req.body });
    res.json({
      message: { content: '{"accepted":true}' },
      prompt_eval_count: 20,
      eval_count: 5,
    });
  });
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  try {
    registerAdapters(registry);
    const base = "http://127.0.0.1:" + server.address().port;
    const provider = {
      model: "test-model",
      timeoutMs: 1000,
      baseURL: base + "/v1",
    };
    const request = {
      tenant: "alpha",
      capability: "text",
      instructions: "A private system instruction.",
      json: true,
      maxOutputTokens: 64,
      input: {
        text: "Return JSON",
        history: [
          { role: "user", text: "Previous customer request" },
          { role: "assistant", text: "Previous reply" },
        ],
      },
    };
    const execute = (adapter, req = request, definition = provider) =>
      registry.adapters.get(adapter).execute({
        provider: definition,
        apiKey: "fake-protocol-key",
        request: req,
        artifacts,
        signal: AbortSignal.timeout(10000),
      });
    let result = await execute("openai");
    assert.equal(result.data.accepted, true);
    assert.equal(result.usage.inputTokens, 20);
    assert.equal(captured.at(-1).body.max_completion_tokens, 64);
    assert.equal(
      captured.at(-1).body.messages[1].content,
      "Previous customer request",
    );
    const image = artifacts.save({
      tenant: "alpha",
      jobId: "job-input",
      name: "chart.png",
      mime: "image/png",
      data: "input image",
    });
    const pdf = artifacts.save({
      tenant: "alpha",
      jobId: "job-input",
      name: "receipt.pdf",
      mime: "application/pdf",
      data: "input pdf",
    });
    result = await execute("openai", {
      ...request,
      capability: "vision",
      input: {
        text: "Inspect",
        promptId: "pmpt_test",
        attachments: [{ artifactId: image.id }, { artifactId: pdf.id }],
      },
    });
    assert.equal(result.data.accepted, true);
    assert.equal(captured.at(-1).body.store, false);
    assert.deepEqual(
      captured.at(-1).body.input[0].content.map((p) => p.type),
      ["input_text", "input_image", "input_file"],
    );
    assert.equal(captured.at(-1).body.text.format.type, "json_object");
    result = await execute("openai", {
      ...request,
      capability: "speech",
      input: { text: "Hi, I am Eden", voice: "alloy" },
    });
    assert.equal(result.artifacts[0].data.toString(), "speech bytes");
    assert.equal(captured.at(-1).body.response_format, "mp3");
    const audio = artifacts.save({
      tenant: "alpha",
      jobId: "job-input",
      name: "voice.wav",
      mime: "audio/wav",
      data: "input audio",
    });
    result = await execute("openai", {
      ...request,
      capability: "transcription",
      input: {
        text: "Vocabulary: Burmonte",
        attachments: [{ artifactId: audio.id }],
      },
    });
    assert.equal(result.data.transcript, "Wah gwaan");
    assert.match(captured.at(-1).body, /voice.wav/);
    assert.match(captured.at(-1).body, /Vocabulary: Burmonte/);
    result = await execute(
      "openai",
      { ...request, capability: "image", input: { text: "A blue orb" } },
      { ...provider, model: "dall-e-3" },
    );
    assert.equal(result.artifacts[0].data.toString(), "image bytes");
    assert.equal(captured.at(-1).body.response_format, "b64_json");
    result = await execute(
      "gemini",
      {
        ...request,
        capability: "transcription",
        json: false,
        input: { text: "Transcribe", attachments: [{ artifactId: audio.id }] },
      },
      { ...provider, baseURL: base },
    );
    assert.equal(result.data.transcript, "Wah gwaan");
    assert.equal(
      captured.at(-1).body.generationConfig.responseMimeType,
      "application/json",
    );
    assert.equal(
      result.usage.outputTokens,
      20,
      "Reported thinking tokens belong in output cost accounting",
    );
    assert.equal(
      captured.at(-1).body.contents[0].parts[1].inlineData.mimeType,
      "audio/wav",
    );
    result = await execute("ollama", request, { ...provider, baseURL: base });
    assert.equal(result.costUsd, 0);
    assert.equal(result.data.accepted, true);
    assert.equal(captured.at(-1).body.options.num_predict, 64);
    await assert.rejects(
      execute("openai", {
        ...request,
        input: {
          attachments: [
            {
              artifactId: artifacts.save({
                tenant: "beta",
                jobId: "job-foreign",
                data: "secret",
              }).id,
            },
          ],
        },
      }),
      (error) => error.code === "artifact_scope",
    );
    console.log(
      "PASS: real SDK requests to local fixtures — native/compatible text, stored-prompt vision/PDF, speech bytes, multipart transcription, image generation, Gemini audio JSON, Ollama and artifact isolation. No external API calls.",
    );
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(root, { recursive: true, force: true });
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
