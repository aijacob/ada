// A tiny MCP server over stdio for the tests: one tool, "echo".
import { createInterface } from "node:readline";

const rl = createInterface({ input: process.stdin });
const send = (m) => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", ...m }) + "\n");
rl.on("line", (line) => {
  let m;
  try {
    m = JSON.parse(line);
  } catch {
    return;
  }
  if (m.method === "initialize") send({ id: m.id, result: { protocolVersion: m.params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: "echo", version: "1.0.0" } } });
  else if (m.method === "tools/list") send({ id: m.id, result: { tools: [{ name: "echo", description: "Repeat the text back.", inputSchema: { type: "object", properties: { text: { type: "string" } }, required: ["text"] } }] } });
  else if (m.method === "tools/call") send({ id: m.id, result: { content: [{ type: "text", text: `echo: ${m.params.arguments?.text ?? ""}` }] } });
  else if (m.id !== undefined) send({ id: m.id, error: { code: -32601, message: "unknown method" } });
});
