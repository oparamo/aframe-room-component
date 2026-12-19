---
"@oparamo/aframe-room-component": patch
---

Openings that can't fit their wall are now skipped and logged. Before, two overlapping openings cut a single hole, an opening wider than its wall cut none while its portal still built a tunnel into the wall, a window whose sill was above the top of its wall stretched the wall up to it, and an opening on a wall of no length produced invalid geometry. Now the later of two overlapping openings in markup, an opening wider than its wall, a window at or above the top of its wall and one on a wall of no length leave both walls solid, the portal builds nothing, and a `console.error` names the portal and says which end failed and why. Openings that don't overlap can still share a wall, so a high window can sit above a door.

A portal with one good end and one missing one, such as a `to` that matches nothing or a room that was removed, also leaves the good end's wall solid. Before, it cut a hole with nothing behind it.
