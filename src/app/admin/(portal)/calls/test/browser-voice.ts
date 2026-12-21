/**
 * Talking to the agent in the browser: the Web Speech API listens through the
 * microphone and reads the agent's replies aloud. It follows the phone call's
 * rules: listening starts after the agent finishes speaking, ends when the
 * guest pauses, and gives up after 6 seconds of silence, like Twilio's Gather.
 * Chrome and Edge support both halves; Firefox has no speech recognition.
 */

/** Same as the phone call's Gather `timeout`: seconds to wait for the guest to start talking. */
const SILENCE_MS = 6_000;

// Speech recognition isn't in TypeScript's DOM types yet (browsers ship it prefixed).
type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
};
type RecognitionClass = new () => Recognition;

function recognitionClass(): RecognitionClass | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: RecognitionClass; webkitSpeechRecognition?: RecognitionClass };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function voiceSupported() {
  return Boolean(recognitionClass()) && typeof window !== "undefined" && "speechSynthesis" in window;
}

/** What happened when we listened: the words heard ("" = silence), or why there are none. */
export type Heard = { text: string } | { cancelled: true } | { error: string };

async function loadVoices(): Promise<SpeechSynthesisVoice[]> {
  const now = speechSynthesis.getVoices();
  if (now.length) return now;
  // Chrome fills the list asynchronously after the page loads.
  return new Promise((resolve) => {
    const done = () => resolve(speechSynthesis.getVoices());
    speechSynthesis.addEventListener("voiceschanged", done, { once: true });
    setTimeout(done, 1_500);
  });
}

/** The most natural voice the browser has for the language, preferring a woman's voice like the phone's. */
export async function pickVoice(language: string): Promise<SpeechSynthesisVoice | null> {
  const lang = language.toLowerCase();
  const base = lang.slice(0, 2);
  const voices = (await loadVoices()).filter((v) => v.lang.replace("_", "-").toLowerCase().startsWith(base));
  const score = (v: SpeechSynthesisVoice) =>
    (v.lang.replace("_", "-").toLowerCase() === lang ? 4 : 0) +
    (/natural|online|google/i.test(v.name) ? 2 : 0) +
    (/female|swara|neerja|dhwani|lekha|heera|kalpana|aditi|veena/i.test(v.name) ? 1 : 0);
  return voices.sort((a, b) => score(b) - score(a))[0] ?? null;
}

export class BrowserVoice {
  private recognition: Recognition | null = null;
  // Utterances are kept referenced until they finish: Chrome can drop the end event of a collected one.
  private utterances: SpeechSynthesisUtterance[] = [];
  private finishSpeaking: (() => void) | null = null;

  /** Reads `text` aloud and resolves when it has been spoken (or was stopped). */
  async speak(text: string, voice: SpeechSynthesisVoice): Promise<void> {
    this.stopSpeaking();
    // Chrome cuts off long utterances after about 15 seconds, so speak sentence by sentence.
    const sentences = text.split(/(?<=[.!?।])\s+/).map((s) => s.trim()).filter(Boolean);
    if (!sentences.length) return;
    let finish!: () => void;
    const done = new Promise<void>((resolve) => (finish = resolve));
    this.finishSpeaking = finish;
    this.utterances = sentences.map((sentence, i) => {
      const u = new SpeechSynthesisUtterance(sentence);
      u.voice = voice;
      u.lang = voice.lang;
      if (i === sentences.length - 1) u.onend = u.onerror = () => finish();
      return u;
    });
    for (const u of this.utterances) speechSynthesis.speak(u);
    await done;
    // A newer speak() may have started meanwhile; leave its state alone.
    if (this.finishSpeaking === finish) {
      this.finishSpeaking = null;
      this.utterances = [];
    }
  }

  /**
   * Listens for one reply in `language`. `onWords` gets the words as they are
   * recognised. Resolves with the reply once the speaker pauses, with "" after
   * 6 seconds without speech, or with an error or cancellation.
   */
  listen(language: string, onWords: (words: string) => void): Promise<Heard> {
    this.stopListening();
    const Rec = recognitionClass();
    if (!Rec) return Promise.resolve({ error: "This browser can't listen. Use Chrome or Edge." });
    const rec = new Rec();
    rec.lang = language;
    rec.continuous = false; // ends at the first pause, like the phone's speechTimeout="auto"
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    this.recognition = rec;

    return new Promise<Heard>((resolve) => {
      let words = "";
      let heardSpeech = false;
      let settled = false;
      const settle = (result: Heard) => {
        if (settled) return;
        settled = true;
        clearTimeout(silence);
        if (this.recognition === rec) this.recognition = null;
        resolve(result);
      };
      const silence = setTimeout(() => {
        if (heardSpeech) return;
        rec.abort();
        settle({ text: "" });
      }, SILENCE_MS);

      rec.onresult = (e) => {
        heardSpeech = true;
        words = Array.from(e.results, (r) => r[0]?.transcript ?? "").join(" ").replace(/\s+/g, " ").trim();
        onWords(words);
      };
      rec.onerror = (e) => {
        if (e.error === "no-speech") settle({ text: "" });
        else if (e.error === "aborted") settle({ cancelled: true });
        else if (e.error === "not-allowed" || e.error === "service-not-allowed")
          settle({ error: "The microphone is blocked. Allow it for this site (the icon in the address bar), then try again." });
        else if (e.error === "audio-capture") settle({ error: "No microphone was found." });
        else if (e.error === "network") settle({ error: "Speech recognition needs an internet connection." });
        else if (e.error === "language-not-supported") settle({ error: `This browser can't recognise ${language}.` });
        else settle({ error: `Speech recognition stopped (${e.error}).` });
      };
      rec.onend = () => settle({ text: words });
      try {
        rec.start();
      } catch {
        settle({ error: "Could not start the microphone." });
      }
    });
  }

  stopSpeaking() {
    if (typeof window !== "undefined" && "speechSynthesis" in window) speechSynthesis.cancel();
    const finish = this.finishSpeaking;
    this.finishSpeaking = null;
    this.utterances = [];
    finish?.();
  }

  stopListening() {
    this.recognition?.abort();
    this.recognition = null;
  }

  stop() {
    this.stopSpeaking();
    this.stopListening();
  }
}
