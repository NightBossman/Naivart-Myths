// Moduł płynnie zmienia muzykę i odtwarza sygnały z jednego banku.
import menu from "./menu.ogg";
import village from "./village.ogg";
import battle from "./battle.ogg";
import signals from "./signals.ogg";
import defaults from "./mix.json";

const tracks = { menu, village, battle };
export type Theme = keyof typeof tracks;
export type Mix = typeof defaults;

// Każdy sygnał zajmuje sekundę razem z wybrzmieniem, patrz HAK-012.
const offsets = {
  open: 0, close: 1, on: 2, off: 3, confirm: 4, error: 5,
  warning: 6, found: 7, load: 8, back: 9, show: 10, hide: 11,
};
export type Signal = keyof typeof offsets;

function fade(node: GainNode, level: number, seconds = 0.035) {
  const now = node.context.currentTime;
  const gain = node.gain;
  const current = gain.value;
  gain.cancelScheduledValues(now);
  gain.setValueAtTime(current, now);
  gain.linearRampToValueAtTime(level, now + seconds);
}

class Player {
  readonly context = new AudioContext();
  private master = this.context.createGain();
  private music = this.context.createGain();
  private effects = this.context.createGain();
  private bank?: Promise<AudioBuffer>;
  private playing?: { theme: Theme; source: AudioBufferSourceNode; gain: GainNode };
  private loading = false;
  private latest = 0;
  private lastSignal?: Signal;
  private lastStart = 0;

  constructor() {
    this.music.connect(this.master);
    this.effects.connect(this.master);
    this.master.connect(this.context.destination);
    this.adjust(true);
  }

  adjust(initial = false) {
    const set = (node: GainNode, level: number) => {
      if (initial) node.gain.value = level / 100;
      else fade(node, level / 100);
    };
    set(this.master, mix.muted ? 0 : mix.master);
    set(this.music, mix.music);
    set(this.effects, mix.effects);
  }

  private async decode(url: string) {
    const response = await fetch(url);
    if (!response.ok) throw new Error(response.statusText);
    return this.context.decodeAudioData(await response.arrayBuffer());
  }

  async signal(signal: Signal) {
    const id = ++this.latest;
    if (mix.muted || !mix.master || !mix.effects) return;
    try {
      this.bank ??= this.decode(signals);
      const buffer = await this.bank;
      if (id !== this.latest) return;
      const now = this.context.currentTime;
      if (signal === this.lastSignal && now - this.lastStart < 0.12) return;
      this.lastSignal = signal;
      this.lastStart = now;
      const source = this.context.createBufferSource();
      source.buffer = buffer;
      source.connect(this.effects);
      source.start(0, offsets[signal], 1);
    } catch {
      this.bank = undefined;
    }
  }

  async followTheme() {
    if (this.loading || this.playing?.theme === theme) return;
    const target = theme;
    this.loading = true;
    try {
      const buffer = await this.decode(tracks[target]);
      if (target !== theme) return;
      const source = this.context.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      const gain = this.context.createGain();
      gain.gain.value = 0;
      source.connect(gain).connect(this.music);
      const transition = 0.8;
      source.start();
      fade(gain, 1, transition);
      if (this.playing) {
        fade(this.playing.gain, 0, transition);
        this.playing.source.stop(this.context.currentTime + transition);
      }
      this.playing = { theme: target, source, gain };
    } catch {
      // Awaria odtwarzania nie może zablokować obsługi gry.
    } finally {
      this.loading = false;
      if (target !== theme) void this.followTheme();
    }
  }
}

let player: Player | undefined;
let theme: Theme = "menu";
let mix = defaults;

// Wywołanie bezpośrednio z gestu użytkownika, patrz HAK-011.
export function wake() {
  try {
    player ??= new Player();
    if (player.context.state !== "running") void player.context.resume().catch(() => {});
    void player.followTheme();
  } catch {
    // Gra pozostaje dostępna również bez urządzenia dźwiękowego.
  }
}

export function play(signal: Signal) {
  void player?.signal(signal);
}

export function setMix(value: Mix) {
  mix = value;
  player?.adjust();
}

export function setTheme(value: Theme) {
  theme = value;
  void player?.followTheme();
}
