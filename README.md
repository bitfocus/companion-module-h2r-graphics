# companion-module-h2r-graphics

See HELP.md and LICENSE

# Module Development

## Pushing changes for inclusion in the beta

1) Push all changes to the repo
2) Use `npm version major|minor|patch` to bump the version number
3) Use `git push --follow-tags` to push the new version number.
4) Reach out on the `#module-development` channel in Slack to get the new changes included in the next beta.

## Changelog

**v3.12.0**

Support for H2R Graphics v3.6.

- New: Hide all can hide just one output (1-4 or Utility), with a preset for each. Needs H2R Graphics 3.6.
- New: Auto-cue next after Run action (on/off/toggle), feedback, `auto_cue_next` variable and a toggle preset. Needs H2R Graphics 3.6.
- New: Build - Show/Hide layer action (show/hide/toggle) for the layers of Build graphics. On air, the layer plays its own in or out animation. Pick a layer, or enter its ID from the builder; layers sharing an ID change together. Needs H2R Graphics 3.6.
- New: Build - Layer visible feedback, `graphic_<id>_<layer>_visible` variables, and a show/hide preset for each layer under Build layers.
- New: `graphic_<id>_filename` variable for image, video and audio graphics: the file's name as it was imported (or an image's URL or variable).
- New: `graphic_<id>_length` variable for video and audio graphics (HH:MM:SS).
- New: Timer variables in milliseconds, so other modules (such as a pixel clock speaker timer) can follow H2R timers: `graphic_<id>_duration_ms`, `_elapsed_ms`, `_remaining_ms` (negative when over) and `_state` for Time, Big Timer and Speaker Timer graphics, the same `_ms` set for Build graphic timer elements, and `graphic_<id>_length_ms` / `_remaining_ms` for video and audio.
- New: Speaker Timer warning times as `graphic_<id>_warning_s` and `graphic_<id>_critical_s`.
- New: "Current timer" variables with fixed names (`active_timer_duration_ms`, `_elapsed_ms`, `_remaining_ms`, `_state`, `_name`, `_id`), following the timer graphic on air or the one run last.
- Change: With H2R Graphics 3.6, Run also cues the next graphic in the rundown, unless auto-cue next is turned off.
- Fix: Timer and video/audio time variables showed `01:01:00` at zero, lost a minute or an hour when a countdown was over by exactly that much (`-00:00:00` at one minute over), and put a minus sign on the seconds part.
- Fix: The connection crashed when the project had a Social graphic with no message yet, such as one added from H2R Graphics 3.6's Social page or Add graphic. A graphic with data the module doesn't expect is now skipped with a warning instead of crashing the connection.
- Fix: Presets set to use the graphic's label showed nothing, as their text pointed at the wrong connection name.

**v3.11.0**

Support for H2R Graphics v3.5.

- New: Timer actions (Run, Pause, Reset, Add/Remove time, Set duration) control Timer elements in Build graphics. Pick one timer element or leave it on "All timers in the graphic". Needs H2R Graphics 3.5.
- New: Build graphic timer elements published as `graphic_<id>_<itemId>` (HH:MM:SS, live) and `graphic_<id>_<itemId>_state` (running/paused/reset) variables.
- New: Update content - Score - Active team action, to highlight a team or clear it. Needs H2R Graphics 3.5.
- New: Score - Active team feedback, plus `graphic_<id>_active_team` and `graphic_<id>_active_team_name` variables.
- New: OGraf - Next step action for multi-step OGraf graphics, with `graphic_<id>_step` and `graphic_<id>_steps` variables. Needs H2R Graphics 3.5.
- New: OGraf graphics show their name in graphic dropdowns.
- New: Add/Remove time and Set duration work with the older Time and Big Timer graphics (count down / count up). Needs H2R Graphics 3.5, as earlier versions broke the graphic.
- Fix: Set duration - Timer now lists Big Timer countdown and count up graphics.
- Fix: Score team dropdowns list every team on the project's score graphics, not just teams 1 and 2.
- Fix: Google Sheet - Select Row and List - Select Row did nothing for Next/Previous/Match until a row number had been typed in.

**v3.10.2**

- Fix: The connection got stuck on "Initializing" and never connected to H2R Graphics, caused by a build tooling change in v3.10.1.
- Change: Runs on Node 22, removing the "unsupported node18 runtime" warning in Companion 5.2.

**v3.10.1**

- Fix: An action that failed (an unknown graphic label, H2R closed, or a wrong Project ID) crashed and restarted the connection; it now logs a warning instead.
- Fix: Project ID is validated as four uppercase letters in the connection settings.

**v3.10.0**

- New: Update content - Build action, to set the text items of a Build graphic.
- New: Update content - Custom HTML now pushes values straight into the graphic's GDD fields.
- New: Add/Remove graphic from output action, for outputs 1-4 and Utility (set/add/remove/toggle).
- New: Google Sheet - Select Row can match a row on a column value, not just a row number.
- New: Google Sheet actions accept a tab name, sheet ID or variable, so the sheet can be chosen at runtime.
- New: Graphics can be targeted by their label as well as their ID, so buttons survive switching projects.
- New: Graphic Status feedback accepts variables.
- New: `graphic_<id>_status` and `graphic_<id>_on_air` variables.
- New: `graphic_<id>_outputs` variable listing the outputs a graphic appears on.
- New: `graphic_<id>_second_line` and `graphic_<id>_third_line` variables for Lower Thirds.
- New: Build graphic text items published as `graphic_<id>_<itemId>` variables.
- New: Timer actions accept variables, and read HH:MM:SS, MM:SS or a plain number of seconds.
- Fix: Update content - Custom HTML sent nothing at all, so the fields had no effect.
- Fix: Add/Remove time - Timer stopped working on newer Companion versions.
- Fix: Set text variable only offered `[text.1]` to `[text.6]`; it now lists the project's own variables.
- Fix: Lower Third line three was missing from both the update action and the variables.
- Fix: `list<n>_selected_row_number` was always blank.
- Fix: Custom HTML fields with the same name on different graphics overwrote each other.
- Fix: Graphic dropdowns are now searchable.
- Fix: Restored linting on ESLint 9.

**v3.9.0**

- New: Google Sheet - Select Row action (next/previous/number).
- New: Google Sheet - Refresh sheet data action.
- New: Telestrator - Set tool action.
- New: Telestrator - Set color action.
- New: Telestrator - Set brush size action.
- New: Telestrator - Undo action.
- New: Telestrator - Delete all action.
- New: Progress - Set % complete.
- Fix: Added some missing default graphic names.

**v3.8.0**

- Fix: Added "Stretch" to Animated Lower Third action.
- Fix: Add Video and Audio elapsed timing back into the app.

**v3.7.0**

- New: Refresh Webpage graphic action.
- New: Use internal variable in `addVariableSelectRow` action.

**v3.6.0**

- New: Score variables added for each score level and a collective team score.
- New: Draw on screen presets added.
- Fix: List "Add row" and "Select row" now accept variables as the list number.

**v3.5.0**

- New: Use Companion variables when setting `text.x` values.
- New: Use Companion variables when adding rows to lists.
- New: Parse `[listX.rowY.cellZ]` variables and show them on Companion buttons.
- New: Use graphic `labels` on presets (option in settings).
- New: `Toggle Cue on/off` status change for graphics.

**v3.4.0**

- New: Social variables added.
- New: Clear Map pins action.
- Fix: PNG toggle in config now working as expected.

**v3.3.0**

- New: Show/Hide graphic (using Text or Variable).
- New: Autohotkey instructions added for automating and launching H2R Graphics.
- New: Preset updates for Big timers and Image Sequence graphics.
- Fix: Timer logic refactored.

**v3.2.0**

- New: New timer graphics added.
- New: Set transition override for any graphic.
- New: Set and show Speaker Timer message.
- Fix: Lower Third animated Line Two not working as expected.

**v3.1.1**

- Package.json cleanup
- Remove pkg from Github

**v3.1.0**

- Support for new Utility graphics
- Fix for crashing when user's project had no Dynamic Text

**v3.0.1**

- Cleanup and help.md improvements

**v3.0.0**

- Support for Companion v3.x
- Removal of H2R Graphics v1 support.

**v2.2.0**

- Now supporting `Text` and `List` variables.
- Added `Now next then`, `Map`, `Checklist` and `QR code icons`.
- Fix: Select List index when setting and adding to Varaible Lists.

**v2.1.0**

- Support for more graphic types.
- Rename "Two Line" to "Animated Lower Third".
- Hiding some error logs for failed feedbacks.

**v2.0.0**

- Completely re-written to allow for switching between H2R Graphics v1 and v2
