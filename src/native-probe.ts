/** Deliberately no Run, Workspace, tool execution or transcript here. */
import { NativeCodec } from "./codecs.js";
import { NativeProbeFrameError, streamNative, wireFor } from "./native.js";
import { type FetchLike, type ProviderConfig, probeProvider, replyBudget } from "./provider.js";

const PROBE_PATH = "forge-native-probe.txt";
const MAX_BODY_BYTES = 128 * 1024;
const MAX_DELTAS = 4096;
const PROBE_TIMEOUT_MS = 240_000;

type ProbeStatus = "demonstrated" | "not-demonstrated" | "inconclusive";
type Reason =
  | "model-required"
  | "invalid-endpoint"
  | "unsupported-wire"
  | "catalog-failed"
  | "response-limit"
  | "deadline"
  | "request-rejected"
  | "incomplete-native-stream"
  | "invalid-native-call"
  | "expected-call-not-observed"
  | "expected-call-decoded";

export interface NativeProbeResult {
  readonly ok: boolean;
  readonly provider: {
    readonly ok: boolean;
    readonly completionChecked: false;
    readonly selectedModel: string | null;
  };
  readonly nativeProbe: {
    readonly status: ProbeStatus;
    readonly reason: Reason;
    readonly attempted: boolean;
    readonly executed: false;
    readonly verification: "not-run";
    readonly modeChanged: false;
    readonly modelChanged: false;
  };
}

interface ProbeOptions {
  readonly fetchLike?: FetchLike;
  /** Internal test seam; the CLI uses the fixed total deadline. */
  readonly timeoutMs?: number;
}

/** This explicit diagnostic observes only the synthetic native request/response.
 * The chosen endpoint receives the normal production tool schema; no tool is
 * ever invoked. No provider response strings or errors leave this function. */
export async function probeNativeCapability(
  config: ProviderConfig,
  options: ProbeOptions = {},
): Promise<NativeProbeResult> {
  let catalogOk = false;
  let attempted = false;
  const validModel =
    config.model.trim() === config.model &&
    config.model.length > 0 &&
    config.model.length <= 512 &&
    ![...config.model].some((char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127);
  const result = (status: ProbeStatus, reason: Reason): NativeProbeResult => ({
    ok: status === "demonstrated",
    provider: {
      ok: catalogOk,
      completionChecked: false,
      selectedModel: validModel ? config.model : null,
    },
    nativeProbe: {
      status,
      reason,
      attempted,
      executed: false,
      verification: "not-run",
      modeChanged: false,
      modelChanged: false,
    },
  });
  if (!validModel) return result("inconclusive", "model-required");
  let base: URL;
  try {
    base = new URL(config.baseUrl);
  } catch {
    return result("inconclusive", "invalid-endpoint");
  }
  if (
    (base.protocol !== "http:" && base.protocol !== "https:") ||
    base.username ||
    base.password ||
    base.href.includes("?") ||
    base.href.includes("#") ||
    !/^[A-Za-z_][A-Za-z0-9_]*$/.test(config.apiKeyEnv) ||
    config.baseUrl.trim() !== config.baseUrl
  ) {
    return result("inconclusive", "invalid-endpoint");
  }
  // This first slice follows the existing OpenAI-compatible catalog contract.
  // Do not accidentally promise support for a different provider handshake.
  const baseUrl = base.href.replace(/\/+$/, "");
  if (wireFor(baseUrl) !== "openai") return result("inconclusive", "unsupported-wire");
  const deadline = AbortSignal.timeout(options.timeoutMs ?? PROBE_TIMEOUT_MS);
  const underlying = options.fetchLike ?? globalThis.fetch;
  let gets = 0;
  let posts = 0;
  let failure: Reason | null = null;
  const boundedFetch: FetchLike = async (input, init) => {
    try {
      // Both URLs are constructed by the existing provider/native functions.
      // Reject redirects and any unexpected method/destination or second call.
      const method = init?.method ?? "GET";
      if (
        typeof input !== "string" ||
        !(
          (method === "GET" && input === `${baseUrl}/models` && ++gets === 1 && posts === 0) ||
          (method === "POST" &&
            input === `${baseUrl}/chat/completions` &&
            gets === 1 &&
            ++posts === 1)
        )
      )
        throw new Error("unexpected diagnostic request");
      const signal = init?.signal == null ? deadline : AbortSignal.any([deadline, init.signal]);
      const response = await underlying(input, { ...init, redirect: "error", signal });
      // Never retain a remote error body. A non-200 response fails closed.
      if (
        response.status !== 200 ||
        response.body === null ||
        response.redirected ||
        (response.url !== "" && response.url !== input) ||
        (method === "POST" &&
          !response.headers.get("content-type")?.toLowerCase().startsWith("text/event-stream"))
      ) {
        await response.body?.cancel();
        failure = "request-rejected";
        throw new Error("diagnostic request rejected");
      }
      const reader = response.body.getReader();
      const chunks: Uint8Array[] = [];
      let size = 0;
      try {
        while (true) {
          const next = await reader.read();
          if (next.done) break;
          size += next.value.byteLength;
          if (size > MAX_BODY_BYTES) {
            failure = "response-limit";
            throw new Error("diagnostic response too large");
          }
          chunks.push(next.value);
        }
      } finally {
        await reader.cancel().catch(() => undefined);
        reader.releaseLock();
      }
      // A bounded copy preserves the exact response body; the normal parser
      // remains the only decoder. No inferred/double-parsed tool calls.
      const bytes = new Uint8Array(size);
      let offset = 0;
      for (const chunk of chunks) {
        bytes.set(chunk, offset);
        offset += chunk.length;
      }
      if (method === "POST") {
        // The ordinary decoder stops at the SSE terminal marker. Refuse any
        // nonblank continuation beyond it in this explicit bounded diagnostic,
        // rather than hiding late fragments behind a successful early call.
        const lines = new TextDecoder().decode(bytes).split("\n");
        let terminal = false;
        for (const line of lines) {
          const trimmed = line.trim();
          if (terminal && trimmed !== "") {
            failure = "incomplete-native-stream";
            throw new Error("diagnostic data after terminal marker");
          }
          if (trimmed.startsWith("data:") && trimmed.slice(5).trim() === "[DONE]") terminal = true;
        }
      }
      const contentType = response.headers.get("content-type");
      return new Response(bytes, {
        status: 200,
        ...(contentType === null ? {} : { headers: { "content-type": contentType } }),
      });
    } catch (error) {
      if (failure === null)
        failure = deadline.aborted || init?.signal?.aborted ? "deadline" : "request-rejected";
      throw error;
    }
  };
  const chosen = { ...config, baseUrl };
  const catalog = await probeProvider(chosen, { completion: false, fetchLike: boundedFetch });
  if (!catalog.ok || catalog.selectedModel !== config.model)
    return result("inconclusive", failure ?? "catalog-failed");
  catalogOk = true;
  if (deadline.aborted) return result("inconclusive", "deadline");
  const codec = new NativeCodec();
  const callIds = new Set<string>();
  const names = new Set<string>();
  let completed = false;
  let count = 0;
  attempted = true;
  try {
    for await (const delta of streamNative(
      { ...chosen, temperature: 0, maxTokens: Math.min(128, replyBudget(chosen)) },
      [
        {
          role: "system",
          content: "This is a synthetic native-tool capability probe. No tool will be executed.",
        },
        {
          role: "user",
          content: `Return exactly one native read tool call with only the path argument ${PROBE_PATH}. No other tool calls are requested.`,
        },
      ],
      { signal: deadline, fetchLike: boundedFetch, strictProbe: true },
    )) {
      if (++count > MAX_DELTAS) return result("inconclusive", "response-limit");
      if (completed) return result("inconclusive", "incomplete-native-stream");
      if (delta.call !== undefined) {
        callIds.add(delta.call.id);
        if (delta.call.name !== undefined) names.add(delta.call.name);
        if (callIds.size > 1 || names.size > 1)
          return result("inconclusive", "invalid-native-call");
      }
      if (delta.finish === true) completed = true;
      codec.feed(delta);
    }
  } catch (error) {
    return result(
      "inconclusive",
      failure ??
        (error instanceof NativeProbeFrameError
          ? error.reason
          : deadline.aborted
            ? "deadline"
            : "request-rejected"),
    );
  }
  if (deadline.aborted) return result("inconclusive", "deadline");
  // finish() can drain pending arguments without an explicit finish; a probe
  // must establish an actual completed native message rather than infer it.
  if (!completed) return result("inconclusive", "incomplete-native-stream");
  const turn = codec.finish();
  if (turn.repairs?.length) return result("inconclusive", "invalid-native-call");
  const proposal = turn.proposals[0];
  if (
    callIds.size !== 1 ||
    turn.proposals.length !== 1 ||
    proposal?.kind !== "call" ||
    proposal.tool !== "read" ||
    Object.keys(proposal.arguments).length !== 1 ||
    proposal.arguments["path"] !== PROBE_PATH
  ) {
    return result("not-demonstrated", "expected-call-not-observed");
  }
  return result("demonstrated", "expected-call-decoded");
}
