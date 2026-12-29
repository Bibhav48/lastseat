// Short UI cues, silent by default. Nothing runs until sound is enabled.
let context: AudioContext | undefined;
export function cue(success = true) {
  try {
    context ??= new AudioContext();
    const c = context;
    void c.resume();
    const node = c.createOscillator(),
      gain = c.createGain(),
      now = c.currentTime;
    node.type = "sine";
    node.frequency.setValueAtTime(success ? 760 : 280, now);
    node.frequency.exponentialRampToValueAtTime(
      success ? 510 : 95,
      now + 0.095,
    );
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.062, now + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
    node.connect(gain).connect(c.destination);
    node.start();
    node.stop(now + 0.15);
  } catch {
    /* playback is optional */
  }
}
