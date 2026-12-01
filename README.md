# FPV Forge

Build an FPV quad from real-style parts (frame, motors, props, ESC, battery, camera), see its weight, thrust-to-weight, hover throttle, flight time and top speed, then fly it over real FPV terrain: a race field with 8 gates, an abandoned factory (bando) with a smokestack and silos, rolling wooded hills, a mountain to dive, a river with a bridge to fly under, power lines and a dense forest. Pick your spot from the pause menu.

- **6 race tracks** (pick from the pause menu): Beginner Loop, Field Sprint, Bando Run, Hill Flow, River Run and the point-to-point Mountain Descent. Square gates, hoops, flag pairs, dive gates and hanging gates; a marker / edge arrow always points to the next gate; best laps saved per track and build.
- **Easy controls**: Easy mode (default) self-levels, holds height and brakes when you let go. Push up to take off, no arming needed. One-stick steering (right stick: up = forward, left/right = turn), floating touch sticks with adjustable sensitivity, and auto-respawn at the last gate after a crash.
- **Flight modes**: Easy (self-level + altitude hold + auto-brake, the default), Angle, Horizon, and Acro (full manual, how real FPV pilots fly). Mid-stick throttle is hover in the manual modes (Betaflight-style throttle curve).
- **Physics** (500 Hz): DC motor model (KV, resistance, rotor inertia), prop thrust/torque with advance ratio (pitch speed limits top speed), battery sag and capacity, rotor and body drag, ground effect, prop wash / vortex ring, wind and gusts, gyroscopic and motor reaction torques, rigid-body collisions and crashes, ESC overheating.
- **Flight controller**: Betaflight-style Actual rates, PID + feedforward, air mode, Acro / Angle / Horizon modes, tunable in the Tune tab.
- **Controls**: touch sticks, keyboard, or a gamepad / RC radio in USB joystick mode (mappable, with calibration).
- Uses a vendored copy of three.js (MIT, `lib/`).

Run locally with any static server, e.g. `python3 -m http.server`, then open http://localhost:8000. Or enable GitHub Pages (Settings → Pages → deploy from branch).
