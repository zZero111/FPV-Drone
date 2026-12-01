# FPV Forge

Build an FPV quad from real-style parts (frame, motors, props, ESC, battery, camera), see its weight, thrust-to-weight, hover throttle, flight time and top speed, then fly it in a field with an 8-gate race track, a bando, containers and a water tower.

- **Physics** (500 Hz): DC motor model (KV, resistance, rotor inertia), prop thrust/torque with advance ratio (pitch speed limits top speed), battery sag and capacity, rotor and body drag, ground effect, prop wash / vortex ring, wind and gusts, gyroscopic and motor reaction torques, rigid-body collisions and crashes, ESC overheating.
- **Flight controller**: Betaflight-style Actual rates, PID + feedforward, air mode, Acro / Angle / Horizon modes, tunable in the Tune tab.
- **Controls**: touch sticks, keyboard, or a gamepad / RC radio in USB joystick mode (mappable, with calibration).
- Uses a vendored copy of three.js (MIT, `lib/`).

Run locally with any static server, e.g. `python3 -m http.server`, then open http://localhost:8000. Or enable GitHub Pages (Settings → Pages → deploy from branch).
