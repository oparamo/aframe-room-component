---
"@oparamo/aframe-room-component": major
---

The `a-doorhole` primitive is now `a-opening`, and `a-doorlink` is now `a-portal`. Rename them in your markup; the old names are not registered.

The components behind the primitives now start with `room-`, so they don't clash with another library's `wall` or `floor`, which A-Frame refuses to register twice. `wall`, `floor`, `ceiling` and `sides` are now `room-wall`, `room-floor`, `room-ceiling` and `room-sides`, `doorhole` is `room-opening`, and `doorlink` is `room-portal`. `room` keeps its name. Scripts that use these names need the new ones, such as `setAttribute('room-wall', 'height', 3)`; the attributes on the primitives are unaffected.

A portal builds only its `a-floor`, `a-ceiling` and `a-sides` children. Another entity with one of their components, such as `<a-entity floor>`, no longer gets a surface.
