import "./test-env.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { chatCompletionsUrl, normalizeOpenAIConfig, requestJson, requestOpenAIWebSearch, streamChat } from "../lib/openai.mjs";

test("OpenAI-compatible base URLs normalize without duplicate paths", () => {
  assert.equal(chatCompletionsUrl(""), "https://api.openai.com/v1/chat/completions");
  assert.equal(chatCompletionsUrl("https://gateway.example/v1/"), "https://gateway.example/v1/chat/completions");
  assert.equal(chatCompletionsUrl("https://gateway.example/v1/chat/completions"), "https://gateway.example/v1/chat/completions");
  assert.throws(() => chatCompletionsUrl("file:///tmp/key"), /http/i);
  const config = normalizeOpenAIConfig({ apiKey: " browser-key ", model: " custom-model ", baseUrl: "https://gateway.example/v1" });
  assert.equal(config.apiKey, "browser-key");
  assert.equal(config.model, "custom-model");
  assert.equal(config.fastModel, "custom-model");
});

test("structured requests use the selected model and fall back for limited compatible providers", async () => {
  const calls = [];
  let additionalAttempts = 0;
  let starts = 0;
  let usage;
  const fetchImpl = async (url, options) => {
    calls.push({ url, body: JSON.parse(options.body) });
    if (calls.length === 1) return Response.json({ error: { message: "response_format json_schema is unsupported" } }, { status: 400 });
    return Response.json({ choices: [{ message: { content: "{\"ok\":true}" }, finish_reason: "stop" }], usage: { prompt_tokens: 12, completion_tokens: 3 } });
  };
  const result = await requestJson({
    settings: { apiKey: "test", model: "vendor-x", baseUrl: "https://gateway.example/v1" },
    system: "Return JSON", prompt: "test", schemaName: "probe", schema: { type: "object" }, fetchImpl,
    onAdditionalAttempt: () => { additionalAttempts += 1; },
    onRequestStart: async () => { starts += 1; }, onUsage: async (value) => { usage = value; },
  });
  assert.deepEqual(result, { ok: true });
  assert.equal(calls.length, 2);
  assert.equal(additionalAttempts, 1, "the structured-output fallback is counted as another provider request");
  assert.equal(starts, 2, "both the failed format attempt and fallback pass through the request gate");
  assert.deepEqual(usage, { prompt_tokens: 12, completion_tokens: 3 });
  assert.equal(calls[0].body.model, "vendor-x");
  assert.equal(calls[0].body.temperature, 0.4, "models outside GPT-6 keep their configured temperature");
  assert.equal(calls[0].body.response_format.type, "json_schema");
  assert.equal(calls[1].body.response_format.type, "json_object");
  assert.equal(calls[0].body.max_tokens, undefined);
  assert.ok(calls[0].body.max_completion_tokens > 0);
});

test("GPT-6 structured requests omit unsupported custom temperatures", async () => {
  let request;
  await requestJson({
    settings: { apiKey: "test-key" },
    model: "gpt-6-luna",
    system: "Return JSON",
    prompt: "test",
    schema: { type: "object" },
    temperature: 0.1,
    fetchImpl: async (_url, options) => {
      request = JSON.parse(options.body);
      return Response.json({ choices: [{ message: { content: "{}" } }], usage: { prompt_tokens: 1, completion_tokens: 1 } });
    },
  });
  assert.equal(request.temperature, undefined);
});

test("guide chat streams SSE deltas and preserves the visible message history", async () => {
  const encoder = new TextEncoder();
  let request;
  const fetchImpl = async (url, options) => {
    request = { url, options };
    const payload = [
      `data: ${JSON.stringify({ choices: [{ delta: { content: "Cut the " } }] })}\n\n`,
      `data: ${JSON.stringify({ choices: [{ delta: { content: "manual log." }, finish_reason: "stop" }], usage: { prompt_tokens: 20, completion_tokens: 4 } })}\n\n`,
      "data: [DONE]\n\n",
    ].join("");
    return new Response(new ReadableStream({ start(controller) { controller.enqueue(encoder.encode(payload)); controller.close(); } }), { status: 200 });
  };
  const deltas = [];
  let starts = 0;
  let receivedUsage;
  const result = await streamChat({
    settings: { apiKey: "secret", model: "gpt-4o-mini" },
    system: "You are Mara", messages: [{ role: "user", content: "What breaks?" }], onText: (text) => deltas.push(text), fetchImpl,
    onRequestStart: async () => { starts += 1; }, onUsage: async (usage) => { receivedUsage = usage; },
  });
  const body = JSON.parse(request.options.body);
  assert.equal(request.options.headers.Authorization, "Bearer secret");
  assert.deepEqual(body.messages.at(-1), { role: "user", content: "What breaks?" });
  assert.equal(body.stream, true);
  assert.equal(body.temperature, 0.5, "models outside GPT-6 keep the guide's configured temperature");
  assert.equal(result.text, "Cut the manual log.");
  assert.deepEqual(deltas, ["Cut the ", "manual log."]);
  assert.equal(result.usage.completion_tokens, 4);
  assert.equal(starts, 1);
  assert.equal(receivedUsage.prompt_tokens, 20);
});

test("GPT-6 guide chat omits unsupported custom temperatures", async () => {
  const encoder = new TextEncoder();
  let body;
  const payload = `data: ${JSON.stringify({ choices: [{ delta: { content: "Ready." }, finish_reason: "stop" }], usage: { prompt_tokens: 1, completion_tokens: 1 } })}\n\ndata: [DONE]\n\n`;
  await streamChat({
    settings: { apiKey: "test-key", model: "gpt-6-luna" },
    messages: [{ role: "user", content: "Ready?" }],
    fetchImpl: async (_url, options) => {
      body = JSON.parse(options.body);
      return new Response(new ReadableStream({ start(controller) { controller.enqueue(encoder.encode(payload)); controller.close(); } }), { status: 200 });
    },
  });
  assert.equal(body.temperature, undefined);
});

test("a guide stream that stops sending data times out instead of hanging", async () => {
  await assert.rejects(() => streamChat({
    settings: { apiKey: "your_api_key_here" },
    messages: [{ role: "user", content: "What should I check?" }],
    timeoutMs: 15,
    streamTimeoutMs: 1000,
    fetchImpl: async () => new Response(new ReadableStream({ start() {} }), { status: 200 }),
  }), /timed out while streaming/i);
});

test("missing credentials fail before a provider request", async () => {
  let called = false;
  await assert.rejects(() => requestJson({ settings: { apiKey: "" }, system: "", prompt: "", fetchImpl: async () => { called = true; } }), /API key/i);
  assert.equal(called, false);
});

test("OpenAI web search returns linked results from the Responses API citations", async () => {
  let request;
  let starts = 0;
  let receivedUsage;
  const result = await requestOpenAIWebSearch({
    settings: { apiKey: "test-key" },
    model: "gpt-4o-mini",
    query: "pet health records pet owners Philippines competitors",
    limit: 3,
    fetchImpl: async (url, options) => {
      request = { url, options, body: JSON.parse(options.body) };
      return Response.json({
        usage: { input_tokens: 30, output_tokens: 7 },
        output: [
          { type: "web_search_call", action: { type: "search", sources: [{ type: "url", title: "Pet records product", url: "https://pets.example/records", date: "2025-01-17" }] } },
          { type: "message", content: [{ type: "output_text", text: "A cited product offers digital pet records.", annotations: [{ type: "url_citation", start_index: 0, end_index: 44, title: "Pet records product", url: "https://pets.example/records" }] }] },
        ],
      });
    },
    onRequestStart: async () => { starts += 1; }, onUsage: async (usage) => { receivedUsage = usage; },
  });
  assert.equal(request.url, "https://api.openai.com/v1/responses");
  assert.equal(request.options.headers.Authorization, "Bearer test-key");
  assert.equal(request.body.model, "gpt-4o-mini");
  assert.equal(request.body.tool_choice, "required");
  assert.deepEqual(request.body.tools, [{ type: "web_search", search_context_size: "low" }]);
  assert.ok(request.body.include.includes("web_search_call.action.sources"));
  assert.equal(result.results.length, 1);
  assert.equal(result.results[0].title, "Pet records product");
  assert.equal(result.results[0].url, "https://pets.example/records");
  assert.equal(result.results[0].publishedAt, "2025-01-17");
  assert.match(result.results[0].snippet, /digital pet records/i);
  assert.equal(starts, 1);
  assert.equal(receivedUsage.input_tokens, 30);
});

test("web search refuses credentials for custom OpenAI-compatible endpoints", async () => {
  let called = false;
  await assert.rejects(() => requestOpenAIWebSearch({
    settings: { apiKey: "test-key", baseUrl: "https://gateway.example/v1" },
    query: "accounting software",
    fetchImpl: async () => { called = true; },
  }), /only available with OpenAI/i);
  assert.equal(called, false);
});

test("a stuck provider request has a deadline", async () => {
  await assert.rejects(() => requestJson({
    settings: { apiKey: "your_api_key_here" },
    prompt: "test",
    timeoutMs: 15,
    fetchImpl: async () => new Promise(() => {}),
  }), /timed out after 1 seconds/i);
});

test("a provider response with an unfinished body also has a deadline", async () => {
  const response = new Response(new ReadableStream({ start() {} }), { status: 200 });
  await assert.rejects(() => requestJson({
    settings: { apiKey: "your_api_key_here" },
    prompt: "test",
    timeoutMs: 15,
    fetchImpl: async () => response,
  }), /timed out after 1 seconds/i);
});

test("cancelling a provider request interrupts a stuck fetch", async () => {
  const controller = new AbortController();
  let providerSignal;
  const request = requestJson({
    settings: { apiKey: "your_api_key_here" },
    prompt: "test",
    signal: controller.signal,
    timeoutMs: 5000,
    fetchImpl: async (_url, options) => {
      providerSignal = options.signal;
      return new Promise(() => {});
    },
  });
  setTimeout(() => controller.abort(), 10);
  await assert.rejects(() => request, /cancelled/i);
  assert.equal(providerSignal.aborted, true, "the provider fetch receives the cancellation");
});
