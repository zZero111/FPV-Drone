# FPV Forge

Build an FPV quad from real-style parts, see its weight, thrust-to-weight, hover throttle, flight time and top speed, then fly it with realistic physics across four maps.

- **5 maps**: Arena (indoor league venue with LED gates, inflatable arches, a container tunnel and scaffold dive), Valley (race field, bando & factory, hills, mountain, river, power lines), City (skyscrapers, parking garage, crane, skybridge, street circuit), Coast (beach, pier, sea stacks and arch, lighthouse cliffs, river gorge) and Stadium (pro race stadium + skatepark).
- **Game modes**: Race (15 tracks incl. real-event style layouts with ladders, split-S, hurdles and flag slaloms; medal times, best-lap ghost, WRONG WAY / missed-gate warnings, adjustable gate size), Freestyle (trick scoring: flips, rolls, power loops, dives, proximity, named gaps, combos), Challenges (ring courses, tower/cliff dives, gap hunts, trick attacks, precision landings, with gold/silver/bronze medals) and Free fly.
- **Online multiplayer** (up to 8 pilots): host a room and share the 5-letter code or invite link. Everyone sees each other's own builds with name tags; the host picks map / mode / track and can start head-to-head races (1-5 laps, synced countdown, live positions, results) or timed freestyle battles. Text chat included. Uses WebRTC peer-to-peer via PeerJS (its free public broker introduces players; no game server needed). To use your own PeerJS server add `?peerhost=HOST&peerport=PORT&peerpath=/` to the URL.
- **Drone mechanics**: chipped/bent props from knocks (less thrust, vibration), motor heating with power loss when overheated, ESC burn-outs, battery sag, prop wash, turtle mode, in-flight camera tilt (`[` / `]`).
- **Freestyle**: 18 tricks incl. split-S, juicy flick, Mac twist, barrel roll, orbit, inverted hang, rocket, perch landings and multiplayer formation flight; repeating a trick in a combo is worth half. Moving traffic in the City.
- **Replays** of the last 60 seconds with chase, FPV, orbit and tripod cameras; **goggle video looks** (Digital HD, Analog with static and range breakup) with speed blur.
- Gates: square, hoops, flag pairs, dive and hanging gates; a marker / edge arrow always points to the next gate.
- **Easy controls**: Easy mode (default) self-levels, holds height and brakes when you let go. Push up to take off, no arming needed. One-stick steering (right stick: up = forward, left/right = turn), floating touch sticks with adjustable sensitivity, and auto-respawn at the last gate after a crash.
- **Flight modes**: Easy (self-level + altitude hold + auto-brake, the default), Angle, Horizon, and Acro (full manual, how real FPV pilots fly). Mid-stick throttle is hover in the manual modes (Betaflight-style throttle curve).
- **Customisation**: 15 frames (incl. 2.5" cinewhoop, 4" lightweight, squashed X, deadcat, 6" mid-range), 13 motors, 13 props, 18 batteries. Accessories that change the physics (prop guards, LED strips, GPS with home arrow, lost-model buzzer, extra action cam), paint schemes, custom colours, frame finish (gloss / matte / forged carbon / painted), prop style, motor bell finish, antenna type and LED colour.
- **Controls**: rate profiles + low/high rates button, turtle mode, Angle-mode throttle assist, touch sticks in modes 1-4 with adjustable size, opacity and sensitivity; tilt-your-phone flying; keyboard; any gamepad or RC radio (USB joystick) with press-to-bind setup, deadzone, expo, calibration and rumble.
- **Physics** (500 Hz): DC motor model (KV, resistance, rotor inertia), prop thrust/torque with advance ratio (pitch speed limits top speed), battery sag and capacity, rotor and body drag, ground effect, prop wash / vortex ring, wind and gusts, gyroscopic and motor reaction torques, rigid-body collisions and crashes, ESC overheating.
- **Flight controller**: Betaflight-style Actual rates, PID + feedforward, air mode, Acro / Angle / Horizon modes, tunable in the Tune tab.
- **Controls**: rate profiles + low/high rates button, turtle mode, Angle-mode throttle assist, touch sticks, keyboard, or a gamepad / RC radio in USB joystick mode (mappable, with calibration).
- Uses vendored copies of three.js and PeerJS (both MIT, `lib/`).

Run locally with any static server, e.g. `python3 -m http.server`, then open http://localhost:8000. Or enable GitHub Pages (Settings → Pages → deploy from branch).

## Updating

After changing any file in `js/`, run `python3 tools/stamp.py` before committing. It stamps every module import with a version (`?v=...`) so players' browsers load the new code instead of a cached copy. The version shows next to the logo and in the pause menu.
