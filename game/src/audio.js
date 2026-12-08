// All sound is synthesized with WebAudio: a kick thump, a referee's whistle
// and a crowd roar. No audio files, no network, nothing borrowed.
export function createAudio() {
  let ctx = null;
  let crowdGain = null;

  function ensure() {
    if (ctx) return ctx;
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      ctx = new AudioContext();
      // A looped, filtered noise bed that swells with the crowd's excitement.
      const len = ctx.sampleRate * 2;
      const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
      const noise = ctx.createBufferSource();
      noise.buffer = buffer;
      noise.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 500;
      filter.Q.value = 0.6;
      crowdGain = ctx.createGain();
      crowdGain.gain.value = 0.015;
      noise.connect(filter);
      filter.connect(crowdGain);
      crowdGain.connect(ctx.destination);
      noise.start();
    } catch {
      ctx = null;
    }
    return ctx;
  }

  function resume() {
    if (ensure() && ctx.state === 'suspended') ctx.resume().catch(() => {});
  }

  function thump() {
    if (!ensure()) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(150, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(55, ctx.currentTime + 0.12);
    gain.gain.setValueAtTime(0.5, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.14);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.15);
  }

  function whistle(times) {
    if (!ensure()) return;
    for (let i = 0; i < times; i += 1) {
      const start = ctx.currentTime + i * 0.28;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(2350, start);
      osc.frequency.setValueAtTime(2150, start + 0.1);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.12, start + 0.02);
      gain.gain.setValueAtTime(0.12, start + 0.18);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.24);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.26);
    }
  }

  /** The crowd roars: the noise bed swells, then settles back. */
  function cheer() {
    if (!ensure() || !crowdGain) return;
    const t = ctx.currentTime;
    crowdGain.gain.cancelScheduledValues(t);
    crowdGain.gain.setValueAtTime(crowdGain.gain.value, t);
    crowdGain.gain.linearRampToValueAtTime(0.22, t + 0.15);
    crowdGain.gain.linearRampToValueAtTime(0.03, t + 2.4);
  }

  /** Called every frame so the bed follows the match's excitement. */
  function setCrowd(level) {
    if (!ctx || !crowdGain) return;
    crowdGain.gain.setTargetAtTime(0.012 + level * 0.03, ctx.currentTime, 0.4);
  }

  return { resume, thump, whistle, cheer, setCrowd };
}
