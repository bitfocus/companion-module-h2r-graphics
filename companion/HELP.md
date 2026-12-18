## H2R Graphics

Use this module to send commands to H2R Graphics. Be sure to check your IP address, Port and Project ID all from the H2R Graphics launcher.

**Available commands**

- Run, and turn auto-cue next on or off
- Hide all, on every output or just one
- Show/Hide graphics
- Update contents of graphics
- Change Position, Offset and scale
- Set custom themes to each graphic
- Run, pause, reset and adjust timers, including Timer elements in Build graphics
- Update scores and set a score graphic's active team
- Step through multi-step OGraf graphics
- Show, hide or toggle layers of Build graphics, with their in and out animations
- Use H2R Graphics `text` and `list` variables within your Companion UI

Some actions need H2R Graphics v3.5 or later: Build graphic timers, Score active team, OGraf next step, and adding time to the older Time / Big Timer graphics.

Some need H2R Graphics v3.6 or later: Hide all on one output, Auto-cue next after Run, and Build - Show/Hide layer.

**Showing and hiding Build layers (H2R Graphics v3.6)**

**Build - Show/Hide layer** shows, hides or toggles one layer of a Build graphic. While the graphic is on air, the layer plays its own in or out animation from the builder's animation timeline, delay included, every time. A layer with no animation just appears or disappears.

- Set a layer's ID in the builder to find it easily, and to keep buttons working if the graphic is rebuilt. Give several layers the same ID to show and hide them together.
- Hiding a layer here is the same as the eye icon in the builder: it stays hidden in the project until it's shown again, including the next time the graphic goes on air.
- The **Build - Layer visible** feedback and the `graphic_<id>_<layer>_visible` variables show whether a layer is shown. There's a preset for each layer under **Build layers**.

**Run cues the next graphic (H2R Graphics v3.6)**

From H2R Graphics v3.6, each Run cues the next graphic in the rundown, so pressing a Run button again steps down the rundown. This is on by default. Turn it off with the **Auto-cue next after Run** action, or in the Run menu in H2R Graphics. The `auto_cue_next` variable and the **Auto-cue next after Run** feedback show whether it's on.

**Timer variables for other modules**

Timer graphics (Time and Big Timer count down / count up, and the Speaker Timer) publish their times as plain numbers, so other Companion modules can follow them, for example to show a speaker timer with warning colours and a progress bar. They update every second and as soon as a timer is run, paused, reset or has time added or removed.

- `graphic_<id>_duration_ms`: the set duration in milliseconds, such as `300000` for 5:00. Empty for count up timers, which have no duration.
- `graphic_<id>_elapsed_ms`: the time run so far. It keeps going past the duration.
- `graphic_<id>_remaining_ms`: the time left, negative once over: `-12000` is 12 seconds over. It doesn't stop at 0, even if the graphic holds at zero. Empty for count up timers.
- `graphic_<id>_state`: `running`, `paused` or `reset`.
- Adding or removing time while a timer runs changes its duration, not its elapsed time: add a minute to a 5:00 timer and the duration becomes 6:00. If Companion or the connection restarts while a timer is running, time added before that is counted as elapsed instead.
- Speaker Timer only: `graphic_<id>_warning_s` and `graphic_<id>_critical_s`, the time left in seconds when it changes to its first and second warning colours.
- Timer elements in Build graphics have the same set as `graphic_<id>_<itemId>_duration_ms`, `_elapsed_ms` and `_remaining_ms`.
- Video and audio graphics have `graphic_<id>_length_ms` and `graphic_<id>_remaining_ms`.

The `active_timer_duration_ms`, `active_timer_elapsed_ms`, `active_timer_remaining_ms`, `active_timer_state`, `active_timer_name` and `active_timer_id` variables follow the "current timer": the timer graphic on air, or else the one run last. Their names don't include a graphic ID, so buttons and presets that use them work in any project.
