import { McpServer } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { z } from "zod/v4";

const CATEGORY_IDS = [
  "internships",
  "fellowships",
  "phd",
  "masters",
  "work",
  "cdi",
  "free_online_courses",
  "scholarships",
] as const;

type JsonRecord = Record<string, unknown>;

export type McpConfig = {
  apiOrigin: string;
  readToken: string;
};

export function loadConfig(env: NodeJS.ProcessEnv = process.env): McpConfig {
  const rawOrigin = env.LIVEYOURS_API_ORIGIN?.trim();
  const readToken = env.LIVEYOURS_MCP_OPPORTUNITIES_READ_TOKEN?.trim();
  if (!rawOrigin || !readToken || readToken.length < 32) {
    throw new Error("Set LIVEYOURS_API_ORIGIN and a 32-character scoped opportunity read token.");
  }

  let origin: URL;
  try {
    origin = new URL(rawOrigin);
  } catch {
    throw new Error("LIVEYOURS_API_ORIGIN must be an absolute HTTP(S) origin.");
  }
  const localHttp = origin.protocol === "http:" && ["localhost", "127.0.0.1", "::1"].includes(origin.hostname);
  if ((!localHttp && origin.protocol !== "https:") || origin.username || origin.password
      || origin.search || origin.hash || origin.pathname !== "/") {
    throw new Error("LIVEYOURS_API_ORIGIN must be an HTTPS origin (HTTP is allowed only for loopback development).");
  }
  return { apiOrigin: origin.origin, readToken };
}

export class LiveYoursApiClient {
  private readonly origin: string;
  private readonly token: string;
  private readonly fetcher: typeof fetch;

  constructor(config: McpConfig, fetcher: typeof fetch = fetch) {
    this.origin = config.apiOrigin;
    this.token = config.readToken;
    this.fetcher = fetcher;
  }

  async get(path: string): Promise<JsonRecord> {
    if (!path.startsWith("/api/mcp/v1/") || path.includes("..")) {
      throw new Error("MCP API path is outside the allowed read-only namespace.");
    }
    let response: Response;
    try {
      response = await this.fetcher(new URL(path, this.origin), {
        method: "GET",
        headers: {
          Authorization: `Bearer ${this.token}`,
          Accept: "application/json",
        },
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(10_000),
      });
    } catch {
      writeSafeLog("upstream_network_error");
      throw new Error("LiveYours API is temporarily unavailable.");
    }
    if (!response.ok) {
      writeSafeLog(`upstream_http_${response.status}`);
      throw new Error(response.status === 404
        ? "The requested LiveYours record was not found."
        : "LiveYours API request failed.");
    }
    try {
      const body: unknown = await response.json();
      if (typeof body !== "object" || body === null || Array.isArray(body)) {
        throw new Error("invalid_response");
      }
      return body as JsonRecord;
    } catch {
      writeSafeLog("upstream_invalid_json");
      throw new Error("LiveYours API returned an invalid response.");
    }
  }
}

function writeSafeLog(category: string): void {
  // MCP stdio reserves stdout for protocol frames. Logs contain no URLs, tokens,
  // query text, response bodies, or user data.
  process.stderr.write(`${JSON.stringify({ event: "liveyours_mcp_upstream_failure", category })}\n`);
}

const searchInput = z.object({
  query: z.string().trim().max(120).optional(),
  country: z.string().trim().max(100).optional(),
  category: z.enum(CATEGORY_IDS).optional(),
  limit: z.number().int().min(1).max(20).default(10),
  offset: z.number().int().min(0).max(1000).default(0),
}).strict();

const idInput = z.object({ id: z.number().int().positive().max(Number.MAX_SAFE_INTEGER) }).strict();

export function createServer(client: LiveYoursApiClient): McpServer {
  const server = new McpServer({ name: "liveyours", version: "1.0.0" });

  server.registerTool(
    "search_opportunities",
    {
      description: "Search approved LiveYours opportunities by text, country, or category. Read-only; returns at most 20 records per page.",
      inputSchema: searchInput,
    },
    async ({ query, country, category, limit, offset }) => {
      const params = new URLSearchParams({ limit: String(limit), offset: String(offset) });
      if (query) params.set("q", query);
      if (country) params.set("country", country);
      if (category) params.set("category", category);
      try {
        const result = await client.get(`/api/mcp/v1/opportunities?${params.toString()}`);
        return { content: [{ type: "text", text: JSON.stringify(result) }] };
      } catch (error) {
        return { isError: true, content: [{ type: "text", text: error instanceof Error ? error.message : "LiveYours API request failed." }] };
      }
    },
  );

  server.registerTool(
    "get_opportunity",
    {
      description: "Get the structured details and official source links for one approved LiveYours opportunity.",
      inputSchema: idInput,
    },
    async ({ id }) => {
      try {
        const result = await client.get(`/api/mcp/v1/opportunities/${id}`);
        return { content: [{ type: "text", text: JSON.stringify(result) }] };
      } catch (error) {
        return { isError: true, content: [{ type: "text", text: error instanceof Error ? error.message : "LiveYours API request failed." }] };
      }
    },
  );

  server.registerTool(
    "list_opportunity_types",
    {
      description: "List opportunity categories accepted by LiveYours search.",
      inputSchema: z.object({}).strict(),
    },
    async () => {
      try {
        const result = await client.get("/api/mcp/v1/opportunity-types");
        return { content: [{ type: "text", text: JSON.stringify(result) }] };
      } catch (error) {
        return { isError: true, content: [{ type: "text", text: error instanceof Error ? error.message : "LiveYours API request failed." }] };
      }
    },
  );

  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const config = loadConfig();
  const client = new LiveYoursApiClient(config);
  await serveStdio(() => createServer(client));
}
