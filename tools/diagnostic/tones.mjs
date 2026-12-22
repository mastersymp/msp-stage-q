// The test tones the diagnostic shows play. Everything is made here, so there is nothing to license.
// ffmpeg is needed for the compressed copies (MP3, M4A, FLAC, OGG).
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const SR = 44100;
const LEVEL = 0.2; // about -14 dBFS: easy to hear without being a shock
export const LOW = 220, HIGH = 880, BEEP = 1000, ACCENT = 1500;
export const SCALE = [262, 294, 330, 349, 392, 440, 494, 523]; // C major, one note a second

const blank = (seconds) => new Float32Array(Math.round(seconds * SR));
// A tone from `at` for `len` seconds. `ramp` rounds off its ends so they don't click (0 for a tone that loops).
function tone(buf, freq, at, len, ramp = 0.01, level = LEVEL) {
  const a = Math.round(at * SR), n = Math.round(len * SR), r = ramp * SR;
  for (let i = 0; i < n && a + i < buf.length; i++) {
    const k = r > 0 ? Math.min(1, i / r, (n - i) / r) : 1;
    buf[a + i] += Math.sin((2 * Math.PI * freq * i) / SR) * level * k;
  }
  return buf;
}
function wav(channels) {
  const n = channels[0].length, c = channels.length, b = Buffer.alloc(44 + n * c * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * c * 2, 4); b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(c, 22);
  b.writeUInt32LE(SR, 24); b.writeUInt32LE(SR * c * 2, 28); b.writeUInt16LE(c * 2, 32); b.writeUInt16LE(16, 34);
  b.write('data', 36); b.writeUInt32LE(n * c * 2, 40);
  for (let i = 0; i < n; i++) for (let k = 0; k < c; k++) b.writeInt16LE(Math.round(channels[k][i] * 32767), 44 + (i * c + k) * 2);
  return b;
}
// Beeps on every beat, the first of each bar higher.
function clicks(bpm, beats) {
  const beat = 60 / bpm, out = blank(beat * beats);
  for (let i = 0; i < beats; i++) tone(out, i % 4 ? BEEP : ACCENT, i * beat, 0.08, 0.005);
  return out;
}
const notes = (list, each) => list.reduce((b, f, i) => tone(b, f, i * each, each * 0.9), blank(list.length * each));

// file -> seconds. MP3 and AAC add a little padding, so theirs is measured in StageQ (`npm run test:diagnostic` prints it).
export const DURATION = {
  'Left Right Both.wav': 6, 'Eight Notes.wav': 8, 'Low Tone.wav': 4, 'High Tone.wav': 4, 'Three Beeps.wav': 1,
  'Beeps 120 BPM.wav': 8, 'Beeps 60 BPM.wav': 8, 'Beeps 150 BPM.wav': 6.4,
  'Four Notes.mp3': 2, 'Four Notes.m4a': 2, 'Four Notes.flac': 2, 'Four Notes.ogg': 2,
};

export function writeTones(dir, only = null) {
  mkdirSync(dir, { recursive: true });
  const want = (f) => !only || only.includes(f);
  const save = (f, channels) => { if (want(f)) writeFileSync(path.join(dir, f), wav(channels)); };
  save('Left Right Both.wav', [tone(tone(blank(6), LOW, 0, 1.8), LOW, 4, 1.8), tone(tone(blank(6), HIGH, 2, 1.8), HIGH, 4, 1.8)]);
  save('Eight Notes.wav', [notes(SCALE, 1)]);
  save('Low Tone.wav', [tone(blank(4), LOW, 0, 4, 0)]);
  save('High Tone.wav', [tone(blank(4), HIGH, 0, 4, 0)]);
  save('Three Beeps.wav', [[0, 0.3, 0.6].reduce((b, t) => tone(b, BEEP, t, 0.15), blank(1))]);
  save('Beeps 120 BPM.wav', [clicks(120, 16)]);
  save('Beeps 60 BPM.wav', [clicks(60, 8)]);
  save('Beeps 150 BPM.wav', [clicks(150, 16)]);
  const four = wav([notes(SCALE.slice(0, 4), 0.5)]);
  for (const [f, args] of [['Four Notes.mp3', ['-c:a', 'libmp3lame', '-b:a', '128k']], ['Four Notes.m4a', ['-c:a', 'aac', '-b:a', '128k']], ['Four Notes.flac', ['-c:a', 'flac']], ['Four Notes.ogg', ['-c:a', 'libvorbis', '-q:a', '4']]]) {
    if (want(f)) execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'wav', '-i', '-', '-map_metadata', '-1', '-fflags', '+bitexact', '-flags:a', '+bitexact', ...args, path.join(dir, f)], { input: four });
  }
}
