import assert from "node:assert/strict";
import test from "node:test";
import { LiveYoursApiClient, loadConfig } from "./index.js";

const token = "test-mcp-token-" + "x".repeat(40);

test("requires HTTPS outside loopback and a scoped token", () => {
  assert.throws(() => loadConfig({
    LIVEYOURS_API_ORIGIN: "http://api.example.com",
    LIVEYOURS_MCP_OPPORTUNITIES_READ_TOKEN: token,
  } as NodeJS.ProcessEnv), /HTTPS origin/);
  assert.throws(() => loadConfig({
    LIVEYOURS_API_ORIGIN: "https://api.example.com",
    LIVEYOURS_MCP_OPPORTUNITIES_READ_TOKEN: "short",
  } as NodeJS.ProcessEnv), /32-character scoped/);
  assert.equal(loadConfig({
    LIVEYOURS_API_ORIGIN: "http://127.0.0.1:5000",
    LIVEYOURS_MCP_OPPORTUNITIES_READ_TOKEN: token,
  } as NodeJS.ProcessEnv).apiOrigin, "http://127.0.0.1:5000");
});

test("sends scoped bearer credentials only to the read-only MCP API path", async () => {
  let request: Request | undefined;
  const client = new LiveYoursApiClient({
    apiOrigin: "https://liveyours.example",
    readToken: token,
  }, async (input, init) => {
    request = new Request(input, init);
    return new Response(JSON.stringify({ opportunities: [] }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  });

  await client.get("/api/mcp/v1/opportunities?limit=5");

  assert.equal(request?.method, "GET");
  assert.equal(request?.headers.get("Authorization"), `Bearer ${token}`);
  assert.equal(request?.redirect, "error");
  await assert.rejects(client.get("/api/applications"), /outside the allowed/);
  await assert.rejects(client.get("/api/mcp/v1/../applications"), /outside the allowed/);
});

test("does not propagate upstream response bodies in errors", async () => {
  const client = new LiveYoursApiClient({
    apiOrigin: "https://liveyours.example",
    readToken: token,
  }, async () => new Response(`private response ${token}`, { status: 500 }));

  await assert.rejects(client.get("/api/mcp/v1/opportunities"), (error: Error) => {
    assert.match(error.message, /request failed/);
    assert.equal(error.message.includes(token), false);
    return true;
  });
});
