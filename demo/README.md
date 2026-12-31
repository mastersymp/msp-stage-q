# Demo show

`Demo Show.stageq` is the show that **Open Demo Show** opens. It is made by `node tools/build-demo.mjs`, so change the songs, the rig or the lighting there and rebuild rather than editing the show by hand.

It uses one DMX universe (187 channels), so it works with any single DMX interface. `test/demo.test.mjs` checks that.

## What it shows

| Cue | Feature |
| --- | --- |
| Preshow look | A lighting cue that loops its own timeline until the next GO |
| Opening sequence | A lighting cue with a length and no sound, a chase drawn by hand, a Tilt automation line, auto-follow into the first song |
| Stormy Nights | Lightning and rain drawn step by step over the panel light and the bars, an automation line that swells all the lights as the storm comes in. Its notes point out clicking a light to edit it |
| Coriolis | Pan and Tilt automation lines that circle the two moving heads, chases that run around the panel light |
| Sweet Pea | A volume line that eases the ending out, a brightness line on one type of light. Its notes point out the colour picker, Save changes and Discard |
| Neon Daze | A volume dip before the last drop, an automation line that adds white to the moving heads. Its notes point out changing one section of a light bar on the Live page |
| Shy King | Chases on the light bars' sections around near-dark stops, and chases that follow the panel light's beam layout |
| Pause the song, Carry on, Stop all audio | Pause, Resume and Stop cues with fades |

Every song uses chases that run straight on the lights, and builds have separate fade in and fade out times. The panel light has 25 sections with a 5 x 5 beam layout; chases run over it in rings, rows and around, and each song has an effect that moves from its middle out. The stage set has a drum kit and keyboard on risers, amps, microphones, wedges, main speakers, subs and an LED wall. The Live page has chase presets, effects, fixture modes, aim buttons, plain colours for one light or section, and buttons for the panel.

## Songs

| Song | Tempo | Vibe in the show |
| --- | --- | --- |
| Stormy Nights | 125 BPM | Opener: a storm at night in navy, steel and ice white, with lightning, thunder, rain and wind |
| Coriolis | 130 BPM | Sunset over deep water: amber above, ocean blue-green below, one gold point of light, everything turning |
| Sweet Pea | 80 BPM | The quiet one: pinks and lavender, slow fades, no strobe or blinders |
| Neon Daze | 118 BPM | The peak: a hot pink neon ring with a near-white middle on deep navy, chases along the light bars, strobe on the drops |
| Shy King | 90 BPM | Closer: gold, warm wood and brick with a little leaf green, a bar of near-dark on each stop, then the blinders |

Demo songs by Omar Symister Music, produced by MasterSym Productions, who hold the rights. They are included for StageQ's demo show only; they are not covered by any licence for the StageQ code.
