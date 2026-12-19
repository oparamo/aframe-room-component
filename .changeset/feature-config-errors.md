---
"@oparamo/aframe-room-component": minor
---

Markup mistakes log instead of stopping the scene. A room with too few walls, or with `width` and `length` but not four walls, an element under the wrong parent, and a portal whose `from` or `to` matches nothing or something other than an `a-opening` each log a `console.error` naming the element and are skipped, and the rest of the scene builds. A `width`/`length` room warns about wall `position`s it ignores. An `a-portal` can now be a child of any entity except an `a-opening`.

Rooms and portals are checked on every build, and each problem is logged once. A room added before its walls builds once it has enough of them, and a room that breaks the rules at runtime, such as by losing walls, disappears and closes the doorways into it until it's fixed. When two portals name the same `a-opening`, the first keeps it and the other logs which portal has it, then takes over if the first is removed or pointed elsewhere.
