import type { BuildState, OpeningEl, PortalEl } from '../../types/elements';

// Every portal whose from or to names an opening claims it, and the first to claim it uses it. The
// others wait, so the next one takes over when the first is removed or pointed elsewhere.

type Claims = Pick<BuildState, 'portalsOf'>;

const portalsClaiming = (openingEl: OpeningEl, { portalsOf }: Claims) => portalsOf.get(openingEl) ?? [];

// The portal that uses the opening, or null when none names it.
const portalUsing = (openingEl: OpeningEl, claims: Claims) => portalsClaiming(openingEl, claims)[0] ?? null;

const claimOpening = (openingEl: OpeningEl, portalEl: PortalEl, claims: Claims) => {
  const claiming = portalsClaiming(openingEl, claims);
  if (!claiming.includes(portalEl)) claims.portalsOf.set(openingEl, [...claiming, portalEl]);
};

const releaseOpening = (openingEl: OpeningEl, portalEl: PortalEl, claims: Claims) => {
  claims.portalsOf.set(openingEl, portalsClaiming(openingEl, claims).filter(claimingEl => claimingEl !== portalEl));
};

export { claimOpening, portalUsing, releaseOpening };
