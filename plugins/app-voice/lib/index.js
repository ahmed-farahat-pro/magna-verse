import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

export const name = "magna-app-voice";
export const inject = ["magnaOS"];

const HERE = dirname(fileURLToPath(import.meta.url));

export function apply(ctx) {
  async function invoke(command, args) {
    if (command === "ping") return { ok: true };
    throw new Error('voice: unknown command "' + command + '"');
  }

  ctx.magnaOS.registerApp({
    id: "voice",
    name: "Voice",
    publisher: "Magna",
    version: "0.1.0",
    pkg: "@magna/app-voice",
    icon: "i-mic",
    tile: "g-skill",
    window: { w: 420, h: 720, minW: 360, minH: 500, multi: false },
    placement: { dock: true, desktop: true, order: 3 },
    aliases: ["voice", "speak", "talk", "mic", "speech"],
    permissions: { grant: ["sessions:read", "sessions:write", "models:read"], deny: [] },
    contributes: { tools: [], commands: ["ping"], readOnly: ["ping"] },
    clientRoot: resolve(HERE, "..", "client"),
    clientEntry: "app.js",
  }, invoke);

  console.log("[app-voice] registered - voice assistant with STT + TTS");
}
