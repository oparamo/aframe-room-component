AFRAME.registerPrimitive('a-portal', {
  defaultComponents: { 'room-portal': {} },
  mappings: {
    from: 'room-portal.from',
    to: 'room-portal.to',
    height: 'room-portal.height',
    width: 'room-portal.width',
    'floor-height': 'room-portal.floorHeight'
  }
});
