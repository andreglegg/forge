import { existsSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer, type ServerResponse } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, test, vi } from "vitest";
import { main } from "../src/cli.js";
import { streamNative } from "../src/native.js";
import { probeNativeCapability } from "../src/native-probe.js";
import { nativeToolSchemas } from "../src/protocol.js";
import { DEFAULT_PROVIDER } from "../src/provider.js";

const SENTINEL = "forge-native-probe.txt";
const SECRET = "private-fixture-marker-must-not-leave-repo";
const TOKEN = "synthetic-key-must-not-be-printed";
const normalArgs = JSON.stringify({ path: SENTINEL });
const nativeCall = (args: string, name = "read", index = 0) => ({
  tool_calls: [{ index, function: { name, arguments: args } }],
});
const finish = { choices: [{ delta: {}, finish_reason: "tool_calls" }] };
const frame = (delta: object) => ({ choices: [{ delta }] });
const sse = (...frames: object[]) =>
  `${frames.map((value) => `data: ${JSON.stringify(value)}\n\n`).join("")}data: [DONE]\n\n`;
const correct = sse(
  frame({ content: "I'll make the native call." }),
  frame(nativeCall('{"path":')),
  frame({ tool_calls: [{ index: 0, function: { arguments: `"${SENTINEL}"}` } }] }),
  finish,
);

interface Observation {
  method: string;
  path: string;
  body: string;
  auth: string | undefined;
}
async function withServer(
  body: (state: {
    url: string;
    seen: Observation[];
    setCatalog: (reply: (res: ServerResponse) => void) => void;
    setNative: (reply: (res: ServerResponse) => void) => void;
  }) => Promise<void>,
) {
  const seen: Observation[] = [];
  let catalog = (res: ServerResponse) =>
    res
      .writeHead(200, { "content-type": "application/json" })
      .end(JSON.stringify({ data: [{ id: "chosen" }, { id: "alternate" }] }));
  let native = (res: ServerResponse) =>
    res.writeHead(200, { "content-type": "text/event-stream" }).end(correct);
  const server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => {
      seen.push({
        method: req.method ?? "",
        path: req.url ?? "",
        body: Buffer.concat(chunks).toString(),
        auth: req.headers.authorization,
      });
      if (req.method === "GET" && req.url === "/v1/models") catalog(res);
      else if (req.method === "POST" && req.url === "/v1/chat/completions") native(res);
      else res.writeHead(500).end(SECRET);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address();
  if (typeof addr !== "object" || addr === null) throw Error("no port");
  try {
    await body({
      url: `http://127.0.0.1:${addr.port}/v1`,
      seen,
      setCatalog: (reply) => {
        catalog = (res) => {
          reply(res);
          return res;
        };
      },
      setNative: (reply) => {
        native = (res) => {
          reply(res);
          return res;
        };
      },
    });
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}
async function cli(root: string, args: string[]) {
  const out: string[] = [],
    err: string[] = [];
  const code = await main([...args, "--repo", root, "--json"], {
    out: (s) => out.push(s),
    err: (s) => err.push(s),
  });
  return { code, out: out.join("\n"), err: err.join("\n") };
}
async function fixture(body: (root: string, protectedConfig: string) => Promise<void>) {
  const root = realpathSync(await mkdtemp(path.join(tmpdir(), "forge-native-probe-")));
  const conf = JSON.stringify({
    model: "chosen",
    verify: [[process.execPath, "checker.cjs"]],
    profile: "local",
    profiles: { local: { maxTokens: 64 } },
  });
  writeFileSync(path.join(root, "forge.json"), conf);
  writeFileSync(path.join(root, SENTINEL), SECRET);
  writeFileSync(
    path.join(root, "checker.cjs"),
    "require('node:fs').writeFileSync('checker-ran','bad')",
  );
  try {
    await body(root, conf);
    expect(readFileSync(path.join(root, "forge.json"), "utf8")).toBe(conf);
    expect(readFileSync(path.join(root, SENTINEL), "utf8")).toBe(SECRET);
    expect(existsSync(path.join(root, "checker-ran"))).toBe(false);
    expect(existsSync(path.join(root, ".forge"))).toBe(false);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

describe("explicit native doctor", () => {
  test("real fragmented native response on selected model proves decoding only, and ordinary/catalog keep their existing paths", async () =>
    fixture(async (root) =>
      withServer(async ({ url, seen, setNative }) => {
        vi.stubEnv("NATIVE_PROBE_KEY", TOKEN);
        try {
          const result = await cli(root, [
            "doctor",
            "--native-probe",
            "--url",
            url,
            "--api-key-env",
            "NATIVE_PROBE_KEY",
          ]);
          expect(result.code, result.err).toBe(0);
          expect(JSON.parse(result.out)).toMatchObject({
            ok: true,
            provider: { ok: true, completionChecked: false, selectedModel: "chosen" },
            nativeProbe: {
              status: "demonstrated",
              reason: "expected-call-decoded",
              attempted: true,
              executed: false,
              verification: "not-run",
              modeChanged: false,
              modelChanged: false,
            },
          });
          expect(result.out + result.err).not.toContain(TOKEN);
          expect(result.err).toContain("may charge");
          expect(seen.map((x) => [x.method, x.path])).toEqual([
            ["GET", "/v1/models"],
            ["POST", "/v1/chat/completions"],
          ]);
          expect(seen.every((x) => x.auth === `Bearer ${TOKEN}`)).toBe(true);
          const payload = JSON.parse(seen[1]?.body ?? "");
          expect(payload).toMatchObject({
            model: "chosen",
            temperature: 0,
            max_tokens: 64,
            stream: true,
            tools: nativeToolSchemas(),
          });
          expect(payload.messages).toHaveLength(2);
          expect(seen[1]?.body).not.toContain(SECRET);
          expect(seen[1]?.body).not.toContain(root);
          expect(seen[1]?.body).not.toContain("checker.cjs");
          expect(payload.tool_choice).toBeUndefined();
          const catalog = await cli(root, ["doctor", "--catalog-only", "--url", url]);
          expect(catalog.code).toBe(0);
          expect(JSON.parse(catalog.out).nativeProbe).toBeUndefined();
          expect(JSON.parse(catalog.out).provider.completionChecked).toBe(false);
          expect(seen).toHaveLength(3);
          setNative((res) => {
            res
              .writeHead(200, { "content-type": "application/json" })
              .end(JSON.stringify({ choices: [{ message: { content: "OK" } }] }));
          });
          const ordinary = await cli(root, ["doctor", "--url", url]);
          expect(ordinary.code).toBe(0);
          expect(JSON.parse(ordinary.out).nativeProbe).toBeUndefined();
          expect(JSON.parse(ordinary.out).provider.completionChecked).toBe(true);
          expect(JSON.parse(seen[4]?.body ?? "").stream).toBe(false);
        } finally {
          vi.unstubAllEnvs();
        }
      }),
    ));
  test("negative native and prose responses never pass and never execute", async () =>
    fixture(async (root) =>
      withServer(async ({ url, seen, setNative }) => {
        const cases: [string, string, string][] = [
          [
            "retained actual malformed prose",
            sse(
              frame({ content: '{{"name": "read", "arguments": {"path": "note.txt"}}}' }),
              finish,
            ),
            "not-demonstrated",
          ],
          [
            "exact sentinel in prose",
            sse(
              frame({ content: JSON.stringify({ name: "read", arguments: { path: SENTINEL } }) }),
              finish,
            ),
            "not-demonstrated",
          ],
          [
            "wrong path",
            sse(frame(nativeCall('{"path":"other.txt"}')), finish),
            "not-demonstrated",
          ],
          [
            "wrong tool",
            sse(frame(nativeCall('{"path":"other.txt"}', "delete")), finish),
            "not-demonstrated",
          ],
          [
            "extra read range",
            sse(frame(nativeCall(JSON.stringify({ path: SENTINEL, start: 1 }))), finish),
            "not-demonstrated",
          ],
          ["truncated", sse(frame(nativeCall(normalArgs))), "inconclusive"],
          ...["length", "content_filter", "unknown-failure"].map(
            (reason): [string, string, string] => [
              `failed terminal ${reason}`,
              sse(frame(nativeCall(normalArgs)), {
                choices: [{ delta: {}, finish_reason: reason }],
              }),
              "inconclusive",
            ],
          ),
          [
            "multiple choices",
            sse(
              {
                choices: [
                  { index: 0, delta: nativeCall(normalArgs) },
                  { index: 1, delta: nativeCall(normalArgs) },
                ],
              },
              finish,
            ),
            "inconclusive",
          ],
          [
            "nonzero choice",
            sse({ choices: [{ index: 1, delta: nativeCall(normalArgs) }] }, finish),
            "inconclusive",
          ],
          [
            "missing tool index",
            sse(
              frame({ tool_calls: [{ function: { name: "read", arguments: normalArgs } }] }),
              finish,
            ),
            "inconclusive",
          ],
          [
            "two tool calls same frame index",
            sse(
              frame({
                tool_calls: [
                  { index: 0, function: { name: "read", arguments: "" } },
                  { index: 0, function: { name: "read", arguments: normalArgs } },
                ],
              }),
              finish,
            ),
            "inconclusive",
          ],
          [
            "conflicting provider IDs under same index",
            sse(
              frame({
                tool_calls: [
                  { index: 0, id: "first", function: { name: "read", arguments: '{"path":' } },
                ],
              }),
              frame({
                tool_calls: [{ index: 0, id: "second", function: { arguments: `"${SENTINEL}"}` } }],
              }),
              finish,
            ),
            "inconclusive",
          ],
          [
            "malformed SSE hidden beside valid call",
            `data: invalid\n\n${sse(frame(nativeCall(normalArgs)), finish)}`,
            "inconclusive",
          ],
          [
            "provider error beside valid call",
            sse(frame(nativeCall(normalArgs)), { error: { message: SECRET } }, finish),
            "inconclusive",
          ],

          ["bad args", sse(frame(nativeCall('{"path":')), finish), "inconclusive"],
          [
            "duplicate ids",
            sse(frame(nativeCall(normalArgs)), frame(nativeCall(normalArgs, "read", 1)), finish),
            "inconclusive",
          ],
          [
            "late fragment",
            sse(frame(nativeCall(normalArgs)), finish, frame(nativeCall(normalArgs)), finish),
            "inconclusive",
          ],
          ["duplicate finish", sse(frame(nativeCall(normalArgs)), finish, finish), "inconclusive"],
          [
            "late after DONE",
            `${sse(frame(nativeCall(normalArgs)), finish)}data: ${JSON.stringify(frame(nativeCall(normalArgs)))}\n\n`,
            "inconclusive",
          ],
          [
            "changed call name",
            sse(frame(nativeCall("", "run")), frame(nativeCall(normalArgs)), finish),
            "inconclusive",
          ],
          ["empty SSE", "data: [DONE]\n\n", "inconclusive"],
          ["invalid SSE", "data: invalid\n\ndata: [DONE]\n\n", "inconclusive"],
          [
            "response body too large",
            sse(frame({ content: "x".repeat(140000) + SECRET }), finish),
            "inconclusive",
          ],
        ];
        for (const [name, response, status] of cases) {
          const before = seen.length;
          setNative((res) => {
            res.writeHead(200, { "content-type": "text/event-stream" }).end(response);
          });
          const outcome = await cli(root, ["doctor", "--native-probe", "--url", url]);
          expect(outcome.code, name).toBe(2);
          expect(JSON.parse(outcome.out), name).toMatchObject({
            ok: false,
            nativeProbe: { status, attempted: true, executed: false },
          });
          expect(seen.length - before, name).toBe(2);
          expect(outcome.out + outcome.err, name).not.toContain(response);
          expect(outcome.out + outcome.err, name).not.toContain(SECRET);
        }
      }),
    ));
  test("catalog, redirects and provider errors are bounded, no raw errors or retry", async () =>
    fixture(async (root) =>
      withServer(async ({ url, seen, setNative, setCatalog }) => {
        const catalogCases: [number, string, Record<string, string>][] = [
          [200, JSON.stringify({ data: [{ id: SECRET }] }), { "content-type": "application/json" }],
          [200, "x".repeat(140000) + SECRET, { "content-type": "application/json" }],
          [401, SECRET, {}],
          [302, SECRET, { location: `${url}/redirect-target` }],
        ];
        for (const [status, body, headers] of catalogCases) {
          const before = seen.length;
          setCatalog((res) => {
            res.writeHead(status, headers).end(body);
          });
          const outcome = await cli(root, ["doctor", "--native-probe", "--url", url]);
          expect(outcome.code).toBe(2);
          expect(seen.length - before).toBe(1);
          expect(JSON.parse(outcome.out).nativeProbe.attempted).toBe(false);
          expect(outcome.out + outcome.err).not.toContain(SECRET);
        }
        setCatalog((res) => {
          res
            .writeHead(200, { "content-type": "application/json" })
            .end(JSON.stringify({ data: [{ id: "chosen" }] }));
        });
        for (const status of [302, 400, 429, 500, 200]) {
          const before = seen.length;
          setNative((res) => {
            res
              .writeHead(
                status,
                status === 302
                  ? { location: `${url}/redirect-target` }
                  : { "content-type": "application/json" },
              )
              .end(SECRET);
          });
          const outcome = await cli(root, ["doctor", "--native-probe", "--url", url]);
          expect(outcome.code).toBe(2);
          expect(seen.length - before).toBe(2);
          expect(JSON.parse(outcome.out).nativeProbe.executed).toBe(false);
          expect(outcome.out + outcome.err).not.toContain(SECRET);
        }
        expect(seen.some((x) => x.path.includes("redirect-target"))).toBe(false);
      }),
    ));
  test("malformed flags, model and unsupported endpoints stop before requests", async () =>
    fixture(async (root) =>
      withServer(async ({ url, seen }) => {
        for (const args of [
          ["run", "task", "--native-probe"],
          ["worklist", "prepare", "task", "--native-probe"],
          ["contract", "--native-probe"],
          ["doctor", "--native-probe", "--catalog-only"],
          ["doctor", "--native-probe", "value"],
          ["doctor", "--native-probe=value"],
          ["doctor", "--native-probe", "--native-probe"],
          ["doctor", "task", "--native-probe"],
          ["doctor", "--native-probe", "--model"],
          ["doctor", "--native-probe", "--max-tokens", "12bad"],
          ["doctor", "--native-probe", "--extensions"],
        ])
          expect((await cli(root, [...args, "--url", url])).code, args.join(" ")).toBe(2);
        expect(seen).toHaveLength(0);
        const invalid = await cli(root, [
          "doctor",
          "--native-probe",
          "--url",
          `${url}?key=${SECRET}`,
        ]);
        expect(invalid.code).toBe(2);
        expect(invalid.out + invalid.err).not.toContain(SECRET);
        const rejected = await probeNativeCapability(
          { ...DEFAULT_PROVIDER, baseUrl: "https://api.anthropic.com/v1", model: "chosen" },
          {
            fetchLike: async () => {
              throw Error("unexpected external request");
            },
          },
        );
        expect(rejected.nativeProbe.reason).toBe("unsupported-wire");
        const missing = await probeNativeCapability({
          ...DEFAULT_PROVIDER,
          baseUrl: url,
          model: "",
        });
        expect(missing.nativeProbe.reason).toBe("model-required");
        expect(seen).toHaveLength(0);
      }),
    ));

  test("clean stop and stable provider ID are valid; default native transport remains permissive", async () =>
    fixture(async (root) =>
      withServer(async ({ url, setNative, seen }) => {
        setNative((res) => {
          res.writeHead(200, { "content-type": "text/event-stream" }).end(
            sse(
              {
                choices: [
                  {
                    index: 0,
                    delta: {
                      tool_calls: [
                        {
                          index: 0,
                          id: "call-stable",
                          type: "function",
                          function: { name: "read", arguments: '{"path":' },
                        },
                      ],
                    },
                  },
                ],
              },
              {
                choices: [
                  {
                    index: 0,
                    delta: {
                      tool_calls: [
                        {
                          index: 0,
                          id: "call-stable",
                          function: { arguments: `"${SENTINEL}"}` },
                        },
                      ],
                    },
                  },
                ],
              },
              { choices: [{ index: 0, delta: {}, finish_reason: "stop" }] },
              { choices: [], usage: { completion_tokens: 4 } },
            ),
          );
        });
        const answer = await cli(root, ["doctor", "--native-probe", "--url", url]);
        expect(answer.code).toBe(0);
        expect(JSON.parse(answer.out).nativeProbe.status).toBe("demonstrated");
        expect(seen).toHaveLength(2);
        const deltas = [];
        for await (const delta of streamNative(
          { ...DEFAULT_PROVIDER, baseUrl: url, model: "chosen" },
          [],
          {
            fetchLike: async () =>
              new Response(
                sse(frame(nativeCall(normalArgs)), {
                  choices: [{ delta: {}, finish_reason: "length" }],
                }),
                { headers: { "content-type": "text/event-stream" } },
              ),
          },
        ))
          deltas.push(delta);
        expect(deltas.at(-1)).toEqual({ finish: true }); // no strict probe option; historical decoder contract unchanged
      }),
    ));
  test("deadline includes catalog body and native streaming body", async () =>
    withServer(async ({ url, seen, setCatalog, setNative }) => {
      setCatalog((res) => {
        res.writeHead(200, { "content-type": "application/json" });
        res.write('{"data":');
      });
      const catalog = await probeNativeCapability(
        { ...DEFAULT_PROVIDER, baseUrl: url, model: "chosen" },
        { timeoutMs: 300 },
      );
      expect(catalog.nativeProbe).toMatchObject({ reason: "deadline", attempted: false });
      expect(seen).toHaveLength(1);
      setCatalog((res) => {
        res
          .writeHead(200, { "content-type": "application/json" })
          .end(JSON.stringify({ data: [{ id: "chosen" }] }));
      });
      setNative((res) => {
        res.writeHead(200, { "content-type": "text/event-stream" });
        res.write(`data: ${JSON.stringify(frame(nativeCall(normalArgs)))}\n\n`);
      });
      const native = await probeNativeCapability(
        { ...DEFAULT_PROVIDER, baseUrl: url, model: "chosen" },
        { timeoutMs: 1000 },
      );
      expect(native.nativeProbe).toMatchObject({
        reason: "deadline",
        attempted: true,
        executed: false,
      });
      expect(seen).toHaveLength(3);
    }));
});
