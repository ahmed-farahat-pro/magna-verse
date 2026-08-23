import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

export const name = "magna-app-assistant";
export const inject = ["magnaOS"];

const HERE = dirname(fileURLToPath(import.meta.url));

export function apply(ctx) {
  async function invoke(command) {
    if (command === "ping") return { ok: true };
    throw new Error('assistant: unknown command "' + command + '"');
  }

  ctx.magnaOS.registerApp({
    id: "chat",
    name: "Assistant",
    publisher: "Magna",
    version: "0.1.0",
    pkg: "@magna/app-assistant",
    icon: "i-chat",
    tile: "g-chat",
    window: { w: 1120, h: 720, minW: 620, minH: 440, multi: false },
    placement: { dock: true, desktop: true, order: 5 },
    aliases: ["assistant", "chat", "ask", "ai"],
    permissions: { grant: ["sessions:read", "sessions:write", "models:read"], deny: [] },
    contributes: { tools: [], commands: ["ping"], readOnly: ["ping"] },
    clientRoot: resolve(HERE, "..", "client"),
    clientEntry: "react-app.js",
  }, invoke);

  console.log("[app-assistant] layer 3 registered - live dsh sessions and models");
}