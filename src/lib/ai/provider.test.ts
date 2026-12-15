import { afterEach, describe, expect, it, vi } from "vitest";
import { checkOllama } from "./provider";

const models = (...ids: string[]) =>
  vi.fn(async () =>
    Response.json({ object: "list", data: ids.map((id) => ({ id })) }),
  );

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("checkOllama", () => {
  it("is ready when the model is pulled", async () => {
    vi.stubGlobal("fetch", models("qwen3:8b"));
    expect(await checkOllama("qwen3:8b")).toBe("ready");
  });

  it("matches an untagged name to :latest", async () => {
    vi.stubGlobal("fetch", models("llama3.1:latest"));
    expect(await checkOllama("llama3.1")).toBe("ready");
  });

  it("reports a model that is not pulled", async () => {
    vi.stubGlobal("fetch", models("llama3.1:8b"));
    expect(await checkOllama("qwen3:8b")).toBe("model_missing");
  });

  it("reports Ollama as unreachable when the request fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("fetch failed");
      }),
    );
    expect(await checkOllama("qwen3:8b")).toBe("unreachable");
  });

  it("asks the configured base URL", async () => {
    vi.stubEnv("OLLAMA_BASE_URL", "http://ollama:11434/v1/");
    const fetchMock = models("qwen3:8b");
    vi.stubGlobal("fetch", fetchMock);
    await checkOllama("qwen3:8b");
    expect(fetchMock).toHaveBeenCalledWith(
      "http://ollama:11434/v1/models",
      expect.anything(),
    );
  });

  it("leaves unexpected answers to the model call", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("", { status: 500 })),
    );
    expect(await checkOllama("qwen3:8b")).toBe("ready");
  });
});
