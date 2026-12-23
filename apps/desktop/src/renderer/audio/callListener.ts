import { PhraseCutter, samplesToWav } from "../../shared/interpreter";

const RATE = 16_000;
const BLOCK = 2_048;
/** Sound kept from before a phrase was noticed, so its first syllable is not lost. */
const LEAD_BLOCKS = 4;

function toBase64(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i += 0x8000) out += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(out);
}

/** Names of sound inputs that carry what the computer plays. */
const PLAYBACK_INPUT = /monitor|stereo mix|what u hear|blackhole|loopback|soundflower/i;

/** The sound the computer is playing: the other side of any call, in any program. */
async function computerSound(platform: string): Promise<MediaStream> {
  if (platform === "win32") {
    const stream = await navigator.mediaDevices.getDisplayMedia({ audio: true, video: true });
    stream.getVideoTracks().forEach((t) => { t.stop(); stream.removeTrack(t); });
    if (stream.getAudioTracks().length === 0) throw new Error("Windows did not give the computer's sound.");
    return stream;
  }
  // The names of inputs are shown only after a permission for sound was given once.
  let inputs = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "audioinput");
  if (inputs.every((d) => !d.label)) {
    (await navigator.mediaDevices.getUserMedia({ audio: true })).getTracks().forEach((t) => t.stop());
    inputs = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "audioinput");
  }
  const input = inputs.find((d) => PLAYBACK_INPUT.test(d.label));
  if (!input) {
    throw new Error(
      platform === "darwin"
        ? "On a Mac the computer's sound can be heard only through a loopback sound device, and none was found."
        : "No input that carries the computer's sound was found (a \"Monitor of\" device).",
    );
  }
  return navigator.mediaDevices.getUserMedia({
    audio: { deviceId: { exact: input.deviceId }, echoCancellation: false, noiseSuppression: false, autoGainControl: false },
  });
}

/**
 * Listens to the computer's sound, cuts it into phrases and hands each one over as a WAV recording.
 * It also plays the spoken translation, and does not listen while that plays: otherwise the
 * program would hear and translate its own voice.
 */
export class CallListener {
  private stream: MediaStream | null = null;
  private ctx: AudioContext | null = null;
  private node: ScriptProcessorNode | null = null;
  private muted = 0;
  private playing: HTMLAudioElement | null = null;
  private queue: string[] = [];
  private session = 0;

  constructor(private readonly onPhrase: (wavBase64: string) => void) {}

  public get listening(): boolean {
    return this.stream !== null;
  }

  public async start(platform: string): Promise<void> {
    this.stop();
    const session = ++this.session;
    const stream = await computerSound(platform);
    if (session !== this.session) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }
    this.stream = stream;
    const ctx = new AudioContext({ sampleRate: RATE });
    this.ctx = ctx;
    const node = ctx.createScriptProcessor(BLOCK, 1, 1);
    this.node = node;
    const cutter = new PhraseCutter();
    const lead: Float32Array[] = [];
    let phrase: Float32Array[] | null = null;
    let heard = 0;

    node.onaudioprocess = (ev) => {
      const block = new Float32Array(ev.inputBuffer.getChannelData(0));
      heard += block.length;
      if (this.muted > 0 || this.playing) {
        cutter.reset();
        phrase = null;
        lead.length = 0;
        return;
      }
      let sum = 0;
      for (const v of block) sum += v * v;
      const event = cutter.push(Math.sqrt(sum / block.length), (heard / ctx.sampleRate) * 1000);
      if (event === "start") phrase = [...lead];
      phrase?.push(block);
      lead.push(block);
      if (lead.length > LEAD_BLOCKS) lead.shift();
      if (event === "drop") phrase = null;
      if (event === "cut" && phrase) {
        const all = new Float32Array(phrase.reduce((n, b) => n + b.length, 0));
        let at = 0;
        for (const b of phrase) { all.set(b, at); at += b.length; }
        phrase = null;
        this.onPhrase(toBase64(samplesToWav(all, ctx.sampleRate)));
      }
    };
    const silent = ctx.createGain();
    silent.gain.value = 0;
    ctx.createMediaStreamSource(stream).connect(node);
    node.connect(silent).connect(ctx.destination);
    // The person unplugged the device, or the system took the sound away.
    stream.getAudioTracks()[0]?.addEventListener("ended", () => { if (session === this.session) this.stop(); });
  }

  public stop(): void {
    this.session++;
    if (this.node) this.node.onaudioprocess = null;
    this.node?.disconnect();
    this.node = null;
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    void this.ctx?.close();
    this.ctx = null;
    this.queue = [];
    this.playing?.pause();
    this.playing = null;
    this.muted = 0;
  }

  /** The computer's own voice started or stopped speaking a translation. */
  public setMuted(on: boolean): void {
    this.muted = Math.max(0, this.muted + (on ? 1 : -1));
  }

  /** Plays spoken translations one after another. */
  public say(audioBase64: string): void {
    if (!this.stream) return;
    this.queue.push(audioBase64);
    // Far behind the speaker: the oldest lines are left to the subtitles.
    while (this.queue.length > 2) this.queue.shift();
    if (!this.playing) this.playNext();
  }

  private playNext(): void {
    const next = this.queue.shift();
    if (!next || !this.stream) {
      this.playing = null;
      return;
    }
    const el = new Audio(`data:audio/${next.startsWith("UklGR") ? "wav" : "mp3"};base64,${next}`);
    this.playing = el;
    const done = () => { if (this.playing === el) this.playNext(); };
    el.onended = done;
    void el.play().catch(done);
  }
}
