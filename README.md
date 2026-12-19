# aframe-room-component

[![Version](http://img.shields.io/npm/v/@oparamo%2faframe-room-component.svg?style=flat-square)](https://npmjs.org/package/@oparamo/aframe-room-component)
[![License](http://img.shields.io/npm/l/@oparamo%2faframe-room-component.svg?style=flat-square)](https://npmjs.org/package/@oparamo/aframe-room-component)

A set of [A-Frame](https://aframe.io) components for quickly creating rooms connected by doors.

This is a fork of Hazel Fraticelli's [aframe-room-component](https://github.com/omgitsraven/aframe-room-component), ported to TypeScript and extended with walking collision, windows and runtime rebuilds.

aframe-room-component is built with the help of AI coding tools; [AI_DISCLOSURE.md](AI_DISCLOSURE.md) says how.

## Demo

The [demo](https://oparamo.github.io/aframe-room-component/) shows every feature in one walkable scene. Move with WASD and drag to look. The signpost in front of you explains the rest.

The [performance page](https://oparamo.github.io/aframe-room-component/perf.html) builds a grid of rooms joined by doorways and reports frame rate, draw calls and what this library costs per frame. Add `?rooms=N` to change the room count (100 by default).

## Installation

### Browser

```html
<head>
  <script src="https://aframe.io/releases/1.8.0/aframe.min.js"></script>
  <script src="https://cdn.jsdelivr.net/npm/@oparamo/aframe-room-component@2.0.0/dist/aframe-room-component.min.js"></script>
</head>

<body>
  <a-scene>
    <a-room position="-2 0 -2" material="color:#866">
      <a-wall position="4 0 0"></a-wall>
      <a-wall position="4 0 4"></a-wall>
      <a-wall position="0 0 4"></a-wall>
      <a-wall position="0 0 0">
        <a-opening id="holeA"></a-opening>
        <a-portal from="#holeA" to="#holeB" position="2.5 0 0"></a-portal>
      </a-wall>
    </a-room>
    <a-room position="0 0 -3">
      <a-wall position=" 1 0 -1" material="color:#787"></a-wall>
      <a-wall position=" 1 0  1" material="color:#877">
        <a-opening id="holeB"></a-opening>
      </a-wall>
      <a-wall position="-1 0  1" material="color:#878"></a-wall>
      <a-wall position="-1 0 -1" material="color:#778"></a-wall>
    </a-room>
  </a-scene>
</body>
```

### npm

```bash
npm install @oparamo/aframe-room-component
```

```js
import 'aframe';
import '@oparamo/aframe-room-component';
```

## Usage

### Overview

A set of primitives for laying out rooms connected by doors in A-Frame. Attributes in *italics* are material/height shorthands inherited from the parent element.

| Primitive | Purpose | Attributes |
| - | - | - |
| `a-room` | Contains a set of walls and other objects. | `position`, `outside`, `height`, `width`, `length`, `collidable`, *`material`* |
| `a-wall` | Marks one corner of the room; the wall runs from it to a neighboring corner. | `position`, `height`, `uv-scale`, `collidable`, *`material`* |
| `a-opening` | Marks a wall so a portal can connect to it. | (none) |
| `a-portal` | Connects two openings and positions them along their walls. | `from`, `to`, `position`, `width`, `height`, `floor-height` |
| `a-floor`, `a-ceiling`, `a-sides` | Attach materials to room/portal surfaces. | `uv-scale`, *`material`* |

### Hierarchy

An `a-scene` can contain multiple `a-room`s.

An `a-room` must contain at least three `a-wall`s. Set `outside="true"` on a room to make its walls describe the exterior of a building rather than an interior. Every surface of an outside room faces outward: its walls face away from the building, its `a-ceiling` is a roof facing up, and its `a-floor` faces down.

Each `a-wall` marks a corner of the room, and its wall runs from that corner to the corner of the wall before or after it. The room picks the direction that makes its walls face in, or out for an outside room, so in an outside room each wall usually runs to the corner listed before it. An `a-wall` can have any A-Frame entity as a child. Walls are rotated so their local `x` axis points along the wall, which means a child entity's `x` coordinate is its distance along the wall from the wall's own corner, `y` is height off the ground, and `z` is distance from the wall surface.

An `a-opening` must be a child of an `a-wall`. It marks where a portal connection cuts through the wall. It can have any A-Frame entity as a child (e.g. a door model or window frame). Do **not** set a `position` on an `a-opening`, because the `a-portal` it is connected to controls its position.

An `a-portal` can be a child of any entity except an `a-opening`. Its world position is used to automatically place the two connected openings as close to it as possible on their respective walls. Whether to parent the portal to the scene or to one of the walls depends on your layout: it affects whether the doorway moves with a room or stays fixed. Set `floor-height` to raise the opening above the wall baseline to create a window.

An `a-floor` and `a-ceiling` must be a child of either an `a-room` or an `a-portal`. An `a-sides` is only used inside `a-portal`s. All three carry a `material` component for their surface and can be omitted if you prefer to handle surfaces manually.

Markup that breaks these rules doesn't stop the scene. The element is skipped and a `console.error` names it and says why: a room with too few walls, an element under the wrong parent, or a portal whose `from` or `to` matches nothing or something other than an `a-opening`.

Each opening must also fit its wall. A portal wider than its wall, a window whose `floor-height` puts it at or above the top of its wall, an opening on a wall of no length, and an opening that overlaps an earlier one on the same wall in markup order are skipped the same way: the portal builds nothing and logs which end failed, and both walls stay solid. A wall is only cut where its portal can join two openings, so a portal with a missing end also leaves its other opening's wall solid. Openings can share a wall when they don't overlap, so a high window can sit above a door.

An opening belongs to one portal. If two portals name the same `a-opening`, the first one keeps it; the other builds nothing and logs which portal has it. When the first is removed or pointed elsewhere, the other takes over.

These rules hold while the page runs too. A room that stops following them, such as one left with two walls, disappears along with its floor and ceiling, the doorways into it close, and it returns once it's fixed. You can also add an `a-room` first and its `a-wall`s later: it logs that it needs at least 3 walls and builds once it has them.

An error while building one room or portal is logged the same way, and the rest of the scene still builds. Each problem is logged once, and again only if it changes or comes back after a successful build.

### Shorthands

If an `a-wall` has no `material` component, it inherits from its parent `a-room`. If an `a-floor`, `a-ceiling`, or `a-sides` has no `material`, it inherits in order from: its parent `a-portal`, then the `from` opening's wall, then the `from` opening's room. A `material` set on an element at runtime, including one that inherited until then, applies to its mesh right away, and the surfaces that inherit from that element take it too. Removing an element's `material` brings back the one it inherits. A surface with nothing left to inherit turns plain white.

If an `a-wall` has no `height` attribute, it inherits from its parent `a-room`'s `height`. The default room height is `2.4m`.

`collidable="false"` on an `a-wall` lets the player walk through it and its windows. On an `a-room` it switches off collision for everything inside the room: its walls, its windows, its floor and any portal within it, so the player passes through the walls and the floor no longer holds them up. For walls the player can walk through over a floor they still stand on, set `collidable="false"` on the walls instead. `collidable="true"` on a wall doesn't override `collidable="false"` on its room.

If an `a-room` has both a `width` and a `length` attribute, it must contain exactly four `a-wall`s, and it places them itself to form a rectangle from `(0,0)` to `(width, length)`. Wall `position`s are ignored, and a `console.warn` points out any that are set.

`uv-scale` on `a-wall`, `a-floor`, `a-ceiling`, and `a-sides` controls how many times the texture tiles per world unit. The default is `1` (one repeat per meter). Use `uv-scale="0.5"` to tile once every two meters, or `uv-scale="2"` to tile twice per meter. A-Frame only repeats a texture when the material's `repeat` is something other than `1 1`; otherwise the texture's edge pixels stretch past the first tile. To tile, set `repeat` on the material, for example `material="src: #bricks; repeat: 0.5 0.5"`, which multiplies with `uv-scale`.

### Windows

Set `floor-height` on `a-portal` to raise the opening above the wall baseline. The section of wall below the opening remains solid.

```html
<!-- Inner room, with the opening on its south wall (z=5) -->
<a-room width="5" length="5">
  <a-wall></a-wall>
  <a-wall></a-wall>
  <a-wall>
    <a-opening id="window-inside"></a-opening>
  </a-wall>
  <a-wall></a-wall>
  <a-floor></a-floor>
  <a-ceiling></a-ceiling>
</a-room>

<!-- Outer shell: its south wall (z=6) carries the exterior side of the window. In an outside room
     each wall runs to the corner listed before it, so the south wall is the one at -1 0 6. -->
<a-room outside="true">
  <a-wall position="-1 0 -1"></a-wall>
  <a-wall position="6 0 -1"></a-wall>
  <a-wall position="6 0 6"></a-wall>
  <a-wall position="-1 0 6">
    <a-opening id="window-outside"></a-opening>
  </a-wall>
</a-room>

<!-- floor-height="1" raises the bottom of the opening 1m above the floor -->
<a-portal from="#window-inside" to="#window-outside"
          position="2.5 0 5" width="1.2" height="0.8" floor-height="1">
</a-portal>
```

A window still requires two `a-opening` elements and a connecting `a-portal`, one opening on each side of the wall. For a solid window with no tunnel, omit the `a-floor`, `a-ceiling`, and `a-sides` children from the portal so no geometry is generated for the passage itself.

`room-collision` stops the player at a window because the wall under its sill is solid. A sill no higher than the player's `stepHeight` (0.3 m by default) is a step instead: the player walks up onto the portal's floor and through, so `floor-height="0.2"` makes a door with a threshold. Door portals (`floor-height="0"`, the default) let the player straight through.

### Rebuilding at runtime

Rooms and portals rebuild their geometry when they change, with nothing to wire up:

- Attributes of a room, wall, portal, floor, ceiling or sides, and `position`, `rotation` or `scale` set through `setAttribute` (as the A-Frame inspector does), rebuild right away, even while the scene is paused.
- Movement that bypasses `setAttribute`, such as the `animation` component or code that sets `object3D` directly, is picked up on the next frame, and something that keeps moving is rebuilt in place every frame after that. This covers a room or portal moving, including when its parent entity moves, and a single wall moving within its room.
- A portal added to the scene cuts its openings on the next build, and removing a portal fills them back in. Changing a portal's `from` or `to` moves its tunnel and fills in the openings it left.
- Removing a room fills in the openings that led to it.
- Adding or removing an `a-wall`, `a-opening`, `a-floor`, `a-ceiling` or `a-sides` rebuilds its room or portal. Removed elements free their geometry.

Rebuilding a room also rebuilds the portals connected to it and the rooms at their other ends, since a hole is cut only when both ends fit. Rebuilds in the same frame are batched into one pass. The pass runs in the scene's render loop, which in WebXR is the headset's frame loop, so rooms keep rebuilding in VR. This hasn't been checked on a headset yet.

A room hides itself until the first pass that tries to build it, so it doesn't show before its walls. If that build fails the room still shows, since it may hold other things. Builds never change its visibility after that, and a room with `visible="false"` stays hidden.

A portal holds on to the openings its `from` and `to` selected. If you replace an `a-room`, set the `from` or `to` of each portal that joined it again, even to the same selector, so it finds the new openings:

```js
portalEl.setAttribute('from', '#kitchenDoor');
```

To queue a rebuild by hand, call `rebuild()`:

```js
roomEl.components.room.rebuild();
```

`portalEl.components['room-portal'].rebuild()` does the same for a portal and the rooms it cuts into.

After each pass the scene emits `room-building-complete`. Its `detail.rooms` and `detail.portals` list the `a-room` and `a-portal` elements the pass built, leaving out any it skipped:

```js
sceneEl.addEventListener('room-building-complete', ({ detail }) => {
  console.log(`Built ${detail.rooms.length} rooms and ${detail.portals.length} portals.`);
});
```

## Walking collision

Add `room-collision` to any entity that has a locomotion control to prevent the player from walking through walls. It stops the player at walls, slides them along a wall they walk into at an angle, and keeps them on the floor, including through doorways and between floors at different heights. Because it reads the entity's position change each tick rather than intercepting key events, it works alongside any control that moves the entity: `wasd-controls`, gamepad controls, mobile joystick controls, VR thumbstick locomotion, and others.

Walls stop the player from both sides, whichever way they face, so an inside room with no shell around it can't be walked into from outside. Hiding an element with `visible="false"` doesn't change that: a hidden wall still stops the player. To let the player through a wall, visible or not, set `collidable="false"` on it or on its room.

The player collides with every element that has the `room-collidable` component: the walls, floors, and portal floors and sides a build makes, plus any entity of yours you add it to, such as `<a-box room-collidable>`. Collision uses the element's `mesh` from both sides, stops the player when they walk into it, and holds them up when they stand on it. The player steps up onto anything no higher than `stepHeight` above their feet, so a low box is a step, and walls taller than that stop them even when they're below the waist. Where there's nothing below them, they go back to the height they started or last [teleported](#teleporting) at; for ground that isn't flat, add `room-collidable` to it. `room-collidable="false"` switches collision off for the element and everything inside it.

The player keeps `radius` away from every wall, including in corners and when walking along a wall at a shallow angle.

**Direct pattern:** `room-collision` on the camera entity itself.

```html
<a-entity camera look-controls wasd-controls room-collision position="0 1.6 0"></a-entity>
```

**Rig pattern:** `room-collision` on a parent rig, with the camera as a child.

```html
<a-entity wasd-controls room-collision>
  <a-entity camera look-controls position="0 1.6 0"></a-entity>
</a-entity>
```

**Use the rig pattern in VR.** A headset sets the camera's position every frame, which overrides anything the direct pattern does to it. In a rig, collision follows the camera as the player walks around a room-scale space, and pushes the rig back when the player's head would go into a wall. That pushback hasn't been tried on a headset yet.

Collision works in world space, so the rig can sit inside a moved, turned or scaled entity.

### Teleporting

Moving the entity yourself counts as a walk, so a jump across a wall is stopped at the wall. To move the player without that check, call `teleport()` with the entity's new position, in the same space as its `position` attribute:

```js
rigEl.components['room-collision'].teleport({ x: 4, y: 0, z: -2 });
```

`room-collision` also accepts the jumps `aframe-teleport-controls` makes: it listens on the scene for that component's `teleported` event. Either way, the player lands on the floor below, or on one up to `stepHeight` above, and that floor's height becomes the ground they go back to where nothing is below. With no floor under the landing, they stay at the height they were put. This hasn't been tried with `aframe-teleport-controls` itself, only with the event it emits.

### Properties

| Property | Default | Description |
| - | - | - |
| `radius` | `0.4` | How far from every wall the player stays, in meters, measured around the camera. |
| `stepHeight` | `0.3` | The highest step, in meters, the player walks up onto. Walls and sills higher than this stop them. |

## Public API

These are the parts a release only changes in a major version:

- The primitives and attributes in the [overview](#overview).
- The `room` and `room-portal` component names, and `rebuild()` on `roomEl.components.room` and `portalEl.components['room-portal']`.
- The `room-building-complete` event and its `detail.rooms` and `detail.portals`.
- `room-collision` and its properties, `radius` and `stepHeight`.
- `teleport(position)` on `el.components['room-collision']`, and `room-collision` accepting the `teleported` event from `aframe-teleport-controls`.
- The `room-collidable` component: a boolean, `true` by default, that makes an element's `mesh` stop the player and hold them up, from both sides. `a-wall`, `a-floor` and `a-sides` carry it, and `collidable` on `a-wall` and `a-room` sets it. `false` switches it off for the element and everything inside it.
- The `mesh` key: each wall, floor, ceiling and sides element keeps its mesh at `el.getObject3D('mesh')`, where A-Frame's `material` component and other components look for it.

Anything else, such as the names of the other components (`room-wall`, `room-floor`, `room-ceiling`, `room-sides` and `room-opening`), the components' internal state and the system that schedules builds, can change in any release.

## Performance

Each room, wall and portal checks once a frame whether it has moved, and geometry rebuilds only when something changes. On the performance page, pausing those checks made no measurable difference to the frame rate.

The usual limit is fill rate: on a high-DPI screen with a weaker GPU, the browser shades four pixels for every one a standard screen would. If frame rate matters more than sharpness, cap the canvas size with A-Frame's `renderer` component (`maxCanvasWidth` and `maxCanvasHeight`) or lower the renderer's pixel ratio. On a 2x-display i5 Mac, a pixel ratio of 1 took 100 rooms from 46 to 60 fps. Unlit materials help a little where many surfaces overlap on screen. These are settings for your scene; the components don't change them.

## Tips

- Use a mixin for commonly repeated materials (e.g. a floor texture shared across rooms).
- To connect a room to the outside world, wrap your rooms in an `a-room outside="true"` and put one opening on one of its walls.
- Have a look at the [example source](https://github.com/oparamo/aframe-room-component/blob/main/example/index.html) for a walkthrough of the available features.

## Contributing

[CONTRIBUTING.md](CONTRIBUTING.md) covers setup, tests, the demo and performance pages, and how releases work. [ARCHITECTURE.md](ARCHITECTURE.md) explains how the code is put together.
