// In-app "How to Use" guide. Plain HTML sections; the app adds a contents list.
export const HELP_SECTIONS = [
  {
    id: 'quick', title: 'Quick start',
    html: `
      <p>MSP StageQ plays your songs like a cue list and runs your lights from each song's playhead, so the lighting always matches where the song is. Five steps get you from nothing to a running show:</p>
      <ol>
        <li><b>Patch your lights.</b> In <b>Patch</b>, choose a fixture type, how many, and the start address. Then click <b>Add</b>.</li>
        <li><b>Make some looks.</b> In <b>Scenes &amp; FX</b>, click <b>+ New</b>, tick some fixtures, and pick a colour on the wheel or move the faders. The stage preview on the right shows the look as you build it. Tick <b>Send to rig</b> to see it on the real lights. The next <b>+ New</b> starts as a copy of the look that's selected, so you only change what's different; <b>Clear look</b> empties it.</li>
        <li><b>Add songs.</b> In <b>Show</b>, click <b>+ Audio</b>, or drag audio files onto the cue list.</li>
        <li><b>Light each song.</b> Select a song, pick a look under <b>Look</b> above the waveform, and double-click the waveform where it should change. Or press <b>GO</b>, arm <b>● Rec</b>, and tap 1-9 in time with the music.</li>
        <li><b>Connect your DMX.</b> In <b>Settings → DMX output</b>, choose your interface and click <b>Connect</b>, or just click the DMX status at the top and pick it. The dot turns green when it's connected and red when it isn't.</li>
      </ol>
      <p>Then press <b>Space</b> to GO. Press <b>Esc</b> at any time to stop everything.</p>
      <p><b>Want to see one first?</b> In StageQ on your Mac or PC, click <b>Open Demo Show</b> on the start screen (or choose <b>File → Open Demo Show</b>). It has a few songs with their lighting already cued, volume and lighting automation, an opening sequence with no sound, a small rig with moving heads and light bars on one DMX universe, and a live page. Press <b>Space</b> to run it, and look under each song's waveform to see how its lighting is laid out. It opens as an untitled show, so you can change anything and Save your own copy.</p>`,
  },
  {
    id: 'cues', title: 'Running the show',
    html: `
      <p>The cue with the <b>▶</b> marker is on standby. <b>GO</b> (Space) fires it and moves standby to the next cue. Click any cue, or use ↑ ↓, to change what's on standby. Double-click a cue to fire it straight away without moving standby.</p>
      <ul>
        <li><b>Audio cue</b> plays a song with its own volume, fade-in, start/end trim, lighting timeline and timecode.</li>
        <li><b>Light cue</b> fades the stage to a look over a set time. It takes over from any song timeline that is running.<span class="lighting-only"> Give it a <b>Length</b> and it plays along its own timeline, with more looks, chases, effects and automation (see <i>Lighting timeline</i>).</span></li>
        <li><b>Stop cue</b> fades out all audio, or just one cue: pick it under <i>Target</i> in the cue info. The lights hold.</li>
        <li><b>Pause cue</b> pauses all audio or one target cue where it is. Its lighting timeline holds too, and anything you fire meanwhile (a light cue, another song, Live buttons) can take over the lights. Set its <i>Fade out</i> to fade the audio down first (0 pauses at once).</li>
        <li><b>Resume cue</b> carries on all paused audio or one target cue from where it stopped. A song with a lighting timeline takes the lights back, crossfading over the default fade. Set its <i>Fade in</i> to bring the audio back up gently (0 = straight back at full).</li>
      </ul>
      <p>Right-click an audio cue → <i>Insert after</i> to add a Stop, Pause or Resume cue already aimed at it. These cues show an empty timeline as long as their fade instead of a waveform; switch to <b>Cue info</b> to edit them. <b>Duplicate</b> (⌘D, the button in Cue info, or right-click) copies any cue, with its own new identity.</p>
      <p><b>Cue colours.</b> Click <b>Colour</b> next to the name in Cue info, or right-click → Colour. The cue gets a coloured stripe in the cue list and on the remote.</p>
      <p><b>Clock.</b> Click the big clock at the top to switch between the time played so far and the time left. On the remote, tap a playing timer to do the same.</p>
      <p><b>Drag to reorder.</b> Drag a cue up or down the list to move it (also looks, chases, effects, a chase's steps and fixtures in Patch). The gold line shows where it will go.</p>
      <p><b>Right-click</b> a cue for quick actions: fire it, rename, duplicate, replace the file, show it in Finder, turn SMPTE on or off, set what happens next, insert a new cue after it, move it or delete it. Right-click empty space in the list to add a cue.</p>
      <p><b>Then</b> controls what happens next. <i>Auto-continue</i> fires the next cue at the same time, for example a song together with a light cue. <i>Auto-follow</i> fires the next cue when this one finishes, so songs can run back to back.</p>
      <p><b>Cue notes.</b> Type reminders for a cue in <i>Notes</i> in the cue info ("mic 2 on", "wait for the pastor"). The standby cue's note shows under <i>Standby</i> at the top, and on the remote, so you see it before you press GO.</p>
      <p><b>Cue numbers.</b> Double-click a cue's number in the cue list (or right-click → Change number) and type a new one, then press Enter. Numbers are labels, so they can be anything short like 1, 1.5, 2A or 10, and they don't change the order of the list. Tab saves and moves on to the next cue's number. Right-click → <i>Number all cues 1, 2, 3…</i> renumbers the whole list in order (Undo puts the old numbers back). The standby number shows at the top, on the remote and in StageQ GO, and MIDI Show Control fires cues by these numbers.</p>
      <p><b>Loop.</b> Tick <b>Loop</b> in an audio cue's info (or right-click the cue → Loop) to make it play from its Start point to its End point and then jump straight back to Start, with no gap. Leave <b>Play … times</b> blank to loop until you stop it, or type how many times it plays in all (for example 4). The cue list shows <b>↻</b> on looping cues, and while one plays its status shows which time through it is on (↻ 2/4). The fade in happens only the first time and the fade out only at the end of the last time. Lights on the song's timeline repeat with each loop, because they follow the song position, and SMPTE timecode jumps back with it too.</p>
      <p><b>End loop</b> (press <b>L</b>, right-click → End loop, or ↻ End on the remote) lets a looping cue finish the time it is on and then end, so a vamp can play until the speaker is done. If the cue is set to Auto-follow, the next cue fires when it ends. Stop one, Fade all and Panic stop a looping cue right away, like any other cue.</p>
      <p><b>Pre-wait and post-wait.</b> A cue's <i>Pre-wait</i> is how long it waits after GO before it starts (the Status column counts it down). <i>Post-wait</i> delays the next cue: with Auto-continue it fires that long after this cue starts, and with Auto-follow that long after it ends. Stop all and Panic cancel any waits.</p>
      <p><b>Panels.</b> Click <b>▤ Panels</b> at the top right to show or hide any panel on the page you're on (the cue list, cue info, stage view, timeline, Live buttons, side panels and so on). Each computer remembers its own layout. <i>Show all</i> brings everything back.</p>
      <p><b>Hide panel.</b> On the Show page, <b>Hide panel</b> (top right of the waveform) puts the waveform and cue info away so the cue list fills the page. <b>Show waveform</b> above the cue list brings them back.</p>
      <p><b>Exact values.</b> Click the number beside any slider (GM, faders, haze, effect depth, beam width and so on) and type the value you want, then press Enter (Esc cancels). Double-click a slider to put it back to its default. Speed knobs work the same way: click the number under the knob to type a speed.</p>
      <p><b>Panel sizes.</b> Drag the gap between any two panels to make one bigger or smaller (the gap lights up when you're on it). Double-click a gap to put that panel back to its usual size, or use <b>▤ Panels → Reset panel sizes</b> for all of them. Sizes are remembered on this computer.</p>
      <p><b>Panic</b> (Esc) stops all audio at once and, unless you turn it off in Settings → Live show, also blacks out the lights and releases every Live button. If some lights may still be on, the message names them. Press <b>B</b> to bring the lights back. <b>House</b> (H) brings up a working light on every fixture that overrides everything, including Blackout and the GM. Choose its level or a scene in Settings → Show defaults.</p>
      <p><b>Pause</b> (P) holds all audio and the lights freeze with it. To pause <i>one</i> cue, click <b>❚❚</b> on its row while it plays (▶ resumes it), right-click → <i>Pause this cue</i>, or press <b>⇧P</b>. While it's paused, other cues and Live can take over the lights; when you resume it, its lighting timeline takes them back from the same place. <b>Stop all</b> (.) fades out the audio. To stop <i>one</i> cue, click the red <b>■</b> at the end of its row while it plays, right-click it and choose <i>Stop this cue</i>, or press <b>,</b> (comma): that stops the selected cue if it's playing, otherwise the cue you started last (handy if you fired two by accident). It uses the stop fade from Settings and also cancels a cue's pre-wait. <b>Panic</b> (Esc) stops all audio in 0.3 s. <b>Blackout</b> (B) and the <b>GM</b> (grand master) fader only affect intensity and colour channels, and close the shutter of a light that has no dimmer when that's known to turn it off, so moving heads don't swing home.</p>
      <p><b>Song tempo.</b> In an audio cue's info, click <b>Detect</b> next to <i>Song tempo</i> and StageQ works out the song's BPM and where its first beat is (for the Beat / Bar grid). Very fast or slow songs can come out at half or double: <b>×2</b> and <b>÷2</b> fix that. With <i>Songs set the BPM</i> on the Live page, chases and effects follow it while the song plays.</p>
      <p>Click anywhere on a playing song's waveform to jump there. The lights snap to the right look for that moment.</p>`,
  },
  {
    id: 'perform', title: 'Edit and Perform',
    html: `
      <p>The <b>Edit | Perform</b> switch at the top right locks the show while you run it. <b>Edit</b> is where you build the show. Click <b>Perform</b> when it's time to run it.</p>
      <ul>
        <li><b>Locked in Perform:</b> cues can't be dragged, deleted, renumbered or changed, and keys that edit do nothing. Only <b>Show</b> and <b>Live</b> are there. You can still save.</li>
        <li><b>Bigger:</b> GO, the cue list and the standby cue's notes. Each playing song shows its time left in big numbers, with its own notes.</li>
        <li><b>Still working:</b> GO, Pause, Stop all, Panic, Blackout, House, the grand master, the Live buttons with their speed knobs and tempo, MIDI, the remote, and the DMX status menu for reconnecting. Click a cue to put it on standby. Double-click fires it.</li>
        <li><b>Volume.</b> Each playing song has a volume slider. It works on top of the cue's own volume and only until that song ends, so nothing in the show changes. Double-click it to go back to 0 dB.</li>
      </ul>
      <p><b>To edit again,</b> press and hold <b>Edit</b> for a second. A quick click does nothing, so you can't unlock it by accident mid-show. StageQ always starts in Edit.</p>
      <p>StageQ GO has the same switch on a tablet. On a phone, choose <b>Perform</b> or <b>Edit cues</b> in the ☰ menu.</p>`,
  },
  {
    id: 'automation', title: 'Automation',
    html: `
      <p>Automation draws a line through a song, or a lighting cue that has a length, that moves something for you: the volume, the brightness of the lights, a colour, or where a moving head points.</p>
      <ul>
        <li><b>Volume:</b> right-click the light-blue volume line on the waveform and choose <i>Add volume point here</i> (or ⌥/Alt-click the line). Drag the points to shape it. <i>Dip the volume here</i> makes a ready-made dip, handy under talking. Dragging the line itself between points moves all of it up or down, and the volume in Cue info still sets the overall level. Fade in and fade out work on top. In StageQ GO, touch and hold the line for the same menu.</li>
        <li class="lighting-only"><b>Lighting:</b> open the <b>Automation</b> tab beside Waveform and click <b>+ Lighting line…</b>. Pick all lights, every light of one type, or one light, then <b>Brightness</b> or one of its channels. The lines are listed on the left, and the one you click is shown over the song's waveform. Drag lines in the list to reorder them, or ✕ to delete one. You can also right-click a look, a chase or the waveform and choose <i>Automate brightness from here</i>.</li>
        <li><b>Points:</b> double-click to add one on a lighting line, drag to move it, double-click it to type an exact value, right-click it for more, ⌫ deletes the selected one. Hold ⇧ while dragging to change only the level. Points land on the snap grid when it's on (⌥/Alt ignores it).</li>
        <li>Before its first point a line holds the first point's level, and after the last point the last one's.</li>
      </ul>
      <p class="lighting-only"><b>Brightness</b> scales what the song's looks, chases and effects are doing: 100% is as you programmed them, 0% is dark. <b>A channel line</b> (Red, Pan, Strobe…) takes that channel over for the whole song. Live buttons, the grand master, Blackout and House lights still come out on top. When the song ends, the lights hold where the lines left them.</p>`,
  },
  {
    id: 'timeline', title: 'Lighting timeline',
    html: `
      <p>Each song has its own lighting timeline under the cue list. Coloured markers are looks, and the shaded ramp after each one is its fade time.</p>
      <p><b>Lighting cues without a song.</b> Select a lighting cue and click <b>+ Add a timeline</b>, or type a <b>Length</b> in Cue info. The cue then plays for that long, like a song with no sound: it fades to its own look first, then runs the looks, chases, effects and automation you put on its timeline. You can pause it, click along it, stop it and loop it. At the end the lights stay as they are until the next lighting change. Auto-follow fires the next cue at the end of the length. When another cue takes the lights, this one ends (its Auto-follow doesn't fire). Clear the Length to go back to a plain fade.</p>
      <ul>
        <li><b>Start, end, fades and volume:</b> drag the light-blue <b>START</b> and <b>END</b> lines to trim the song, the small squares to set the fade in and fade out, and the level line between them up or down to set the volume (it clicks to 0 dB; drag to the bottom for silent). Hold ⌥ (Alt) to move start/end off the snap grid. Changes apply while the song plays, and the same values are in the cue info, where you can type them.</li>
        <li><b>Add a look:</b> double-click the waveform, press <b>M</b> at the playhead or cursor, or use <b>Add at playhead</b>.</li>
        <li><b>Record live:</b> arm <b>● Rec</b> (R) while the song plays and press <b>1-9</b> to drop scenes 1-9 at the playhead.</li>
        <li><b>Move a marker:</b> drag it, or select it and press ← → to nudge by 0.1 s (hold ⇧ for 1 s). You can also type an exact time in the list below.</li>
        <li><b>Delete:</b> right-click a marker and choose <i>Delete</i>, or select it and press ⌫.</li>
        <li><b>Zoom:</b> ⌘-scroll (Ctrl-scroll on Windows) or the − + buttons. Plain scroll moves along the song.</li>
        <li><b>Layout:</b> the cue info swaps with the waveform: tap <b>Waveform</b> / <b>Cue info</b> at the left of the panel (or press I). The older layouts (cue info <i>under the waveform</i> or <i>beside the cue list</i>) are still in Settings → Appearance → Cue info, marked Legacy. Untick <b>Stage view</b> above the cue list to hide the stage for audio-only shows. Both are saved on this computer.</li>
        <li><b>Programming without playing:</b> with the song stopped, click to set the blue dashed cursor, then tick <b>Live preview</b> to see the look at that point on the rig and the virtual stage. <b>▶ From cursor</b> plays from there. While a song is playing or paused, the lights always follow the song, and clicking the waveform jumps the song to that point (Live preview does nothing then).</li>
      </ul>
      <p>A look only changes the channels it contains. Anything it doesn't touch keeps its previous level, so you can layer a "movers only" look over a colour wash.</p>`,
  },
  {
    id: 'looks', title: 'Looks and fixtures',
    html: `
      <p><b>Fixture library.</b> In <b>Patch</b>, the Type list starts with <b>From the fixture library</b>: search for your fixture by brand and model (around 640 real fixtures, from the Open Fixture Library), pick the <b>mode</b> that matches the DMX mode set on the fixture, then choose how many and the start address. Channels are named so colour pickers, effects, Blackout and the GM work straight away. Shutters that are closed at 0 are opened automatically, so the fixture isn't dark when a look doesn't set them. Not listed? Use a Generic type, or make a light profile.</p>
      <p><b>Patch</b> lists your fixtures and their DMX addresses. The built-in types cover dimmers, RGB/RGBW pars and LED bars, RGBWA+UV, and a basic 8-channel moving head. For anything else, make a light profile.</p>
      <p><b>Light profiles.</b> For a light that isn't in the library, click <b>New light profile…</b> in <b>Patch</b>. Type its brand and model, then go down the channel table in its manual and choose what each channel does. If the light has more than one channel mode, click <b>+ Add a mode</b> for each. <b>Beam type</b> is how the light looks in the stage views. If the light has sections that can each be another colour, set up Red, Green and Blue for the first one, then type how many <b>Sections</b> there are and StageQ fills in the rest. <b>Beam layout</b> then says where they sit on the light, such as a grid or rings. Once saved, the light is under <b>User profiles</b> at the top of the fixture library, for any show on this computer, together with the fixture files you've imported. Updating StageQ leaves your profiles alone. Pick one to <b>Change</b>, <b>Copy</b> or <b>Remove</b> it. <b>Export…</b> saves it as a file with everything in it. On the other computer, choose <b>Import profile or fixture file…</b> in Patch. Lights already in a show keep the channels they have, and a show opened on another computer has all it needs. To keep a light you've already patched, click <b>Channels…</b> next to it, then <b>Save as a user profile…</b>.</p>
      <p><b>Channel names.</b> Names matter: the colour wheel, effects, Blackout and the GM go by them, so choose them from the menu. To change them on a light you've already added, click <b>Channels…</b> next to it in Patch. Blackout can turn a light off once its brightness channel is <b>Dimmer</b>, or its colour channels are <b>Red</b>, <b>Green</b>, <b>Blue</b> and so on. For a light bar with sections, choose Red, Green and Blue again for each section. For anything that isn't in the menu, such as a laser pattern, choose <b>Other…</b> and type a name; StageQ says whether it will treat it as brightness or colour. Names in shows you already have stay as they are until you change them. Automation and chases made for one channel follow its new name when they can, and the window lists any that can't before you save.</p>
      <p>In <b>Scenes</b>, tick several fixtures and moving one fader moves the same channel on all of them (the line above the cards says which fixture and parameter you're changing). The colour wheel and the <b>Dimmer</b> slider also apply to every ticked fixture; the Dimmer slider changes only the dimmer. Faders you touch become part of the look. A grey fader (–) isn't in the look, so that channel is left to whatever else is running; 0 is different, it sets the channel to 0. The <b>✕</b> under a fader takes just that channel out. <b>Remove Colour / Dimmer / Position / All</b> takes one thing out for the ticked fixtures and keeps the rest.</p>
      <p><b>Click a light to edit it.</b> In <b>Scenes</b>, click a light on the <b>Stage preview</b> (2D or 3D) and the editor shows just that light, with only the controls it has: a par gets its colours, a light bar its sections, a moving head its position. Shift-click more lights to edit them together. <b>← All lights</b>, or a click on an empty part of the preview, brings every light back. A click never moves a moving head; drag it to aim it.</p>
      <p><b>Colour picker.</b> The picker stays at the top of Scenes while you scroll, and the line at its top says which lights it will colour. Drag on the wheel to colour every ticked fixture: go round for the colour, and towards the middle for paler colours and white. You can also type red, green and blue from 0 to 255, or a colour code such as <code>#ff7a00</code>. On lights with a white LED the wheel uses it for the pale part of the colour. <b>White</b>, <b>Amber</b>, <b>UV</b> and other extra LEDs get their own sliders next to the wheel when a ticked fixture has them; the wheel sets White for you and leaves the others where you put them. Lights that mix with cyan, magenta and yellow follow the wheel too. The wheel changes only the colour; use <b>Dimmer</b> for brightness.</p>
      <p><b>Dimmers in %.</b> Dimmer values show as a percentage: 0% is DMX 0 and 100% is DMX 255. Click a value to type a %. To work in raw DMX values instead, tick <i>Show dimmer values as raw DMX</i> in Settings → Appearance.</p>
      <p><b>Channels that do several things.</b> Many fixtures use one channel for different jobs across 0-255, for example <i>0-7 no flash, 8-255 strobe slow to fast</i>, or a Mode channel with manual, fixed colours, fades, jumps and sound mode. Those channels get a menu under their fader in Scenes &amp; FX: pick a function and StageQ sets a value in the middle of its range, and the fader stays free for fine-tuning. Library fixtures already know their ranges. For anything else, click <b>Channels…</b> next to the fixture in Patch and type them from the manual, one per line (<code>0-10 Off</code>, <code>11-255 Strobe slow to fast</code>). Tick <i>Apply to all fixtures of this type</i> to do the whole rig at once.</p>
      <p><b>Lights with their own programmes.</b> If a light has a Mode channel, leave it on its manual or <i>no function</i> setting for the colour faders to work. The other settings run the light's own fades, chases or sound modes, usually at the speed set on another channel.</p>
      <p><b>Light bars with sections.</b> Some bars have modes that split them into sections, each with its own colour faders in order along the bar. The bar's card has one set of colour faders for all of them: with <b>All</b> chosen, one fader (or the wheel) moves every section together. Click a section's number to change only that one, or several numbers to change those together; this also ticks the bar. Each bar remembers its own sections, and the <b>Sections</b> numbers in the colour picker set them on every ticked bar at once. Other ticked lights are coloured too, so untick them to change only the sections. A fader says <i>mixed</i> when the sections it moves are at different levels. <b>Show all … faders</b> gives every section its own. Colour effects always run on every section. The 2D and 3D stage views both show every section in its own colour, with the first section on the left. For a panel, or a light with rings of LEDs, set its <b>Beam layout</b> on the <b>Stage</b> tab.</p>
      <p><b>Adding a light to a finished show.</b> Patch it, then click <b>Copy looks from…</b> next to it in Patch and choose a light that already does what you want. The new light joins every look, chase and effect that light is in, so your Live buttons, songs and cues light it too. Before you copy, StageQ says how many it joins and what it can't copy. A different kind of light gets only what it can do: colours and brightness are worked out for its own channels, and settings such as strobe are copied when both lights have them. In chases made from lights it runs on the same steps as the light you copied. Pan and tilt in looks aren't copied, so aim a new moving head yourself. Automation lines for one light aren't copied either. Your other lights' settings don't change. In effects, the other lights' timing shifts to make room for it. One Undo takes it all back.</p>
      <p><b>Importing fixture files.</b> In Patch, <b>Import profile or fixture file…</b> reads an Open Fixture Library <code>.json</code> (download one from open-fixture-library.org) or a QLC+ <code>.qxf</code> file. The fixture appears at the top of the library list, ready to add, and stays available on this computer.</p>
      <p><b>Lighting templates.</b> Set up your rig once and reuse it. <b>File → Save Lighting Template…</b> (or <b>Save as template…</b> at the top of Patch) saves a <code>.stageqlx</code> file with your fixtures and addresses, the stage layout (positions, trusses, labels, backdrop), your scenes, chases and effects, the Live page buttons, the DMX output and House lights settings. No audio. <b>File → New Show from Lighting Template…</b> starts a new show with it, and <b>Load Lighting Template…</b> puts it into the show that is open: the fixtures and stage are replaced by the template's, its looks are added (older copies from the same template are updated, so cues already using them keep working), and your audio cues and timelines stay as they are. Changed your mind? Press Undo. Templates saved by older versions end in <code>.stageqlights</code> and still open.</p>
      <p><b>Stage plots from MSP StageM.</b> StageM is the web app for drawing the whole stage. There, choose <b>Export → StageQ file…</b>, then here choose <b>File → Open StageM Plot…</b> The drums, risers, speakers, LED walls and room appear in the 2D and 3D stage views, and your lights light them. Your own lights are kept and moved to where the plot has them: StageQ matches them by DMX address, then by name, so your cues and looks go on working. Lights that are only on the plot are added, and lights that are only in your show stay. If a new light has a make and model typed in StageM, StageQ looks it up in the fixture library and asks you to check the model and pick its mode before the plot opens. If new lights then run into other DMX channels, StageQ offers to move them to free addresses. A light already in your show always keeps its model, mode and address, and what's on from the Live page stays on. While a window about the plot is open, Esc closes it and a second Esc is Panic. Then a briefing shows what came in correctly, what to check (such as a light whose model has several channel modes), and what didn't come in right (such as lights with no model, or two lights on the same DMX channels). <b>Blackout, Panic and the grand master can leave a light on when its channels are only numbered</b> (Ch 1, Ch 2…), because StageQ doesn't know which one is its brightness. The briefing lists those lights. In <b>Patch</b>, click <b>Channels…</b> and name the brightness channel <i>Dimmer</i>, or name the colour channels <i>Red</i>, <i>Green</i> and <i>Blue</i> if there is no brightness channel. Then test Blackout with the light on. Changed the plot? Open the new file the same way. Untick <b>Stage set</b> above the stage view to hide the gear, or press Undo to go back.</p>`,
  },
  {
    id: 'chases', title: 'Chases and effects',
    html: `
      <p>In <b>Scenes &amp; FX</b>, switch between <b>Scenes</b>, <b>Chases</b> and <b>Effects</b> at the top of the list.</p>
      <ul>
        <li>A <b>chase</b> runs along your lights in steps. Click <b>+ New</b>, choose what it changes (<i>Brightness + colour</i>, only <i>Brightness</i>, only <i>Colour</i>, or <i>Another channel</i> such as pan or strobe), tick the lights, and pick a <b>Pattern</b>. You don't need to make any looks for it.</li>
        <li><b>The grid</b> shows every step: one row for each light, one column for each step. Click or drag across it to turn steps on and off or paint them with a colour, and the pattern becomes your own. Drag a light's name to change the order. The number lit in gold is the step playing in the preview.</li>
        <li><b>Light bars with sections</b> can run in a chase as one light, or as separate sections: choose it beside the bar's name. A brightness chase along sections dims each section's own colour and leaves the bar's dimmer alone.</li>
        <li>Set the speed in BPM and how many beats each step lasts. Choose <i>Loop</i>, <i>Bounce</i> or <i>Random</i>, and add a crossfade so steps blend into each other. Raise <b>Off level</b> so a brightness chase never goes fully dark.</li>
        <li>A <i>Brightness</i> chase runs over the colour the lights already have, and a <i>Colour</i> chase over the brightness they already have. With nothing under them there may be nothing to see: use <i>Brightness + colour</i> for a chase that works by itself.</li>
        <li><b>Whole looks</b> steps through looks you made under Scenes. Chases from older shows are this kind and work as before.</li>
        <li>An <b>effect</b> is a built-in movement: <i>Strobe</i>, <i>Pulse</i>, <i>Sweep</i>, <i>Twinkle</i> and <i>Ramp</i> work on brightness over whatever look is on stage. <i>Colour fade</i> and <i>Rainbow</i> take over the colour. Tick the fixtures it should run on (none ticked means all). <i>Spread</i> offsets the fixtures so the effect ripples across the rig, from left to right as the lights stand on the <b>Stage</b> page.</li>
        <li>Tick <b>Follow tap tempo</b> to lock a chase or effect to the tempo you tap on the Live page.</li>
        <li>Every chase and effect has its own <b>Speed knob</b>, separate from the BPM and tap tempo: drag it up to go faster (up to 4×) or down to go slower (down to ¼×), or click its number and type a speed. Double-click it for 1×. It also works when the chase or effect follows tap tempo.</li>
        <li><b>Moves</b> (effects) sends an effect over the sections of lights that have them: left to right, top to bottom, from the middle out, around and more, following each light's <b>Beam layout</b>. <i>Light by light</i> keeps each light in one colour.</li>
        <li><b>Column by column</b>, <b>Row by row</b>, <b>Ring by ring</b> and <b>Around</b> are chase patterns that follow the beam layout too. They're in the <b>Pattern</b> list when a light in the chase runs as separate sections.</li>
        <li><b>+ Preset…</b> adds something ready-made for the lights you have patched. Under <b>Scenes</b> it adds looks: single colours, colour pairs, blends across the stage and moods such as candlelight. Under <b>Chases</b> and <b>Effects</b> the list is grouped by what they change: <i>Colour only</i> runs over whatever brightness is under it, and <i>Brightness only</i> over whatever colour is under it. Change anything you like afterwards.</li>
        <li><b>Bring dimmers up if they're off</b>: a colour-only chase or effect can't be seen on a fixture whose dimmer is at 0, so with this ticked it opens dimmers that nothing else is setting. A dimmer that is set keeps its level.</li>
        <li>The <b>Stage preview</b> on the right shows it as you edit. Tick <b>Send to rig</b> to watch it on the real lights too.</li>
      </ul>
      <p>To put one on a song, pick it under <b>Look</b> above the waveform and double-click the waveform. Chases and effects show as blocks on the top row of the lane. Drag a block to move it, drag either edge to make it longer or shorter (the left edge moves where it starts, the right edge where it ends), and set its fades in the list below. It plays over the song's looks. <b>Fade in</b> and <b>Fade out</b> start out linked, so changing one changes both. Click the link between them (or right-click the block → <i>Same fade in and fade out</i>) to set each on its own, for example a slow build and a quick finish. Click it again to make them equal.</p>`,
  },
  {
    id: 'live', title: 'Live page',
    html: `
      <p>The <b>Live</b> page is a grid of buttons for busking: fire any scene, chase or effect on demand, over the top of the cue list and song timelines.</p>
      <ul>
        <li>Click a button to fire it. <i>Toggle</i> buttons stay on until you click again. <i>Flash</i> buttons stay on only while you hold them.</li>
        <li><b>Looks are the base, chases and effects run on top.</b> Between looks, the latest one you fire wins on the channels it sets. Chases and effects always sit above the looks, whatever order you fire them, so you can change the base colour while a colour chase runs: the chase keeps going, and when you release it you see the new colour. A chase or effect only takes the channels it uses: a colour chase leaves the dimmer alone, a pulse leaves the colour alone. Between two chases or effects on the same channels, the latest wins. Releasing a button hands its channels back.</li>
        <li><b>Pick fixtures</b> in the strip above the buttons, and the next button you press only works on them: pick Par 1 and press Red, pick Par 2 and press Blue. Changing Par 1 to Green leaves Par 2 blue. Pick <i>All fixtures</i> to work on everything again.</li>
        <li><b>Single sections of a light bar:</b> pick a light bar whose sections have their own colours and a <i>Sections</i> row appears. Click 2 and press Blue to turn just section 2 blue; the rest of the bar stays as it is. Click several numbers to change them together, or <i>All sections</i> for the whole light. With several bars picked, the numbers work on all of them. What the sections share, such as strobe, movement and the bar's built-in modes, only changes with the whole light.</li>
        <li><b>⟲ Back to show</b> (⇧X) lets go of every live button and every mover you aimed by hand, and fades back to what the show is doing over the time next to it (2 s unless you change it). <b>Release all</b> (X) does the same straight away, using each button's own fade. <b>Live master</b> scales all live buttons together.</li>
        <li><b>Touching buttons take turns</b>: buttons that sit side by side or one above the other work as a group, so turning one on turns the others it touches off. They show ⇋. Leave an empty cell between buttons you want to have on together. Flash buttons are never part of a group. The groups are saved with the show while you edit the buttons, so they stay the same at any window size and on the remote. With fixtures picked, a group takes turns per fixture. Untick it on the toolbar to turn this off. (Shows made before this version start with it off, because all their buttons touched.)</li>
        <li>Chase and effect buttons have their own small <b>speed knob</b>: drag it up or down (double-click for 1×). It works on top of the chase's or effect's own speed.</li>
        <li>The <b>Stage</b> view on the right shows the live output on your virtual stage as you fire buttons. Click <b>Bigger</b> to enlarge it, or double-click it to open the Stage tab.</li>
        <li><b>TAP</b> (T) a few times in time with the music to set the BPM. The dot flashes on the beat. A stray tap that's way off the beat starts the count again, and a pause of 2 seconds starts a new count. The remote has a big TAP button on its Live tab too.</li>
        <li><b>Follow BPM</b> (the tempo row): tick it and <i>every</i> chase and effect runs at the one BPM, whatever its own speed says, so one effect works for every song (its speed knob still works on top). Where that BPM comes from: <b>Songs set the BPM</b> uses the playing song's <i>Song tempo</i>; <b>Listen for the BPM</b> follows a live input you choose (a band through a mic, a DJ or a feed from the desk) and shows its level and what it hears; otherwise it's your TAP or the number in the BPM box.</li>
      </ul>
      <p>Tick <b>Edit buttons</b> to lay out the grid: empty cells show as <b>+</b>, so click one to add a button there. Drag a button to move it, and drag its bottom-right corner (or set <i>Size</i>) to make it wider or taller. Choose what each button fires and set its label, colour, fade and mode in the side panel. <b>Columns</b> sets how many buttons fit across (up to 16), and <b>Buttons</b> sets their size: Large, Medium, Small or Slim. The smaller sizes sit closer together so more fit on screen, and long names wrap onto two lines. Buttons with the same <b>Group</b> name replace each other, like radio buttons.</p>
      <p><b>Fixture modes:</b> a button can also fire a fixture's own built-in mode, such as strobe, sound active or an auto program. In <i>Fires</i>, pick one under <b>Fixture modes</b>. The list comes from the channel value ranges in each fixture's profile (Patch → channel ranges). It sets that mode on every fixture that has it, or only on the fixtures you picked above the buttons, and runs on top of looks. When the mode covers a span of values (strobe slow to fast), <i>Setting in its range</i> picks where. Release the button to hand the channel back.</p>
      <p><b>Keys and foot pedals.</b> In edit mode, click <b>Set</b> next to <i>Key or foot pedal</i> and press the key or pedal. Most USB foot pedals type a normal key such as Page Down. On the Live page a button key wins over the normal shortcut. On other pages it only fires if the key isn't already a shortcut.</p>`,
  },
  {
    id: 'sandbox', title: 'Sandbox: try before you keep',
    html: `
      <p>In <b>Scenes &amp; FX</b>, the <b>Stage preview</b> on the right always shows the scene, chase or effect you've selected, without touching the real lights. Tick <b>Send to rig</b> to see it on the rig too.</p>
      <p>Click <b>Try in sandbox</b> (under the preview, or press S) to experiment safely. A purple bar shows you're in the sandbox.</p>
      <ul>
        <li>The real lights <b>hold the look they had</b> when you went in. The virtual stage shows everything you try: new scenes, chases, effects, Live buttons, timeline edits.</li>
        <li>Tick <b>Send to rig</b> to see it on the real lights too.</li>
        <li><b>Keep changes</b> leaves the sandbox and keeps your edits (then save as usual). <b>Throw away</b> puts the show back exactly as it was.</li>
        <li>Saving is blocked while you're in the sandbox, so trial edits never end up in your show file by accident.</li>
      </ul>`,
  },
  {
    id: 'snap', title: 'Snap to grid and lining up',
    html: `
      <p><b>Timeline.</b> Tick <b>Snap to grid</b> above the waveform and choose the grid size: a fraction of a second, a <i>Beat</i> or a <i>Bar</i>. For Beat and Bar, set the song's <b>tempo</b> and <b>First beat at</b> in the cue inspector so the grid sits on the music. Markers and blocks you add or drag then land on the grid.</p>
      <p>While you drag, a guide line shows the exact time. It turns <span style="color:#7fae1e"><b>green</b></span> when the marker is on the grid or lined up with another marker or block edge. Markers also pull towards each other when they're close, even with snapping off. Hold <b>Alt/Option</b> while dragging to move freely.</p>
      <p><b>Virtual stage.</b> Tick <b>Snap to grid</b> to place fixtures on a grid, and <b>Guides</b> to show green lines when a fixture lines up with another one or the centre of the stage. Shift-click (or ⌘-click) to select several fixtures and drag them together. <b>Line up row</b>, <b>Line up column</b> and <b>Space evenly</b> tidy up the selected fixtures. Hold Shift while dragging to turn snapping on or off for that drag, or Alt to ignore guides.</p>`,
  },
  {
    id: 'stage', title: 'Virtual stage',
    html: `
      <p><b>Stage</b> draws every fixture with the colour, intensity, strobe and pan/tilt it's receiving right now. That's the real DMX output, so you can program a whole show on a laptop with no rig. A small version sits under the cue inspector on the Show tab.</p>
      <p>Drag fixtures to where they hang (hold ⇧ to snap). Click one to choose how it's drawn and to set its aim and beam width. You can also adjust the background, floor height and haze.</p>
      <p><b>Light the set</b> (on by default) makes the backdrop and floor show the light your fixtures throw on them: pools on the floor, spill and bounce on the backdrop, and colours mixing where beams overlap (red and blue make magenta, just like the real thing). <i>Set</i> and <i>Floor</i> choose what colour they are under white light. <b>Backdrop image…</b> puts a photo of your stage, venue or drape behind the rig, and the lights fall on it. The image is saved inside the show file.</p>
      <p><b>2D and 3D.</b> Every stage view has a <b>2D / 3D</b> switch in its top-right corner (each view remembers its own). In 3D, drag empty space to orbit around the stage, right-drag or Shift-drag to slide the view, scroll to zoom, and double-click empty space (or ↺) to go back to the audience view. On the Stage tab you can drag a fixture in 3D to slide it across the stage (how far downstage it is), or hold Option (Alt) while dragging to raise it or lower it all the way to the floor. In 2D, drag a light below the floor line to stand it on the floor: the lower you drop it, the further downstage it stands. Click a fixture to set whether it's hung or on the floor, how far downstage it is, and (for fixed lights) how far it leans or tilts toward the audience. With nothing selected you can set the stage's width, depth and height.</p>
      <p><b>Trusses.</b> Use <b>+ Add truss…</b> to build the rig like the real one: box or triangle truss, a pipe, a tower, a circle truss, or a goalpost (two towers with a truss across the top). Drag a truss in the 2D view to move it, and click it to set its length, height above the floor, how far downstage it is and which way it runs. Drag a light onto a truss to hang it there: it moves with the truss from then on (drag it off to take it down). The towers of a goalpost grow and shrink with the truss on top.</p>
      <p><b>Light types.</b> Click a fixture and set its <b>Type</b>, and it looks like the real thing in 2D and 3D. New fixtures from the library get the right type automatically. <i>Pars, LED bars and wash movers</i> throw soft, washed-out light with no hard edges. <i>Spots</i> and <i>spot movers</i> make a hard-edged pool, and show the gobo when the gobo wheel is in (a prism splits it in three). <i>Gobo projectors</i> always show their pattern. <i>Beam lights</i> and <i>beam movers</i> throw a tight, intense shaft. <i>Pixel bars</i> show each cell's colour. <i>Blinders</i> and <i>strobes</i> flood the stage (strobes flash the room). <i>Lasers</i> draw moving lines, <i>derbies and moonflowers</i> throw lots of coloured rays, and <i>hazers</i> puff out haze. Each type has its own icon too.</p>
      <p><b>Beam layout.</b> Click a light whose sections have their own colours, and choose where they sit on it: a <b>Grid</b> (matrix panels), <b>Rings</b>, a <b>Hexagon</b>, one <b>Outer ring</b>, <b>Whole rings</b> (each section is a complete ring, as on many moving washes) or a <b>Single beam</b>. The picture shows each section's number; if the real light is wired another way, turn it, mirror it, or change where the numbers run. The stage views draw the light that way. It never changes the light's DMX channels. <b>Use on all…</b> gives the same layout to every light of that kind.</p>
      <p><b>Text.</b> Use <b>+ Text</b> to put a label on the stage, such as <i>DJ</i>, <i>Choir</i> or <i>Stage left</i>. Drag it to move it, and click it to change the words, size, colour or bold. Labels show in every 2D stage view (not in 3D).</p>
      <p><b>Colours.</b> <b>Set</b> is the colour of the backdrop and <b>Floor</b> the floor, as they'd look under white light. Coloured light mixes with them like it does on a real set, and only where the beams land. <b>Background</b> is the area around the stage.</p>
      <p><b>Moving heads.</b> Every mover shows a white line for the way its head faces and a <b>target ring</b> where the beam lands, even when it's dark (a dashed line shows where it would go). Click a mover to see its pan and tilt in degrees. To aim one:</p>
      <ul>
        <li>In <b>Scenes &amp; FX</b>, drag the mover or its target ring on the stage preview (2D or 3D) to where you want it. The Pan and Tilt (and their fine channels) go into the scene. If several movers are ticked, they all point at the same spot.</li>
        <li>Each mover's card has a <b>position pad</b>: drag the dot for pan (across) and tilt (up and down). Double-click it to centre the head.</li>
        <li>On the <b>Live</b> page, drag a mover on the stage view to aim it by hand during the show. It holds that position over everything until you release it in the side panel or press <b>Release all</b>.</li>
      </ul>
      <p>Library fixtures know their own pan and tilt range. For others, or if a head moves the wrong way on the real rig, click it on the Stage tab and set its pan and tilt range, which way it faces at centre pan, or tick <b>Invert pan</b> / <b>Invert tilt</b>.</p>`,
  },
  {
    id: 'dmx', title: 'DMX setup',
    html: `
      <p><b>USB (DMXking ultraDMX Micro / ultraDMX Pro, Enttec DMX USB Pro):</b> plug it in, then go to <b>Settings → DMX output</b>, choose <i>USB</i>, and pick your interface. The list shows the device's name (for example <i>DMXking ultraDMX MAX</i> or <i>Enttec DMX USB Pro</i>) with its port, and ★ marks the likely ones. Bluetooth links aren't listed, unless the show uses one. Once connected, the top bar shows the device's name too; hover over it to see the port.</p>
      <p><b>The DMX status at the top</b> is green when DMX is going out and red when it isn't (for example the interface is unplugged). Click it to see the USB interfaces plugged in right now, pick one, <b>Rescan</b>, <b>Connect / Reconnect</b> or <b>Disconnect</b>. If the interface is unplugged during a show, StageQ reconnects by itself when it's plugged back in, even if it comes back on a different port. Windows needs the FTDI VCP driver from DMXking or Enttec.</p>
      <p><b>The demo and new shows</b> have no DMX setup of their own. If DMX is connected when you open one, StageQ warns you first, because it stays connected and your real lights follow the new show. To leave them out of it, choose <b>Cancel</b>, click the DMX status and choose <b>Disconnect</b>.</p>
      <p><b>Opening another show</b> clears the last one's look: the lights go dark, and moving heads go back to their zero position, until a cue or a Live button sets them. If DMX is connected and lights are on, StageQ asks first. Loading a lighting template into the open show does the same, except that a song that is playing keeps its lighting. Undo brings the lights back, unless a cue has changed them since. To keep some light on stage in between, turn on <b>House</b> (H) first.</p>
      <p><b>Network (DMXking eDMX nodes, consoles, visualisers):</b> choose <i>Art-Net</i> or <i>sACN</i>. Enter the node's IP for unicast (best), or leave the broadcast address. Art-Net universes start at 0 and sACN at 1.</p>
      <p><b>More than one universe.</b> One universe is 512 channels. For a bigger rig press <b>+ Add a universe</b> on the Patch page or in <b>Settings → DMX output</b> (up to 16), then choose where each one goes. What you need is one <i>output</i> per universe, not always one interface:</p>
      <ul>
        <li><b>Network box:</b> one box with several outputs can carry several universes over one cable. A new universe copies the box's IP address and takes the next universe number.</li>
        <li><b>USB:</b> use one interface per universe, or a DMXking with two DMX outputs and set <i>DMX output</i> to 1 for one universe and 2 for the other.</li>
        <li>You can mix them, such as universe 1 on USB and universe 2 on the network.</li>
      </ul>
      <p>In <b>Patch</b>, each fixture then has a Universe as well as an address, so two lights can both be at address 1 on different universes. When you add more fixtures than fit, StageQ carries on in the next universe. Scenes, chases, effects, blackout and the GM work across all universes at once. If one output is unplugged, the status at the top turns red and names it, and the others keep going.</p>
      <p>StageQ refreshes DMX at a steady rate even when nothing is changing. The <b>DMX monitor</b> in Settings shows all 512 channels of a universe live, which helps when you're checking addresses.</p>`,
  },
  {
    id: 'audio', title: 'Audio and SMPTE timecode',
    html: `
      <p>In <b>Settings → Audio & timecode</b>, choose your audio interface and which outputs carry the music (a stereo pair).</p>
      <p><b>LTC timecode:</b> set <i>LTC on output</i> to a spare interface output and pick the frame rate your other gear expects. Each song sends its own timecode, sample-locked to the audio. The start time is set in the song's inspector under <i>TC at file start</i>, and new songs get 01:00:00:00, 02:00:00:00 and so on. The yellow readout under the clock shows the timecode being sent.</p>
      <p>Keep LTC off your PA. It's a loud square-wave signal meant for a console or lighting desk input.</p>
      <p><b>Timecode in (chase):</b> to run lights from someone else's playback (a DAW, another playback app, a video server), send their LTC into an input on your interface. In <b>Settings → Audio & timecode → Timecode in</b>, tick <i>Follow incoming SMPTE LTC</i>, pick the device and input, and set the frame rate above to match. StageQ finds the song whose <i>TC at file start</i> range covers the incoming time and runs its lighting timeline at that point. Choose <i>Play the audio cue too</i> if StageQ should also play that song, locked to the timecode. When timecode stops, the lights hold (and chased audio stops) after the <i>Keep going for</i> time. While timecode is arriving, the readout under the clock turns gold and shows <i>IN</i>. On a Mac the first time you turn it on, macOS asks to allow microphone access: that's the audio input, allow it.</p>`,
  },
  {
    id: 'midi', title: 'MIDI control',
    html: `
      <p>Any MIDI controller, keyboard, pad, foot controller or another computer can run StageQ. Set it up in <b>Settings → MIDI</b>. <i>Listen to</i> picks one input or all of them. <i>Last received</i> shows what's arriving, which is handy for checking a cable.</p>
      <p><b>Mapping:</b> choose what you want (GO, Panic, Pause, Blackout, House lights, Tap tempo, a cue, a live button…), click <b>Learn</b>, then press the note, pad or button. Notes and program changes press; a CC presses when it goes past halfway and releases when it comes back. <i>Grand master</i> and <i>Live master</i> follow a CC fader.</p>
      <p><b>Live buttons:</b> select a button on the Live page and click <b>Learn</b> next to MIDI. Flash buttons stay on while the note is held.</p>
      <p><b>MIDI Show Control (MSC):</b> GO, STOP and RESUME work with no setup. GO with a cue number fires that cue; GO with no number is the GO button. STOP pauses everything (or stops the named cue), RESUME carries on, and ALL_OFF / RESET is Panic. Set the device ID if your controller talks to more than one machine (127 answers everything).</p>
      <p>Mappings are saved with the show, so each show can have its own controller layout.</p>`,
  },
  {
    id: 'remote', title: 'Tablet and phone remote',
    html: `
      <p>Run the show from an iPad, Android tablet or phone over WiFi or a network cable. Nothing to install on the tablet: it uses its web browser.</p>
      <p><b>Set up:</b> in <b>Settings → Remote control</b>, tick <i>Let tablets and phones on this network control the show</i>. Point the tablet's camera at the QR code (or type the address shown into its browser, then the 8-number pairing code). The first time, your computer may ask whether MSP StageQ can accept incoming connections: allow it.</p>
      <p><b>On the tablet:</b> the cue list with progress, a big GO, standby up / down, Stop one, ↻ End on a looping cue, Fade all, Pause, House, Blackout, Panic, and the Live page buttons. Tap a cue to make it the standby. On an iPad, Share → Add to Home Screen gives it its own full-screen icon.</p>
      <p><b>On a phone:</b> the remote always shows sideways, with the cue list or Live buttons on the left and GO on the right. If your phone doesn't turn its own screen, just hold it sideways.</p>
      <p><b>Live buttons:</b> tap to press. Sliding a finger to scroll doesn't press anything. Hold a flash button to keep it on.</p>
      <p><b>Safety:</b> only devices with the pairing code can connect, and five wrong codes lock that device out for a minute. <i>New code</i> signs every remote out. The tablet and the computer must be on the same network; a venue's guest WiFi often blocks devices from seeing each other, so a small router of your own is the safest setup.</p>
      <p><b>Can't connect?</b> "Address unreachable" means the tablet can't find this computer on its network: check both are on the same WiFi, and that the tablet's IP address starts with the same three numbers as the address StageQ shows. If this computer is on more than one network (WiFi plus a cable, a VPN, a virtual machine), Settings lists each one with its name: pick the one the tablet is on and the QR code follows it. WiFi extenders often keep devices apart even on the same network, so join both to the main router. If the page times out or says the connection was reset, allow MSP StageQ through the computer's firewall. On a Mac this may need doing again after an update. Settings → Remote control → <i>Tablet can't connect?</i> has the full checklist.</p>
      <p><b>Bluetooth MIDI:</b> a tablet MIDI app can also run StageQ. Pair it with your Mac in Audio MIDI Setup (Window → Show MIDI Studio → Bluetooth), then map its notes in Settings → MIDI or send MIDI Show Control GO.</p>`,
  },
  {
    id: 'tablet', title: 'StageQ GO (tablets)',
    html: `
      <p><b>StageQ GO</b> is StageQ for an iPad or Android tablet: audio playback with no lighting. Open <b>mastersymp.github.io/msp-stage-q/app</b> on the tablet, then add it to the home screen (iPad: Share → Add to Home Screen; Android: ⋮ → Add to Home screen or Install app). It then opens full screen as StageQ GO and works with no internet.</p>
      <p><b>Bring a show across:</b> on the computer save the show with <b>Copy Audio to Folder</b> (or Move), copy its show folder to the tablet (AirDrop, iCloud Drive, Google Drive or a USB stick), then on the tablet choose <b>File → Open show and audio from Files</b> and select the .stageq file and all its audio files together. The audio is kept inside StageQ on the tablet.</p>
      <p><b>Saving:</b> File → Save keeps the show on the tablet; <i>Open a show on this tablet</i> brings it back. <i>Export show file</i> sends a copy of the .stageq file to Files.</p>
      <p><b>Playhead and seeking:</b> the waveform and Cue info show the selected cue. Select a playing song to see its red playhead and time, then tap the waveform to jump there, or drag along it to scrub. When nothing is playing, a tap sets the blue cursor and <b>▶ From cursor</b> plays from it. On a phone's Perform screen, tap or drag the bar under the playing song: it jumps when you let go.</p>
      <p><b>On a phone:</b> StageQ GO opens on a <b>Perform</b> screen laid out like StageQ Remote: what's playing, Standby with ▲ ▼, a big GO, Stop one, Fade all, Pause, PANIC and the cue list (tap a cue to make it the standby; a playing cue shows ❚❚ to pause just that cue, ▶ to resume it, and ■ to stop it). Everything else is in the <b>☰</b> menu: Edit cues, Settings, StageQ Remote, File and Help. While editing, GO and Stop all stay at the top. Turn the phone on its side for the cue list beside the controls.</p>
      <p><b>Remote mode:</b> the <b>StageQ Remote</b> button turns StageQ GO into the Remote for StageQ on your Mac or PC. Tap <b>Scan QR code</b> and point the camera at the QR code in StageQ's Settings → Remote control, or type the address and pairing code (see Tablet and phone remote).</p>`,
  },
  {
    id: 'files', title: 'Saving and files',
    html: `
      <p>Shows are saved as <code>.stageq</code> files (File → Save, ⌘S). The first time you save a show (or use Save As), StageQ makes a folder with the show's name and saves the show inside it. It then asks about the audio: <b>Copy Audio to Folder</b> puts a copy of every song in the folder's <b>Audio</b> folder and leaves your originals where they are; <b>Move Audio to Folder</b> moves the songs there, so any other show using them will need them found again; <b>Save Project Only</b> leaves the songs where they are and links to them (use <b>Replace file…</b> in the inspector if they move). With Copy or Move, songs you add later are copied in when you save. Songs load faster from a local drive, and the whole show folder can go to another computer or a USB stick and still find its audio. StageQ also autosaves after every change, so an unexpected quit doesn't lose work.</p>
      <p><b>Start screen:</b> when StageQ opens it shows your recent shows (name, folder, when you last opened it, and how many cues and lights it has), with <b>New Show</b>, <b>Open Show…</b>, <b>New from Lighting Template…</b>, <b>Open Demo Show</b> and <b>Restore from Backup…</b>. Double-click a show (or select it and press Enter) to open it. A show on an external drive that isn't plugged in is greyed out as <i>Drive "NAME" not connected</i>; plug the drive in and it becomes available a few seconds later. A show that was moved or renamed says <i>Not found</i>: use <b>Find It…</b> to open it from its new place. The × on a row removes it from the list only; the show itself isn't touched. Open the start screen any time with <b>File → Start Screen…</b>, or use <b>File → Open Recent</b>. To have StageQ reopen the last show instead, untick <i>Show this screen when StageQ opens</i> (also in Settings → Live show). If StageQ crashed with unsaved changes, it skips the start screen and recovers them first. Double-clicking a .stageq file opens that show straight away, in the StageQ that's already open if there is one. If a cue is playing, StageQ asks first.</p>
      <p>⌘Z and ⇧⌘Z undo and redo almost any edit.</p>`,
  },
  {
    id: 'backups', title: 'Autosave, backups and updates',
    html: `
      <ul>
        <li><b>Autosave:</b> every change is kept a moment after you make it. If the app or the computer crashes, MSP StageQ opens with your unsaved changes and a green bar asking whether to keep and save them or go back to the last saved version.</li>
        <li><b>Backups:</b> a copy of the show is written every time you save and every few minutes while you're working (Settings → Autosave &amp; backups). The newest 30 per show are kept. Use <b>File → Restore from Backup…</b> to open one.</li>
        <li><b>Saving is crash-safe:</b> the show is written to a temporary file first, so a crash mid-save never damages your show file.</li>
        <li class="store-only"><b>Updates:</b> this version came from the Microsoft Store, which updates it for you. To check by hand, use Help → Check for Updates in Microsoft Store.</li>
        <li class="store-only"><b>Beta:</b> a version with a <b>Beta</b> label by its number has the newest features, but hasn't been through a real show yet. The Store installs updates by itself, and they can be betas. For a live show, the stable version is on <button class="link" data-ext="https://mastersymp.github.io/msp-stage-q/">our download page</button>. Keep a copy of your show first: anything made with a beta's new features may be lost if you save the show in the older version.</li>
        <li class="store-only"><b>Before you uninstall:</b> Windows deletes StageQ's settings and backups along with a Store app. Shows you saved in your own folders stay. To keep the backups too, copy them somewhere else first (File → Show Backups Folder).</li>
        <li class="not-store"><b>Updates:</b> when a new version is released, a bar at the top tells you. Click <b>Install update</b>: StageQ offers to save your show, downloads the new version (with a progress bar), then restarts on it. Because StageQ downloads it itself, a Mac doesn't ask for the Terminal or <i>Open Anyway</i> step. <b>Download page</b> still lets you install by hand. Turn the alert off or check by hand in Settings → About, or use Help → Check for Updates. (On a Mac, StageQ needs to be able to write to the folder it's in, such as Applications, which an administrator account can.)</li>
        <li class="lighting-only not-store"><b>Stable and beta:</b> a stable version has already run a real show. A beta has the newest features first, and shows a <b>Beta</b> label by the version number. You get stable versions only, unless you turn on <b>Get beta updates</b> in Settings → About. When a new beta comes out, a bar at the top tells you once, and nothing installs unless you choose it. To go back from a beta, install the stable version from the download page. Keep a copy of your show first: anything made with a beta's new features may be lost if you save the show in the older version.</li>
      </ul>`,
  },
  {
    id: 'test', title: 'Test StageQ', computerOnly: true,
    html: `
      <p><b>Help → Test StageQ…</b> opens a test show with one short cue for each feature. Read the note at the top, press <b>GO</b> and check that you see and hear what it says. Write down the numbers of the cues that fail, then send them with <b>Help → Report a Bug…</b>. A number means the same test on every computer.</p>
      <p><button class="primary" data-act="test-stageq">Test StageQ…</button></p>
      <ul>
        <li><b>On-screen lights:</b> nothing to connect. Watch the stage view. DMX is turned off while you test, so real lights stay out of it.</li>
        <li><b>My lights:</b> open the show with your lights first. StageQ makes the tests for what those lights can do, at their own addresses, and sends them to your DMX output. Tests your lights can't do are left out: count them as not tested, not as a fail. Moving heads will move. Fog machines, fans and lasers are left out.</li>
        <li><b>Two DMX universes:</b> a short extra test for shows with more than one universe.</li>
      </ul>
      <p>Group 400 has flashing lights, so skip it if anyone near could be affected. The test show opens as an untitled show and never changes yours.</p>
      <h3>Checks to do by hand</h3>
      <p>The test show can't do these by itself. Use a saved copy of it, never a show you need. Skip any you don't have the gear for.</p>
      <p><b>Your show files</b></p>
      <ol start="1">
        <li><b>Save As.</b> Save the show under a new name and choose Copy Audio to Folder. You get a folder with the show and its Audio folder inside.</li>
        <li><b>Close and open again.</b> Close StageQ and open the saved show from the start screen. The cues, lights and sound are all there.</li>
        <li><b>Move the folder.</b> Close StageQ, move the show's folder somewhere else, then open the show from there. Every sound still plays.</li>
        <li><b>Crash recovery.</b> Rename a cue, wait 10 seconds and don't save. Force StageQ to quit (Mac: Option + Command + Esc. Windows: Task Manager). Open it again: a green bar offers your unsaved change back.</li>
        <li><b>Backups.</b> Choose File → Restore from Backup and open an older copy. It opens with its cues.</li>
      </ol>
      <p><b>Working safely</b></p>
      <ol start="6">
        <li><b>Perform.</b> Click Perform at the top right, then try to rename, drag and delete a cue. Nothing changes. GO, Pause, Panic and Blackout still work.</li>
        <li><b>Sandbox, throw away.</b> Back in Edit, press S, change a cue, then click Throw away. The show is exactly as it was.</li>
        <li><b>Sandbox, keep.</b> Press S, change a cue, then click Keep changes. The change stays.</li>
        <li><b>Closing.</b> Play a cue with sound and lights, then quit StageQ. The sound stops and the app closes with no error message.</li>
      </ol>
      <p><b>Tablet, phone and StageQ GO</b></p>
      <ol start="10">
        <li><b>Connect.</b> In Settings → Remote control, tick the box and scan the QR code. Type the pairing code if it asks. The cue list appears on the tablet or phone.</li>
        <li><b>Run the show from it.</b> Press GO, Pause, Stop one, Fade all and PANIC there. The computer follows each one straight away.</li>
        <li><b>Live tab.</b> Press a Live button on the remote. The lights change on the computer's stage view.</li>
        <li><b>Lost connection.</b> Turn the device's WiFi off for 10 seconds, then on again. The show keeps running, and the remote connects again.</li>
        <li><b>StageQ GO.</b> Open the saved show in StageQ GO, picking the show file and its audio files together. Cues 101 to 118 sound right.</li>
      </ol>
      <p><b>Extra gear and updates</b></p>
      <ol start="15">
        <li><b>DMX unplugged.</b> With lights on, unplug the DMX box. The DMX status at the top turns red. Plug it back in: the status turns green and the lights come back by themselves.</li>
        <li><b>MIDI.</b> Connect a MIDI controller and choose it in Settings → MIDI. Learn a button for GO, then press it. The next cue fires.</li>
        <li><b>MIDI on a Live button.</b> Select a Live button, click Learn next to MIDI and press a pad. The pad now works that button.</li>
        <li><b>Updating.</b> When StageQ offers an update, click Install update. It downloads, restarts on the new version, and your show still opens.</li>
      </ol>`,
  },
  {
    id: 'bugs', title: 'Report a bug',
    html: `
      <p>Something went wrong? Use <b>Help → Report a Bug…</b> (or the button below). Describe what happened and what you were doing, and StageQ adds the version, your computer type, the DMX status and the recent log. You see exactly what will be sent, and nothing goes until you press <b>Send report</b>. Add your email or phone only if you'd like a reply. It needs an internet connection.</p>
      <p><button class="primary" data-act="report-bug">Report a bug…</button></p>
      <p><b>The log</b> is a small file kept on this computer only. It notes errors, crashes, the window not responding, DMX interfaces connecting and dropping, and updates. It doesn't contain your show. Open it with <b>Help → Show Log File</b>.</p>`,
  },
  {
    id: 'usage', title: 'Counting computers', computerOnly: true,
    html: `
      <p>MasterSym Productions would like to know how many computers use StageQ. StageQ shows a notice about this once, and sends nothing until you've answered it. Turn it on or off any time in Settings → About, <b>Count this computer as using StageQ</b>.</p>
      <p><b>What is sent, about once a day:</b> a random ID made up for this count, the StageQ version, and whether this is a Mac or Windows computer. It goes to a private Google Sheet belonging to MasterSym Productions, which notes the first and last day it heard from that ID and how many days it was used.</p>
      <p><b>What isn't sent:</b> your name, your computer's name, your shows, songs, lights or anything about them. The ID isn't the one bug reports use, so the two can't be matched. As with any website, Google can see the internet address the message came from; it isn't written in the sheet.</p>
      <p>It waits while a cue is running, and without internet it just tries again later. Turning it off also deletes the ID from this computer.</p>`,
  },
  {
    id: 'support', title: 'Support StageQ',
    html: `
      <p>MSP StageQ is free. If it helps your shows, you can support its development with a PayPal donation. Any amount is appreciated.</p>
      <p><button class="primary" data-ext="https://paypal.me/OJSymister">Donate in US dollars (PayPal)</button>
        <button data-ext="https://paypal.me/OSymister">Donate in Jamaican dollars (PayPal)</button></p>
      <p class="muted small">The links open PayPal in your browser.</p>`,
  },
  {
    id: 'tips', title: 'Show-day tips',
    html: `
      <ul>
        <li>The clock at the top right shows the time of day. Click it to switch between 12- and 24-hour.</li>
        <li>Switch to <b>Perform</b> (top right) before the show starts, so nothing can be changed by accident.</li>
        <li>Turn on <b>GO protection</b> in Settings so an accidental double-tap of Space can't skip a cue.</li>
        <li>Run through the show once with only the virtual stage, then connect the rig.</li>
        <li>Put a Light cue at the top of the list for your walk-in look and one at the end for the bow.</li>
        <li>Shortcuts can be changed in <b>Settings → Keyboard shortcuts</b>, for example to map GO to a foot pedal that sends a key press.</li>
      </ul>`,
  },
];
