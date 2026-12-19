// @ts-nocheck
import { uuid } from "@opencode/util/uuid"
import { delegatorInstructions, liveInstructions, tools } from "./spec"
import {
  canJoinVoiceTransport,
  canSendVoiceTransport,
  createVoiceTransportState,
  transitionVoiceTransport,
  type VoiceTransportEffect,
  type VoiceTransportEvent,
} from "./transport-machine"
import { VoiceFailure, type VoiceClientEvent } from "./transport"
import type { OpenCodeClient } from "@opencode/client/promise"

/** Gemini Live native websocket transport (direct Gemini connection). */
export class GeminiLiveTransport {
  private readonly abort = new AbortController()
  private ws?: WebSocket
  private audio: any = new Audio()
  private context: any = new (globalThis as any).AudioContext({ sampleRate: 24000 })
  private state: any = createVoiceTransportState()
  private joined = (() => { let resolve!: () => void; let reject!: (r?: any) => void; const promise = new Promise<void>((res, rej) => { resolve = res; reject = rej }); return { promise, resolve, reject } })()
  private released = (() => { let resolve!: () => void; let reject!: (r?: any) => void; const promise = new Promise<void>((res, rej) => { resolve = res; reject = rej }); return { promise, resolve, reject } })()
  private stream?: MediaStream
  private processor?: any
  private source?: any
  private input?: any
  private output?: any
  private samples: any = new Float32Array(256)
  private joinTimer?: any
  private closeTimer?: any
  private levelTimer?: any
  private playing = false
  private playingCount = 0
  private model = "gemini-2.5-flash-native-audio-latest"
  private apiKey = ""
  private pendingToolName = new Map<string, string>()
  private pendingToolCount = 0
  private playHangUntil = 0

  constructor(
    private readonly inputOptions: {
      voice: OpenCodeClient["experimental"]["voice"]
      event: (event: any) => void
      levels: (input: number, output: number) => void
      dropped: () => void
    },
  ) {
    this.audio.autoplay = true
  }

  get signal() { return this.abort.signal }
  get canSend() { return canSendVoiceTransport(this.state) }

  join(viewing: { id: string; title?: string }, tail: string) {
    if (!canJoinVoiceTransport(this.state)) return Promise.reject(new VoiceFailure("connection"))
    this.dispatch({ type: "join", viewing, tail } as any)
    return this.joined.promise
  }

  send(event: VoiceClientEvent) {
    if (!this.canSend || !this.ws || this.ws.readyState !== WebSocket.OPEN) throw new VoiceFailure("dropped")
    if (event.type === "response.item.create") {
      const item: any = (event as any).item
      if (item?.type === "function_call_output") {
        const name = this.pendingToolName.get(item.call_id) || "opencode_ask"
        console.error("[gemini-live] toolResponse:", name, item.call_id)
        this.ws.send(JSON.stringify({
          toolResponse: { functionResponses: [{ id: item.call_id, name, response: { output: item.output } }] }
        }))
        this.pendingToolCount = Math.max(0, this.pendingToolCount - 1)
        // keep mic muted briefly so Gemini's answer isn't interrupted by our own mic pickup
        this.playHangUntil = Date.now() + 1500
      }
    }
  }

  mute(muted: boolean) { this.stream?.getAudioTracks().forEach((t) => (t.enabled = !muted)) }
  instructions(_instructions: string) {}
  close() { this.dispatch({ type: "close" } as any); return this.released.promise }

  private dispatch(event: VoiceTransportEvent | any) {
    const next = transitionVoiceTransport(this.state, event)
    this.state = next.state
    next.effects.forEach((effect: any) => this.perform(effect))
  }

  private perform(effect: VoiceTransportEffect | any) {
    if (effect.type === "join.timer.start") { this.joinTimer = setTimeout(() => this.dispatch({ type: "join.timeout" }), effect.ms); return }
    if (effect.type === "join.timer.clear") return clearTimeout(this.joinTimer)
    if (effect.type === "disconnect.timer.start" || effect.type === "disconnect.timer.clear") return
    if (effect.type === "prepare.offer") { void this.prepare().catch(() => this.dispatch({ type: "step.failed", step: "offer", reason: "connection" })); return }
    if (effect.type === "negotiate") { void this.negotiate(effect.viewing, effect.tail).catch(() => this.dispatch({ type: "step.failed", step: "negotiating", reason: "connection" })); return }
    if (effect.type === "acquire.mic") { void this.acquireMic().catch(() => this.dispatch({ type: "step.failed", step: "mic", reason: "connection" })); return }
    if (effect.type === "attach.remote.track") return
    if (effect.type === "meter.start") {
      this.levelTimer = setInterval(() => this.inputOptions.levels(this.level(this.input), this.level(this.output)), effect.ms)
      return
    }
    if (effect.type === "stop.media") {
      this.stream?.getTracks().forEach((t) => t.stop())
      try { this.processor?.disconnect() } catch {}
      try { this.source?.disconnect() } catch {}
      this.audio.pause(); this.audio.srcObject = null
      clearInterval(this.levelTimer); this.abort.abort(); return
    }
    if (effect.type === "close.handshake.start") { this.closeTimer = setTimeout(() => this.dispatch({ type: "close.timeout" }), effect.ms); try { this.ws?.close() } catch {}; this.dispatch({ type: "channel.closed" }); return }
    if (effect.type === "close.timer.clear") return clearTimeout(this.closeTimer)
    if (effect.type === "release.peer") { try { this.ws?.close() } catch {}; void this.context.close().catch(() => undefined).then(() => this.dispatch({ type: "peer.released" })); return }
    if (effect.type === "forward.event") return this.inputOptions.event(effect.event)
    if (effect.type === "join.resolve") return this.joined.resolve()
    if (effect.type === "join.reject") return this.joined.reject(new VoiceFailure(effect.reason))
    this.released.resolve()
  }

  private getKey() {
    const env = (globalThis as any).process?.env || {}
    const k = localStorage.getItem("opencode.gemini.api_key") || (globalThis as any).__GEMINI_API_KEY__ || env.GEMINI_API_KEY || env.GOOGLE_GENERATIVE_AI_API_KEY || ""
    return String(k || "").trim()
  }

  private async prepare() {
    await this.context.resume()
    this.apiKey = this.getKey()
    if (!this.apiKey) {
      return this.dispatch({ type: "step.failed", step: "offer", reason: "unavailable" })
    }
    this.dispatch({ type: "offer.ready", iceComplete: true })
  }

  private async negotiate(viewing: { id: string; title?: string }, tail: string) {
    const url = `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=${encodeURIComponent(this.apiKey)}`
    const ws = new WebSocket(url)
    this.ws = ws
    ws.onmessage = async (ev: MessageEvent) => {
      const raw = typeof ev.data === "string" ? ev.data : await (ev.data as Blob).text()
      console.error("[gemini-live] msg:" + raw?.slice(0, 100))
      this.onMessage(raw)
    }
    ws.onerror = () => {
      console.error("[gemini-live] ws error")
      this.dispatch({ type: "step.failed", step: "negotiating", reason: "connection" })
    }
    ws.onclose = (e) => {
      console.error("[gemini-live] ws close:" + e.code)
      this.dispatch({ type: "channel.closed" })
    }
    await new Promise<void>((resolve, reject) => {
      ws.onopen = () => {
        console.error("[gemini-live] ws open")
        resolve()
      }
      ws.onerror = (e) => {
        console.error("[gemini-live] ws error during open")
        reject(new Error("ws"))
      }
    })

    const sanitize = (v: any): any => {
      if (Array.isArray(v)) return v.map(sanitize)
      if (!v || typeof v !== "object") return v
      const out: any = {}
      for (const [k, val] of Object.entries(v)) {
        if (k === "additionalProperties" || k === "strict") continue
        out[k] = sanitize(val)
      }
      return out
    }

    const setup = {
      setup: {
        model: `models/${this.model}`,
        generationConfig: { responseModalities: ["AUDIO"] },
        systemInstruction: { parts: [{ text: `${liveInstructions}\n${delegatorInstructions(viewing, tail)}` }] },
        tools: [{ functionDeclarations: tools.map((t: any) => sanitize({ name: t.name, description: t.description, parameters: t.parameters })) }],
        realtimeInputConfig: { automaticActivityDetection: { disabled: false } },
        inputAudioTranscription: {},
        outputAudioTranscription: {},
      }
    }
    console.error("[gemini-live] sending setup")
    ws.send(JSON.stringify(setup))
    this.dispatch({ type: "answer.applied" })
  }

  private async acquireMic() {
    try {
      console.error("[gemini-live] mic: requesting")
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } })
      console.error("[gemini-live] mic: granted")
      this.stream = stream
      this.input = this.analyser(stream)
      const ctx: any = new (globalThis as any).AudioContext({ sampleRate: 16000 })
      const source = ctx.createMediaStreamSource(stream)
      const proc = ctx.createScriptProcessor(4096, 1, 1)
      proc.onaudioprocess = (e: any) => {
        if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return
        // half-duplex: don't send mic while model audio is playing / tool is pending (prevents echo/feedback)
        const nowMs = Date.now()
        if (this.pendingToolCount > 0) { this.playHangUntil = nowMs + 800; return }
        if (this.playingCount > 0 && this.activeSources.length > 0) { this.playHangUntil = nowMs + 600; return }
        if (this.playingCount > 0 && this.activeSources.length === 0) this.playingCount = 0
        if (nowMs < this.playHangUntil) return
        const input = e.inputBuffer.getChannelData(0)
        const pcm = new Int16Array(input.length)
        for (let i = 0; i < input.length; i++) { const s = Math.max(-1, Math.min(1, input[i])); pcm[i] = s < 0 ? s * 0x8000 : s * 0x7fff }
        const bytes = new Uint8Array(pcm.buffer)
        let bin = ""
        for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i])
        const b64 = btoa(bin)
        this.ws.send(JSON.stringify({ realtimeInput: { audio: { data: b64, mimeType: "audio/pcm;rate=16000" } } }))
      }
      source.connect(proc); proc.connect(ctx.destination)
      this.source = source; this.processor = proc
      this.dispatch({ type: "mic.ready" })
      console.error("[gemini-live] mic: ready")
    } catch (e) {
      console.error("[gemini-live] mic: failed")
      this.dispatch({ type: "step.failed", step: "mic", reason: "connection" })
    }
  }

  private noteUser(text: string) {
    const t = String(text || "").trim()
    if (!t) return
    const last = this.userTail[this.userTail.length - 1]
    if (last && !/[.!?]$/.test(last)) this.userTail[this.userTail.length - 1] = (last + " " + t).trim()
    else this.userTail.push(t)
    if (this.userTail.length > 20) this.userTail.splice(0, this.userTail.length - 20)
    this.userPending = (this.userPending + " " + t).trim()
    if (/[.!?]$/.test(this.userPending) || this.userPending.length >= 60) this.userPending = ""
  }

  private noteModel(text: string) {
    const t = String(text || "").trim()
    if (!t) return
    const last = this.modelTail[this.modelTail.length - 1]
    if (last && !/[.!?]$/.test(last)) this.modelTail[this.modelTail.length - 1] = (last + " " + t).trim()
    else this.modelTail.push(t)
    if (this.modelTail.length > 20) this.modelTail.splice(0, this.modelTail.length - 20)
    this.modelPending = (this.modelPending + " " + t).trim()
    if (/[.!?]$/.test(this.modelPending) || this.modelPending.length >= 80) this.modelPending = ""
  }

  private emitToolCalls(calls: Array<{ call_id: string; name: string; arguments: string }>) {
    if (!calls.length) return
    this.toolCallThisTurn = true
    const responseID = "resp_" + uuid()
    // Gemini Live doesn't emit OpenAI-style delegation events; synthesize one so OpenCode executes the tool.
    this.inputOptions.event({ type: "session.delegation.created", delegation: { id: responseID, target: "opencode" } } as any)
    this.inputOptions.event({ type: "response.event", delegation_id: responseID, event: { type: "response.created", response: { id: responseID } } } as any)
    for (const call of calls) {
      this.inputOptions.event({ type: "response.event", delegation_id: responseID, event: { type: "response.output_item.done", response_id: responseID, item: { type: "function_call", call_id: call.call_id, name: call.name, arguments: call.arguments } } } as any)
    }
    this.inputOptions.event({ type: "response.event", delegation_id: responseID, event: { type: "response.completed", response: { id: responseID } } } as any)
  }

  private maybeFallbackSend() {
    const model = (this.modelPending + " " + this.modelTail.slice(-2).join(" ")).toLowerCase()
    const saidAck = ["trimit", "sending", "verific", "checking", "procesez", "moment", "caut", "looking"].some((x) => model.includes(x))
    const saidSend = ["trimit", "am trimis", "sending", "sent"].some((x) => model.includes(x))
    if (!saidAck || !saidSend) return
    const user = this.userTail.slice(-3).join(" ").trim()
    if (user.length < 8) return
    const lower = user.toLowerCase().replace(/[?.! ]+$/, "")
    if (/^(cum|ce|care|de ce|why|how|what|who|cand|when|unde|where)\b/.test(lower)) return
    const id = "fc_fallback_" + uuid()
    this.pendingToolName.set(id, "send_message")
    this.pendingToolCount++
    console.error("[gemini-live] FALLBACK: no tool call, auto-sending:", user.slice(0, 180))
    this.emitToolCalls([{ call_id: id, name: "send_message", arguments: JSON.stringify({ text: user }) }])
  }

  private onMessage(raw: string) {
    let msg: any
    try { msg = JSON.parse(raw) } catch { return }
    if (msg.setupComplete || msg.setup_complete) {
      console.error("[gemini-live] setupComplete")
      this.dispatch({ type: "channel.message", event: { type: "session.started" } } as any)
      return
    }
    const sc = msg.serverContent || msg.server_content || {}
    const inp = sc.inputTranscription?.text || sc.input_transcription?.text
    if (inp) {
      this.noteUser(inp)
      this.inputOptions.event({ type: "session.input_transcript.delta", delta: inp })
    }
    const out = sc.outputTranscription?.text || sc.output_transcription?.text
    if (out) {
      this.noteModel(out)
      this.inputOptions.event({ type: "session.output_transcript.delta", delta: out })
    }
    const interrupted = sc.interrupted
    if (interrupted) {
      for (const src of this.activeSources) { try { src.stop() } catch {} }
      this.activeSources = []
      this.playingCount = 0
      this.nextPlayTime = 0
      this.playHangUntil = 0
    }
    const parts = sc.modelTurn?.parts || sc.model_turn?.parts || []
    for (const p of parts) {
      const inline = p.inlineData?.data || p.inline_data?.data
      if (inline) void this.playPcmBase64(inline)
    }
    const toolCall = msg.toolCall || msg.tool_call
    const fnCalls = toolCall?.functionCalls || toolCall?.function_calls
    if (fnCalls) {
      const calls = fnCalls.map((fc: any) => {
        this.pendingToolName.set(fc.id, fc.name)
        this.pendingToolCount++
        console.error("[gemini-live] toolCall:", fc.name, fc.id)
        return { call_id: fc.id, name: fc.name, arguments: JSON.stringify(fc.args || {}) }
      })
      this.emitToolCalls(calls)
    }
    if (sc.turnComplete || sc.turn_complete) {
      const hadTool = this.toolCallThisTurn
      this.toolCallThisTurn = false
      if (!hadTool) this.maybeFallbackSend()
      this.userPending = ""
      this.modelPending = ""
    }
  }

  private activeSources: any[] = []
  private nextPlayTime = 0
  private playHangUntil = 0
  private userTail: string[] = []
  private modelTail: string[] = []
  private userPending = ""
  private modelPending = ""
  private toolCallThisTurn = false
  private async playPcmBase64(b64: string) {
    const bin = atob(b64)
    const bytes = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
    const i16 = new Int16Array(bytes.buffer)
    const buf = this.context.createBuffer(1, i16.length, 24000)
    const ch = buf.getChannelData(0)
    for (let i = 0; i < i16.length; i++) ch[i] = i16[i] / 32768
    const src = this.context.createBufferSource()
    src.buffer = buf
    const an = this.context.createAnalyser(); an.fftSize = 256; this.output = an
    src.connect(an); an.connect(this.context.destination)
    this.playingCount++
    this.activeSources.push(src)
    src.onended = () => {
      this.playingCount = Math.max(0, this.playingCount - 1)
      this.activeSources = this.activeSources.filter((s) => s !== src)
    }
    const now = this.context.currentTime || 0
    const startAt = Math.max(now, this.nextPlayTime || 0)
    src.start(startAt)
    this.nextPlayTime = startAt + buf.duration
  }

  private analyser(stream: MediaStream) {
    const source = this.context.createMediaStreamSource(stream)
    const node = this.context.createAnalyser()
    node.fftSize = 256
    source.connect(node)
    return node
  }

  private level(node?: any) {
    if (!node) return 0
    node.getFloatTimeDomainData(this.samples)
    let sum = 0
    for (const v of this.samples as any) sum += v * v
    return Math.sqrt(sum / this.samples.length)
  }
}
