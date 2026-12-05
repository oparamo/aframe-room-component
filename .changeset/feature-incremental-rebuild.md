---
"@oparamo/aframe-room-component": minor
---

Moving a room or portal, or changing its attributes, at runtime rebuilds only the geometry it affects, batched into one pass per frame. A wall, floor or ceiling whose shape hasn't changed keeps its geometry, so a moving room triangulates again only the walls whose openings slide to stay at their portals.
