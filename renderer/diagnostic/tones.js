// What the diagnostic show knows about its test tones. The files are made by tools/diagnostic/tones.mjs.
export const SCALE = [262, 294, 330, 349, 392, 440, 494, 523]; // C major, one note a second

// file -> seconds. MP3 and AAC add a little padding, so theirs is measured in StageQ (`npm run test:diagnostic` prints it).
export const DURATION = {
  'Left Right Both.wav': 6, 'Eight Notes.wav': 8, 'Low Tone.wav': 4, 'High Tone.wav': 4, 'Three Beeps.wav': 1,
  'Beeps 120 BPM.wav': 8, 'Beeps 60 BPM.wav': 8, 'Beeps 150 BPM.wav': 6.4,
  'Four Notes.mp3': 2, 'Four Notes.m4a': 2, 'Four Notes.flac': 2, 'Four Notes.ogg': 2,
};
