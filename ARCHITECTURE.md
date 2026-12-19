# Architecture

aframe-room-component is a browser library built with Vite in library mode. It registers A-Frame components and primitives that describe rooms, walls and the doorways between them in HTML, then generates the meshes.

## Layers

The code under `src/` is split into layers. Each one imports only from the layers below it, and `import-x/no-restricted-paths` in `eslint.config.js` fails lint on an import that goes the wrong way.

| Layer | Path | Holds |
| - | - | - |
| Markup | `primitives/` | `a-room`, `a-wall`, `a-opening`, `a-portal`, `a-floor`, `a-ceiling`, `a-sides`, mapping HTML attributes to component properties |
| Controllers | `components/` | the A-Frame components: `room`, one `room-*` component behind each other primitive (`room-wall` for `a-wall`), `room-collidable` and `room-collision`. They handle lifecycle, parent checks and change detection |
| Orchestration | `systems/` | `building.ts`, the `room-building` system: dirty sets, build order, one pass per frame, the build state and the snapshots ticks compare against; `collision.ts`, the `room-collision` system: the collidable surfaces and the rays cast against them |
| Shell | `builders/` | `room.ts` and `portal.ts`: read the structure, element data and transforms, then write meshes, positions and opening corners |
| Core | `geometry/` | `walls.ts`, `caps.ts`, `surfaces.ts`: pure functions from numbers and three.js values to geometry |
| Utils | `utils/` | `assertDefined`; imports nothing else from `src` |
| Data | `types/` | `aframe.ts`, `elements.ts` and `collision.ts` (A-Frame, element and collision shapes), `geometry.ts` (the core's shapes) |

Two more rules keep the bottom layers honest. `geometry/` can't import `types/aframe.ts` or `types/elements.ts`, so it never sees an element. `AFRAME` is a restricted global in `builders/`, `geometry/` and `utils/`, since only components, primitives and systems register with A-Frame.

In each layer, the layer's own units sit at the top level, and the helpers they share live in a `helpers/` subdirectory: `components/helpers/` (`hierarchy.ts`, `surface.ts` for the floor, ceiling and sides components, `transforms.ts`), `builders/helpers/` (`claims.ts`, `mesh.ts`, `structure.ts`), and `geometry/helpers/` (`uvs.ts`, `quads.ts`).

## Building

The components keep no build state on the elements. The structure is read from the DOM on every build, and what has to last between builds lives in the system.

- **Structure.** `builders/helpers/structure.ts` finds a room's walls, floor and ceiling, a wall's openings, and a portal's floor, ceiling and sides by tag among the element's own children, so a nested room's walls or a floor inside a portal on a wall never count. `wallHeight` falls back to the room's height.
- **Build state.** The system holds a `BuildState` that it passes to the builders. `portalsOf` maps each opening to the portals whose `from` or `to` names it, in the order they claimed it. The first one uses the opening and the others wait for it, which `builders/helpers/claims.ts` handles. The portal component's `update` keeps the claims current through the system's `updatePortal`, which gets A-Frame's `oldData`, so a retargeted portal releases its old openings. `cornersOf` holds the four world-space corners of each opening that fits its wall, as of its room's last build, and `problemOf` why an opening couldn't be cut then. All three are `WeakMap`s, so removed elements don't linger.
- **Meshes** live in A-Frame's `object3DMap`, set with `setObject3D` and read back with `getObject3D`. Every built surface uses A-Frame's own `mesh` key, so the `material` component swaps a new material onto it.

1. On `init`, a visible `room` asks the system to hide it until the first pass that takes it, so it doesn't show before its walls. A room whose markup hides it is left alone, because A-Frame applies `visible` before other components initialize.
2. On `update`, `room` calls the system's `queueRoom`, and `room-portal` its `updatePortal`, which claims the portal's openings and then queues it. Walls, floors, ceilings and sides call their parent's `rebuild()` instead.
3. The system adds the element to a dirty set, and `requestBuild` marks a pass pending.
4. The system's `tick` runs a pending pass inside the scene's render loop, which in WebXR is the session's frame loop. `requestBuild` also schedules a `requestAnimationFrame` callback for when the scene is paused, as in the inspector, and whichever comes first takes the pass. Both run after A-Frame's synchronous initialization, so every component's data is ready, and the first build and every later rebuild take the same path.
5. `_takeQueued` empties the dirty sets and works out everything the pass must build, leaving out elements that have left the document or lost their component. A queued portal brings in its rooms, because its size and position shape their walls. Those rooms and the queued ones bring in every portal in their openings, because a room's build moves its openings and can change which of them fit. Those portals bring in the rooms at their other ends, because a wall is cut only where both ends fit.
6. The pass runs in three steps, each element inside its own `try` so a failure logs and the rest still build:
   - `roomShapeProblem` checks every room's dimensions and wall count. `takeDownRoom` removes the meshes of a room that fails and forgets its openings' corners. `placeRoom` positions the other rooms' walls and openings, and records each opening's corners in `cornersOf`, or why it can't be cut in `problemOf`.
   - `buildRoom` builds every placed room's walls, floor and ceiling. It cuts a hole only where the portal uses both of its openings and both have corners, which is why every room is placed before any is built.
   - `buildPortal` joins the two openings' corners, and returns why when it can't.
7. The pass shows the rooms that were hidden for it, built or not, records where things stand for the movement checks, and emits `room-building-complete` on the scene, with the rooms and portals that built in its `detail`. The recording comes after the whole pass, so a portal on a wall is measured after its room turned the wall. It covers rooms that failed too, so one that failed after its walls moved isn't tried again on every frame.

### Markup errors and removal

Components never throw. An element under the wrong parent, a room with the wrong number of walls, and a portal whose ends aren't openings with built rooms each log a `console.error` naming the element, and are skipped. A portal that can't join its openings also takes down the surfaces of its last build. An opening that doesn't fit its wall is left solid by its room, which records why in `problemOf`, and the portal logs the reason. The opening at the portal's other end is left solid too, as it is when a portal's end matches nothing, has been removed or is used by another portal.

The system logs what the builders report. `loggedOf` keeps the last messages logged for each room and portal, and the same ones aren't logged again until the element has built or been removed, so a broken portal that moves logs once.

A-Frame calls a component's `remove` when its element leaves the document. Walls, floors, ceilings and sides free their mesh's geometry (materials belong to the material component) and rebuild their parent. An opening tells the system to forget its corners and queue its portal and room. A-Frame removes a tree from the top down, clearing each element's `parentEl` as it goes, so an opening that leaves with its wall or room has no room to queue; its portal still brings in the room at the other end. A removed room asks for a pass; its surfaces' `room-collidable` components leave the `room-collision` system as they go. A portal's update releases the openings it no longer names and rebuilds their rooms, so each old hole fills in or goes to the next portal waiting for it.

The `material` component keeps its own element's `mesh` up to date, but surfaces that inherit the material point at the same object. A color change reaches them because the object stays the same. Adding a `material` or changing its `shader` makes a new object, and changing the `shader` or removing the component disposes the old one. So rooms, walls, portals and surfaces use `onMaterialSwap` (`components/helpers/material.ts`), which compares the material object whenever A-Frame reports a component added, changed or removed, and queues a rebuild when it differs. The build hands each mesh the material it inherits.

### What triggers a rebuild

- `update`, whenever a component's attributes change.
- `onMaterialSwap` on rooms, portals, walls and surfaces, described above.
- `onTransformChange` (`components/helpers/transforms.ts`) on rooms, portals and walls, which listens to `componentchanged` for `position`, `rotation` and `scale`. The inspector changes those through `setAttribute` and pauses the scene, which stops `tick`, so the listener is what catches its edits.
- `tick` on rooms and portals asks the system's `noticeMove`, which compares `object3D.matrixWorld` with the one it saw a frame earlier. The renderer updates that matrix after `tick`, so the check is one frame behind and costs no matrix work of its own, while the build that follows uses the current transform. Something that keeps moving is rebuilt in place every frame after its first, and the end of a move costs one extra build. That catches movement that bypasses `setAttribute`, such as the `animation` component (which sets `object3D` directly since A-Frame 1.7) or a parent entity moving. Before the first build nothing has moved.
- `tick` on walls asks `hasWallMoved`, which compares `object3D.position` with the position recorded after the last pass that took the room. Only position counts, because the build sets each wall's rotation itself.
- `rebuild()`, which consumers can call. Removing a portal rebuilds its rooms, so the openings fill back in.

## Geometry

- **Wall order.** Walls are built in a loop, each running from its own corner to the next wall's corner. `wallsInBuildOrder` checks the winding of the authored corners with the shoelace formula and reverses a copy of the list when needed, so inside rooms' walls face in and outside rooms' walls face out. A `width`/`length` room places its corners in document order, so the reversal never feeds back into the next build.
- **Walls.** Each wall is a `THREE.ShapeGeometry` in its local XY plane, rotated about y to run along its span. Openings are cut as holes in the shape, which handles doors (`floorHeight` 0) and windows (`floorHeight` above 0) alike and leaves the wall solid below a sill. An opening's top is clamped to the wall's height, and the opening is clamped to stay on its wall.
- **Opening checks.** Before placing an opening, `openingMisfit` rejects a wall shorter than `HAIR` (placing would divide by its length) and an opening too wide to fit with a `HAIR` at each end. After placing, `openingHasHeight` rejects an opening whose top, clamped to the wall's, is less than `HAIR` above its bottom at either edge, such as a sill above the wall, and `openingsOverlap` rejects an opening whose rectangle comes within `HAIR` of an earlier one's along the wall and up it, so touching holes never reach the triangulator and a window can sit above a door. The room builder words the messages.
- **`HAIR`** (`0.0001`) keeps opening edges off the wall's own edges and ceiling, which prevents z-fighting. It is below float32 precision past about 1 km from the origin, where vertices are stored about 0.0001 apart or more.
- **Caps.** The floor and ceiling take one vertex per wall corner and are triangulated with earcut (`THREE.ShapeUtils.triangulateShape`) in the XZ plane, so concave rooms work. Each corner keeps its own wall's height, so a ceiling follows walls of different heights. `flipGeometry` sets the facing: into an inside room, out of an outside one.
- **Portal surfaces.** `a-floor`, `a-ceiling` and `a-sides` in a portal are quads between the two openings' recorded corners, built in the child element's local space. Their UVs are measured in the `from` room's local space: the floor and ceiling map its x and z with the same signs as its caps (`capUSign`), so the pattern runs on through the doorway, and the sides tile per meter of their edges.
- **UVs** are in meters, times `uv-scale`. Walls project their local x and y, caps project the room's x and z, and portal surfaces scale a unit quad by the lengths of its edges.
- **Materials.** A mesh takes the material of its own element, then of its parent, then a fallback. For portal surfaces the fallback is the `from` opening's wall, then that wall's room. The mesh records the `uuid` of the material a build gives it in `userData.builtMaterial`, so a build that finds no material replaces that one with a plain white one and leaves any other, such as one a consumer assigned to the mesh. Meshes are reused across rebuilds, and the replaced geometry is disposed.
- **Reused geometry.** `applyMeshFrom` records every number and boolean in the options a wall or cap was generated from in its `geometry.userData.inputs`, and keeps the geometry when a rebuild's options match, applying only the material. A moving room rebuilds every frame, but its walls and caps sit still in its own space, so only a wall whose opening slides to stay at a portal is triangulated again. Portal surfaces join world-space corners, so they are rebuilt every time.

## Collision

Collision works by raycasting and knows nothing about rooms. The builders know nothing about collision: they build meshes, and the primitives carry the `room-collidable` component (`src/components/collidable.ts`) on `a-wall`, `a-floor` and `a-sides`. `a-wall` and `a-room` map their `collidable` attribute onto it.

The `room-collision` system (`src/systems/collision.ts`) keeps every element with `room-collidable`. An element collides when neither it nor any element it sits inside has the component switched off, which is how a room's `collidable="false"` reaches its walls, windows, floor and portals. The component tells the system when it's added, changed or removed, and the system recomputes the colliding list on the next ray, so switching collision never rebuilds geometry. Each ray reads the surfaces' meshes as they are at that moment, so a rebuild that swaps a mesh's geometry needs no notice. The system tests each mesh through one probe mesh with a double-sided material (`Mesh.raycast` reads only the geometry, material and world matrix), so every surface blocks from both sides whatever its render material's side, and `visible` never matters.

The `room-collision` component (`src/components/collision.ts`) holds one player's movement and gets the system as `this.system`, since they share a name. It works in world space from the head, the camera's world position, which moves both when a control moves the entity and when a headset moves the camera inside a rig. Each tick it compares the head with where it was last tick:

1. **Sweep.** Level rays run along the move at two heights: the torso (0.6 m below the head) and just above `stepHeight` over the feet, so walls below the waist block too. Each raycaster's `far` is `radius` plus the move's length, so the probe culls everything farther and any hit blocks the move. A blocked move is tried again along the wall, projected onto the plane of the surface's horizontal normal.
2. **Push out.** Short rays (`far` is `radius`) in eight horizontal directions at both heights push the head straight away from any surface nearer than `radius`, measured perpendicular to it. Each ray starts where the pushes before it left the head, so a wall two rays meet is pushed out of once. This holds the radius in corners and on shallow approaches, where the sweep's distance along the move is longer than the distance to the wall.
3. **Floor.** A ray straight down from `stepHeight` above the feet finds the floor to stand on, so ledges higher than that are never climbed. With nothing below, the feet go back to the ground height, where they stood when the scene loaded or last landed, so a step up isn't carried out onto open ground.
4. **Apply.** The difference between the resolved head and the real one, plus the floor's change in height, is added to the entity's world position and converted back through its parent, so transformed parents work and a head that walks into a wall pushes its rig back.

A teleport skips the sweep and the push out. `teleport()` sets the entity's local position, and a `teleported` event on the scene (from `aframe-teleport-controls`, which has already moved the rig) needs nothing more; both then land the player. Landing makes the feet the ground, runs the floor ray from there and moves the ground to the floor it finds, then applies the lift. Applying sets the head's last position, so the next tick sees no move.

Windows need nothing of their own: the wall under a sill is solid, so the low ray stops the player at any sill higher than `stepHeight`, and a lower sill is a step onto the portal's floor. Floors and walls are one list: a level ray runs parallel to the floors, and a ray straight down runs parallel to the walls.

With `room-collision` on a rig whose child is the camera, the feet are at the rig's y. With it on the camera itself, the camera's y when the scene loads is kept as the eye height, and the feet are that far below the camera.

## Tests and the demo

[CONTRIBUTING.md](CONTRIBUTING.md) covers the test layout, the mocks, and the demo page that serves as the manual test bench.
