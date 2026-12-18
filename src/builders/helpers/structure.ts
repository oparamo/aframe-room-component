import type { Entity } from '../../types/aframe';
import type { BuildingEl, ComponentDataMap, OpeningEl, PortalData, RoomEl, WallEl } from '../../types/elements';
import { assertDefined } from '../../utils/assert';

// The structure is read from the DOM on every build, so it is never out of date.

// How log messages name an element: by id when it has one, otherwise by tag.
const nameOf = (el: Entity) => el.id ? `#${el.id}` : `<${el.localName}>`;

// The data of a component the element must have.
const dataOf = <K extends keyof ComponentDataMap>(el: BuildingEl, name: K): ComponentDataMap[K] =>
  assertDefined(el.getAttribute(name), `<${el.localName}> ${name} data`);

// The element's own children with the tag, leaving out those of nested rooms and portals.
const childrenNamed = <T extends BuildingEl>(el: BuildingEl, localName: string) =>
  [...el.children].filter((child): child is T => child.localName === localName);

const wallsOf = (roomEl: RoomEl) => childrenNamed<WallEl>(roomEl, 'a-wall');

const openingsOf = (wallEl: WallEl) => childrenNamed<OpeningEl>(wallEl, 'a-opening');

const capOf = (roomEl: RoomEl, kind: 'floor' | 'ceiling') => childrenNamed(roomEl, `a-${kind}`)[0] ?? null;

// A wall's own height, or its room's when it has none.
const wallHeight = (wallEl: WallEl) => dataOf(wallEl, 'room-wall').height || dataOf(wallEl.parentEl, 'room').height;

const isOpening = (el: Entity | null | undefined): el is OpeningEl => el?.localName === 'a-opening';

// The openings a portal joins. An end whose selector matched nothing, or something other than an
// a-opening, is null.
const portalEnds = ({ from, to }: Partial<PortalData>) => ({
  from: isOpening(from) ? from : null,
  to: isOpening(to) ? to : null
});

export { capOf, childrenNamed, dataOf, isOpening, nameOf, openingsOf, portalEnds, wallHeight, wallsOf };
