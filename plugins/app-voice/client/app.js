/* Voice — the browser half of @magna/app-voice.

   A standalone voice assistant that listens (STT), thinks (AI session), and
   speaks back (TTS). It can take actions across any MagnaVERSE app via
   os_invoke through the command bus. */

export const manifest = { id: "voice", name: "Voice" };

const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export function mount(host, root) {
  root.innerHTML = "";

  const STYLE = `
[data-mv-app="voice"]{height:100%;display:flex;flex-direction:column;font-size:13px;overflow:hidden;
  background:linear-gradient(180deg,#080a10,#0d1017);color:var(--tx, #fff);font-family:inherit}
[data-mv-app="voice"] *{box-sizing:border-box}

/* ---- Header ---- */
[data-mv-app="voice"] .vc-head{display:flex;align-items:center;gap:10px;padding:14px 18px;
  border-bottom:1px solid rgba(255,255,255,.06);flex:none;
  background:linear-gradient(90deg,rgba(139,92,246,.06),transparent)}
[data-mv-app="voice"] .vc-head .vc-logo{width:28px;height:28px;border-radius:8px;
  background:linear-gradient(135deg,#8b5cf6,#6d28d9);display:flex;align-items:center;justify-content:center;
  font-size:14px;box-shadow:0 2px 10px rgba(139,92,246,.35);flex:none}
[data-mv-app="voice"] .vc-head .vc-title{flex:1;font-size:15px;font-weight:660}
[data-mv-app="voice"] .vc-head .vc-model{font-size:10px;color:var(--tx-4, #6d7480);padding:3px 8px;
  border-radius:5px;background:rgba(255,255,255,.05);font-weight:500}
[data-mv-app="voice"] .vc-head .vc-status{font-size:10px;padding:3px 8px;border-radius:5px;font-weight:600}
[data-mv-app="voice"] .vc-head .vc-status.connected{color:#10b981;background:rgba(16,185,129,.12)}
[data-mv-app="voice"] .vc-head .vc-status.error{color:#f26d6d;background:rgba(242,109,109,.12)}

/* ---- Messages area ---- */
[data-mv-app="voice"] .vc-msgs{flex:1;overflow-y:auto;padding:16px 18px;display:flex;flex-direction:column;gap:10px;
  scrollbar-width:thin;scrollbar-color:rgba(255,255,255,.08) transparent}
[data-mv-app="voice"] .vc-msg{padding:10px 14px;border-radius:12px;font-size:13px;line-height:1.6;
  max-width:88%;word-wrap:break-word;position:relative;animation:vcMsgIn .2s ease-out}
@keyframes vcMsgIn{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:translateY(0)}}
[data-mv-app="voice"] .vc-msg.user{background:linear-gradient(135deg,#8b5cf6,#7c3aed);color:#fff;
  align-self:flex-end;border-bottom-right-radius:3px;box-shadow:0 2px 12px rgba(139,92,246,.25)}
[data-mv-app="voice"] .vc-msg.ai{background:rgba(255,255,255,.05);color:var(--tx-2, #c6cad2);
  align-self:flex-start;border-bottom-left-radius:3px;border:1px solid rgba(255,255,255,.06)}
[data-mv-app="voice"] .vc-msg.ai code{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;
  font-size:12px;background:rgba(139,92,246,.1);color:#c4b5fd;padding:1px 5px;border-radius:4px}
[data-mv-app="voice"] .vc-msg.ai .vc-speak{position:absolute;top:6px;right:6px;background:transparent;
  border:0;color:var(--tx-4, #6d7480);cursor:pointer;font-size:11px;padding:2px 6px;border-radius:4px;
  opacity:0;transition:opacity .15s ease}
[data-mv-app="voice"] .vc-msg.ai:hover .vc-speak{opacity:1}
[data-mv-app="voice"] .vc-msg.ai .vc-speak:hover{color:#8b5cf6;background:rgba(139,92,246,.1)}
[data-mv-app="voice"] .vc-msg.ai .vc-speak.speaking{opacity:1;color:#8b5cf6;
  animation:vcPulse 1.2s ease-in-out infinite}
@keyframes vcPulse{0%,100%{opacity:.5}50%{opacity:1}}
[data-mv-app="voice"] .vc-msg.tool{background:rgba(99,102,241,.06);color:var(--tx-4, #6d7480);
  align-self:flex-start;font-size:11.5px;border:1px solid rgba(99,102,241,.15);
  border-left:3px solid rgba(99,102,241,.4);padding:8px 12px;border-radius:8px;
  display:flex;align-items:center;gap:6px}
[data-mv-app="voice"] .vc-msg.tool .vc-tool-icon{color:#6366f1;font-size:12px}
[data-mv-app="voice"] .vc-msg.welcome{background:transparent;color:var(--tx-3, #9aa1ad);
  align-self:center;text-align:center;font-size:12px;padding:20px 24px;border:none;max-width:100%}
[data-mv-app="voice"] .vc-msg.welcome b{color:var(--tx, #fff);font-weight:640}

/* ---- Thinking indicator ---- */
[data-mv-app="voice"] .vc-thinking{color:var(--tx-4, #6d7480);font-size:12px;padding:6px 18px;
  display:flex;align-items:center;gap:7px}
[data-mv-app="voice"] .vc-thinking .vc-dots{display:flex;gap:3px}
[data-mv-app="voice"] .vc-thinking .vc-dots span{width:5px;height:5px;border-radius:50%;
  background:#8b5cf6;animation:vcDot 1.2s ease-in-out infinite}
[data-mv-app="voice"] .vc-thinking .vc-dots span:nth-child(2){animation-delay:.15s}
[data-mv-app="voice"] .vc-thinking .vc-dots span:nth-child(3){animation-delay:.3s}
@keyframes vcDot{0%,100%{opacity:.3;transform:scale(.8)}50%{opacity:1;transform:scale(1.2)}}

/* ---- Control bar ---- */
[data-mv-app="voice"] .vc-controls{display:flex;flex-direction:column;align-items:center;gap:14px;
  padding:20px 18px 24px;border-top:1px solid rgba(255,255,255,.06);flex:none;
  background:linear-gradient(0deg,rgba(0,0,0,.25),transparent)}
[data-mv-app="voice"] .vc-status-text{font-size:11px;color:var(--tx-4, #6d7480);text-align:center;
  min-height:16px}
[data-mv-app="voice"] .vc-status-text.listening{color:#8b5cf6;font-weight:600}
[data-mv-app="voice"] .vc-status-text.speaking{color:#10b981;font-weight:600}
[data-mv-app="voice"] .vc-btn-row{display:flex;gap:12px;align-items:center}
[data-mv-app="voice"] .vc-mic{width:56px;height:56px;border-radius:50%;border:2px solid rgba(139,92,246,.35);
  background:linear-gradient(135deg,#8b5cf6,#6d28d9);color:#fff;font-size:22px;cursor:pointer;
  display:flex;align-items:center;justify-content:center;box-shadow:0 4px 24px rgba(139,92,246,.4);
  transition:all .2s ease;position:relative}
[data-mv-app="voice"] .vc-mic:hover{box-shadow:0 6px 32px rgba(139,92,246,.6);transform:scale(1.05)}
[data-mv-app="voice"] .vc-mic.active{border-color:#8b5cf6;
  animation:vcMicPulse 1.5s ease-in-out infinite}
@keyframes vcMicPulse{0%,100%{box-shadow:0 0 0 0 rgba(139,92,246,.4)}50%{box-shadow:0 0 0 14px rgba(139,92,246,0)}}
[data-mv-app="voice"] .vc-mic:disabled{opacity:.4;cursor:default;transform:none;filter:none}
[data-mv-app="voice"] .vc-mic .vc-waves{position:absolute;width:100%;height:100%;border-radius:50%;
  border:2px solid rgba(139,92,246,.3);animation:vcWave 1.8s ease-out infinite;pointer-events:none}
[data-mv-app="voice"] .vc-mic .vc-waves:nth-child(2){animation-delay:.6s}
[data-mv-app="voice"] .vc-mic .vc-waves:nth-child(3){animation-delay:1.2s}
@keyframes vcWave{0%{transform:scale(1);opacity:.6}100%{transform:scale(1.8);opacity:0}}
[data-mv-app="voice"] .vc-voice-toggle{width:38px;height:38px;border-radius:50%;border:1px solid rgba(255,255,255,.1);
  background:rgba(255,255,255,.04);color:var(--tx-3, #9aa1ad);font-size:15px;cursor:pointer;
  display:flex;align-items:center;justify-content:center;transition:all .15s ease}
[data-mv-app="voice"] .vc-voice-toggle:hover{background:rgba(255,255,255,.08);color:var(--tx, #fff)}
[data-mv-app="voice"] .vc-voice-toggle.active{color:#10b981;background:rgba(16,185,129,.12);
  border-color:rgba(16,185,129,.3)}
[data-mv-app="voice"] .vc-stop{width:38px;height:38px;border-radius:50%;border:1px solid rgba(242,109,109,.3);
  background:rgba(242,109,109,.1);color:#f26d6d;font-size:13px;cursor:pointer;
  display:flex;align-items:center;justify-content:center;transition:all .15s ease}
[data-mv-app="voice"] .vc-stop:hover{background:rgba(242,109,109,.2)}
[data-mv-app="voice"] .vc-stop:disabled{opacity:.3;cursor:default}

/* ---- Text input fallback ---- */
[data-mv-app="voice"] .vc-text-row{display:flex;gap:6px;width:100%;padding:0 18px}
[data-mv-app="voice"] .vc-text-row input{flex:1;font:inherit;font-size:13px;padding:9px 12px;border-radius:10px;
  background:rgba(255,255,255,.04);color:var(--tx, #fff);
  border:1px solid rgba(255,255,255,.1);transition:all .2s ease}
[data-mv-app="voice"] .vc-text-row input:focus{outline:0;border-color:rgba(139,92,246,.5);
  box-shadow:0 0 0 3px rgba(139,92,246,.12)}
[data-mv-app="voice"] .vc-text-row button{min-height:36px;padding:0 14px;font-size:12.5px;font-weight:600;
  border-radius:10px;border:none;
  background:linear-gradient(135deg,#8b5cf6,#6d28d9);color:#fff;cursor:pointer;
  box-shadow:0 2px 10px rgba(139,92,246,.3);transition:all .2s ease}
[data-mv-app="voice"] .vc-text-row button:hover{filter:brightness(1.1)}
[data-mv-app="voice"] .vc-text-row button:disabled{opacity:.4;cursor:default}
  `;
  const style = document.createElement("style");
  style.textContent = STYLE;
  root.appendChild(style);

  /* ---- Layout ---- */
  const head = document.createElement("div");
  head.className = "vc-head";
  const logo = document.createElement("div");
  logo.className = "vc-logo";
  logo.textContent = "\u{1f399}";
  const titleEl = document.createElement("div");
  titleEl.className = "vc-title";
  titleEl.textContent = "Voice Assistant";
  const modelBadge = document.createElement("span");
  modelBadge.className = "vc-model";
  modelBadge.textContent = (MVDsh.model && MVDsh.model.model) || "AI";
  const statusBadge = document.createElement("span");
  statusBadge.className = "vc-status connected";
  statusBadge.textContent = "Ready";
  head.append(logo, titleEl, modelBadge, statusBadge);

  const msgsEl = document.createElement("div");
  msgsEl.className = "vc-msgs";

  const thinkingEl = document.createElement("div");
  thinkingEl.className = "vc-thinking";
  thinkingEl.innerHTML = '<div class="vc-dots"><span></span><span></span><span></span></div><span></span>';
  thinkingEl.style.display = "none";

  const controls = document.createElement("div");
  controls.className = "vc-controls";
  const statusText = document.createElement("div");
  statusText.className = "vc-status-text";
  statusText.textContent = "Press the microphone or type below";

  const btnRow = document.createElement("div");
  btnRow.className = "vc-btn-row";
  const voiceToggle = document.createElement("button");
  voiceToggle.className = "vc-voice-toggle";
  voiceToggle.innerHTML = "\u{1f50a}";
  voiceToggle.title = "Auto-speak responses";
  voiceToggle.type = "button";
  const micBtn = document.createElement("button");
  micBtn.className = "vc-mic";
  micBtn.innerHTML = "\u{1f3a4}";
  micBtn.title = "Start listening";
  micBtn.type = "button";
  const stopBtn = document.createElement("button");
  stopBtn.className = "vc-stop";
  stopBtn.innerHTML = "\u25a0";
  stopBtn.title = "Stop";
  stopBtn.type = "button";
  stopBtn.disabled = true;
  btnRow.append(voiceToggle, micBtn, stopBtn);

  const textRow = document.createElement("div");
  textRow.className = "vc-text-row";
  const textIn = document.createElement("input");
  textIn.type = "text";
  textIn.placeholder = "Type a message\u2026";
  textIn.setAttribute("aria-label", "Type a message");
  const sendBtn = document.createElement("button");
  sendBtn.textContent = "Send";
  sendBtn.type = "button";
  textRow.append(textIn, sendBtn);

  controls.append(statusText, btnRow, textRow);
  root.append(head, msgsEl, thinkingEl, controls);

  /* ---- State ---- */
  const rpc = (m, p) => window.MVDsh.rpc(m, p || {});
  let aiSessionId = null;
  let aiRunning = false;
  let aiStreamEl = null;
  let aiStreamText = "";
  let aiAutoSpeak = false;
  let aiSpeaking = false;
  let aiCurrentUtterance = null;

  /* ---- Speech Recognition ---- */
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition || null;
  let recognition = null;
  let isListening = false;

  if (SpeechRecognition) {
    recognition = new SpeechRecognition();
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.lang = "en-US";

    recognition.onstart = () => {
      isListening = true;
      micBtn.classList.add("active");
      stopBtn.disabled = false;
      statusText.textContent = "Listening\u2026";
      statusText.className = "vc-status-text listening";
    };

    recognition.onresult = (ev) => {
      let interim = "";
      let final = "";
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        if (ev.results[i].isFinal) final += ev.results[i][0].transcript;
        else interim += ev.results[i][0].transcript;
      }
      if (interim) statusText.textContent = "Hearing: " + interim;
      if (final) {
        statusText.textContent = "Heard: " + final;
        handleUserMessage(final.trim());
      }
    };

    recognition.onerror = (ev) => {
      if (ev.error === "no-speech") { statusText.textContent = "No speech detected. Try again."; }
      else if (ev.error !== "aborted") { statusText.textContent = "Error: " + ev.error; }
      stopListening();
    };

    recognition.onend = () => { stopListening(); };
  }

  function startListening() {
    if (!recognition) { statusText.textContent = "Speech recognition not supported in this browser."; return; }
    synth && synth.cancel();
    try { recognition.start(); } catch { recognition.stop(); setTimeout(() => recognition.start(), 100); }
  }

  function stopListening() {
    isListening = false;
    micBtn.classList.remove("active");
    stopBtn.disabled = true;
    if (recognition) try { recognition.stop(); } catch {}
    if (statusText.className.indexOf("listening") !== -1) {
      statusText.textContent = "Press the microphone or type below";
      statusText.className = "vc-status-text";
    }
  }

  /* ---- Speech Synthesis ---- */
  const synth = window.speechSynthesis || null;

  function speak(text) {
    if (!synth || !text || !text.trim()) return;
    synth.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.rate = 1; u.pitch = 1; u.volume = 1;
    const voices = synth.getVoices();
    const preferred = voices.find((v) => v.lang.startsWith("en") && v.localService);
    if (preferred) u.voice = preferred;
    else { const en = voices.find((v) => v.lang.startsWith("en")); if (en) u.voice = en; }
    u.onstart = () => {
      aiSpeaking = true;
      statusText.textContent = "Speaking\u2026";
      statusText.className = "vc-status-text speaking";
    };
    u.onend = () => {
      aiSpeaking = false;
      aiCurrentUtterance = null;
      statusText.textContent = "Press the microphone or type below";
      statusText.className = "vc-status-text";
      updateSpeakBtns();
    };
    u.onerror = () => { aiSpeaking = false; aiCurrentUtterance = null; updateSpeakBtns(); };
    aiCurrentUtterance = u;
    synth.speak(u);
  }

  function stopSpeaking() { if (synth) synth.cancel(); aiSpeaking = false; aiCurrentUtterance = null;
    statusText.textContent = "Press the microphone or type below";
    statusText.className = "vc-status-text";
    updateSpeakBtns(); }

  function updateSpeakBtns() { document.querySelectorAll(".vc-speak.speaking").forEach((b) => b.classList.remove("speaking")); }

  /* ---- UI helpers ---- */
  function scrollBottom() { msgsEl.scrollTop = msgsEl.scrollHeight; }

  function addWelcome() {
    const w = document.createElement("div");
    w.className = "vc-msg welcome";
    w.innerHTML = "<b>Voice Assistant</b><br>Speak or type to interact with your apps.<br>" +
      "I can create docs, write notes, manage sheets, search mail, and more.";
    msgsEl.appendChild(w);
  }

  function addMsg(role, text) {
    const msg = document.createElement("div");
    msg.className = "vc-msg " + role;
    const textNode = document.createTextNode(text);
    msg.appendChild(textNode);
    if (role === "ai") {
      const speakBtn = document.createElement("button");
      speakBtn.className = "vc-speak";
      speakBtn.innerHTML = "\u{1f50a}";
      speakBtn.title = "Listen to this";
      speakBtn.addEventListener("click", () => {
        if (aiSpeaking && aiCurrentUtterance) stopSpeaking();
        else { speak(text); speakBtn.classList.add("speaking"); }
      });
      msg.appendChild(speakBtn);
    }
    msgsEl.appendChild(msg);
    scrollBottom();
    return msg;
  }

  function addToolMsg(text) {
    const msg = document.createElement("div");
    msg.className = "vc-msg tool";
    const icon = document.createElement("span");
    icon.className = "vc-tool-icon";
    icon.textContent = "\u2699";
    const txt = document.createElement("span");
    txt.textContent = text;
    msg.append(icon, txt);
    msgsEl.appendChild(msg);
    scrollBottom();
  }

  function setThinking(on, text) {
    thinkingEl.style.display = on ? "flex" : "none";
    if (text) thinkingEl.querySelector("span:last-child").textContent = text;
  }

  /* ---- AI Session ---- */
  async function ensureSession() {
    if (aiSessionId) return aiSessionId;
    const v = await rpc("session.create", { agentPreset: "standard" });
    aiSessionId = v.sessionId;
    await rpc("session.selectModel", {
      sessionId: aiSessionId,
      provider: MVDsh.model.provider,
      model: MVDsh.model.model,
    });
    return aiSessionId;
  }

  async function handleUserMessage(text) {
    if (aiRunning || !text) return;
    addMsg("user", text);
    aiRunning = true;
    sendBtn.disabled = true;
    micBtn.disabled = true;
    setThinking(true, "Thinking\u2026");

    try {
      await ensureSession();

      const systemPrompt = "You are the Voice AI assistant inside MagnaVERSE. " +
        "You can take actions across any app using these tools:\n" +
        "- docs_create, docs_read, docs_list, docs_search, docs_append (Documents)\n" +
        "- sheets_read, sheets_set, sheets_find, sheets_list (Sheets)\n" +
        "- notes_create, notes_read, notes_search, notes_list (Notes)\n" +
        "- mail_search, mail_read, mail_list (Mail)\n" +
        "- os_invoke (call any app command directly)\n" +
        "- os_list_apps (list available apps)\n" +
        "- os_open_app (open an app)\n\n" +
        "When the user asks you to do something, use the appropriate tool. " +
        "Keep responses concise and natural — this is a voice conversation. " +
        "After using a tool, briefly confirm what you did.";

      aiStreamEl = addMsg("ai", "");
      aiStreamText = "";

      const off = MVDsh.on((kind, p) => {
        if (kind !== "session/event" || !p || p.sessionId !== aiSessionId) return;
        const ev = p.event;
        if (!ev) return;

        if (ev.type === "assistant/chunk") {
          const c = (ev.data || {}).chunk || {};
          if (c.type === "text-delta" && c.text) {
            aiStreamText += c.text;
            aiStreamEl.firstChild.textContent = aiStreamText;
            scrollBottom();
          }
        } else if (ev.type === "turn/end") {
          const reason = (ev.data || {}).reason || {};
          if (reason.kind === "error") {
            aiStreamText += "\nError: " + ((reason.error && reason.error.message) || "turn failed");
            aiStreamEl.firstChild.textContent = aiStreamText;
          }
        }
      });

      await rpc("session.prompt", {
        sessionId: aiSessionId, mode: "queue",
        content: [{ type: "text", text: systemPrompt + "\n\nUser: " + text }],
      });

      await new Promise((resolve) => {
        const check = MVDsh.on((kind, p) => {
          if (kind !== "session/event" || !p || p.sessionId !== aiSessionId) return;
          const ev = p.event;
          if (ev && (ev.type === "turn/end" || (ev.data || {}).reason)) { check(); resolve(); }
        });
        setTimeout(() => { check(); resolve(); }, 60000);
      });

      off();

      if (aiAutoSpeak && aiStreamText.trim()) {
        speak(aiStreamText);
        const btn = aiStreamEl.querySelector(".vc-speak");
        if (btn) btn.classList.add("speaking");
      }
    } catch (e) {
      addMsg("ai", "Error: " + e.message);
    } finally {
      aiRunning = false;
      sendBtn.disabled = false;
      micBtn.disabled = false;
      setThinking(false);
    }
  }

  /* ---- Tool routing ---- */
  async function routeToolCall(name, args) {
    if (name.startsWith("docs_")) return host.invoke(name.replace("docs_", ""), args);
    if (name.startsWith("sheets_")) return host.invoke(name.replace("sheets_", ""), args);
    if (name.startsWith("notes_")) return host.invoke(name.replace("notes_", ""), args);
    if (name.startsWith("mail_")) return host.invoke(name.replace("mail_", ""), args);
    if (name === "os_invoke") return host.invoke(args.command, args.args || {});
    if (name === "os_list_apps") return rpc("session.prompt", { content: "list apps" });
    if (name === "os_open_app") return rpc("session.prompt", { content: "open " + (args.app || "") });
    return null;
  }

  /* ---- Wire up ---- */
  addWelcome();

  micBtn.addEventListener("click", () => {
    if (isListening) stopListening();
    else startListening();
  });

  stopBtn.addEventListener("click", () => {
    stopListening();
    stopSpeaking();
  });

  voiceToggle.addEventListener("click", () => {
    aiAutoSpeak = !aiAutoSpeak;
    voiceToggle.classList.toggle("active", aiAutoSpeak);
    voiceToggle.title = aiAutoSpeak ? "Auto-speak: ON" : "Auto-speak: OFF";
  });

  sendBtn.addEventListener("click", () => {
    const text = textIn.value.trim();
    if (text) { textIn.value = ""; handleUserMessage(text); }
  });

  textIn.addEventListener("keydown", (ev) => {
    if (ev.key === "Enter" && !ev.shiftKey) {
      ev.preventDefault();
      const text = textIn.value.trim();
      if (text) { textIn.value = ""; handleUserMessage(text); }
    }
  });

  /* Preload voices */
  if (synth) synth.getVoices();

  /* Return unmount */
  return function unmount() {
    if (recognition) try { recognition.stop(); } catch {}
    if (synth) synth.cancel();
  };
}
