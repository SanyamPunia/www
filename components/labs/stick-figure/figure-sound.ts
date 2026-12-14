/**
 * What the figure sounds like, synthesised rather than fetched, on
 * `crack-sound.ts`'s shape: one context, one buffer of noise, a filtered burst
 * per event. Four sounds, all short and quiet:
 *
 * - **a grab** is a snag of cloth, a narrow tick of noise,
 * - **a throw** is a whoosh, a band of noise that sweeps up and back down,
 *   louder and longer the harder the throw,
 * - **a landing** is a body on a floor: a low sine that drops in pitch under a
 *   short muffled slap, scaled by how fast it hit. The head knocks a little
 *   higher,
 * - **getting up** is a quick rising swish, and a foot set down is a soft tap.
 *
 * The page fetches nothing for any of it.
 */

let ctx: AudioContext | null = null;
let noise: AudioBuffer | null = null;

/** the ceiling on any one sound, since a portfolio is not a game */
const GAIN = 0.2;

function ensure(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!ctx) {
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!Ctor) return null;
    ctx = new Ctor();
  }
  if (!noise) {
    const length = Math.floor(ctx.sampleRate * 0.5);
    noise = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
  }
  return ctx;
}

/** Unlock the clock on a press, so the sounds after it can play. See `poke-sound.ts` */
export function armFigure(): void {
  const audio = ensure();
  if (audio && audio.state === "suspended") void audio.resume();
}

function running(): AudioContext | null {
  const audio = ensure();
  return audio && audio.state === "running" ? audio : null;
}

/** a burst of noise through one filter, its frequency moving through `hz` */
function hiss(
  audio: AudioContext,
  type: BiquadFilterType,
  hz: readonly number[],
  q: number,
  life: number,
  gain: number,
  attack = 0.003,
): void {
  if (!noise) return;
  const at = audio.currentTime;
  const source = audio.createBufferSource();
  source.buffer = noise;
  source.playbackRate.value = 0.8 + Math.random() * 0.4;
  const filter = audio.createBiquadFilter();
  filter.type = type;
  filter.Q.value = q;
  filter.frequency.setValueAtTime(hz[0], at);
  hz.slice(1).forEach((f, i) => {
    filter.frequency.exponentialRampToValueAtTime(
      f,
      at + (life * (i + 1)) / (hz.length - 1),
    );
  });
  const level = audio.createGain();
  level.gain.setValueAtTime(0, at);
  level.gain.linearRampToValueAtTime(gain, at + attack);
  level.gain.exponentialRampToValueAtTime(0.0001, at + life);
  source.connect(filter).connect(level).connect(audio.destination);
  source.start(at, Math.random() * 0.2);
  source.stop(at + life + 0.02);
}

/** a sine that drops from `from` to `to` hz and dies away */
function tone(
  audio: AudioContext,
  from: number,
  to: number,
  life: number,
  gain: number,
): void {
  const at = audio.currentTime;
  const osc = audio.createOscillator();
  osc.frequency.setValueAtTime(from, at);
  osc.frequency.exponentialRampToValueAtTime(to, at + life);
  const level = audio.createGain();
  level.gain.setValueAtTime(0, at);
  level.gain.linearRampToValueAtTime(gain, at + 0.004);
  level.gain.exponentialRampToValueAtTime(0.0001, at + life);
  osc.connect(level).connect(audio.destination);
  osc.start(at);
  osc.stop(at + life + 0.02);
}

export function playGrab(): void {
  const audio = running();
  if (!audio) return;
  hiss(audio, "bandpass", [2200, 1400], 1.4, 0.05, GAIN * 0.3);
  tone(audio, 260, 180, 0.04, GAIN * 0.18);
}

/** `power` runs 0 to 1, from a light toss to the hardest throw there is */
export function playWhoosh(power: number): void {
  const audio = running();
  if (!audio) return;
  const p = Math.min(1, Math.max(0, power));
  hiss(
    audio,
    "bandpass",
    [450, 1200 + p * 900, 500],
    1.1,
    0.16 + p * 0.14,
    GAIN * (0.12 + p * 0.28),
    0.05,
  );
}

/** `force` runs 0 to 1 with how fast it hit, `head` for the higher knock of a head */
export function playThud(force: number, head: boolean): void {
  const audio = running();
  if (!audio) return;
  const f = Math.min(1, Math.max(0, force));
  const g = GAIN * (0.25 + f * 0.75);
  if (head) {
    tone(audio, 190, 110, 0.07, g * 0.5);
    hiss(audio, "bandpass", [1100, 700], 2, 0.04, g * 0.35);
  } else {
    tone(audio, 105 + f * 15, 52, 0.12 + f * 0.05, g * 0.8);
    hiss(audio, "lowpass", [900, 300], 0.7, 0.07, g * 0.55);
  }
}

export function playHup(): void {
  const audio = running();
  if (!audio) return;
  hiss(audio, "bandpass", [600, 1500], 1.2, 0.09, GAIN * 0.14, 0.02);
}

/** a foot set down: a soft muffled tap, for landing on its feet and for standing up */
export function playStep(force = 0.4): void {
  const audio = running();
  if (!audio) return;
  const g = GAIN * (0.2 + Math.min(1, force) * 0.5);
  hiss(audio, "lowpass", [700, 220], 0.8, 0.05, g * 0.6);
  tone(audio, 150, 85, 0.05, g * 0.4);
}
