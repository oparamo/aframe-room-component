import type { BufferGeometry, Material, Mesh, Object3D } from 'three';
import type { Entity } from '../../types/aframe';
import type { BuildingEl } from '../../types/elements';

interface MeshOptions { el: BuildingEl; geom: BufferGeometry; fallbackMaterial?: Material }

// A surface's geometry and the numbers it's built from.
interface InputsMeshOptions { el: BuildingEl; inputs: readonly number[]; makeGeometry: () => BufferGeometry }

// A-Frame's own key for an entity's mesh, where its material component looks for it.
const MESH = 'mesh';

const getMaterial = (el: Entity | null | undefined) => el?.components.material?.material;

const isMesh = (object: Object3D | undefined): object is Mesh => object instanceof THREE.Mesh;

// The numbers each geometry applyMeshFrom built was made from.
const inputsOf = new WeakMap<BufferGeometry, readonly number[]>();

// Reuses the element's mesh across rebuilds. Replaced geometry is freed, since three.js only
// releases GPU buffers on dispose(). The material comes from the element, then its parent, then the
// fallback; with none found, the mesh keeps the one it has, which on a first build without one is the
// default new THREE.Mesh() applies.
const applyMesh = ({ el, geom, fallbackMaterial }: MeshOptions) => {
  const material = getMaterial(el) ?? getMaterial(el.parentEl) ?? fallbackMaterial;
  const mesh = el.getObject3D(MESH);
  if (isMesh(mesh)) {
    if (mesh.geometry !== geom) mesh.geometry.dispose();
    mesh.geometry = geom;
    if (material) mesh.material = material;
  } else {
    el.setObject3D(MESH, new THREE.Mesh(geom, material));
  }
};

const sameInputs = (built: readonly number[] | undefined, inputs: readonly number[]) =>
  built?.length === inputs.length && built.every((value, i) => value === inputs[i]);

// The element's current geometry when it was built from the same inputs, otherwise new geometry.
const geometryFrom = ({ el, inputs, makeGeometry }: InputsMeshOptions) => {
  const mesh = el.getObject3D(MESH);
  if (isMesh(mesh) && sameInputs(inputsOf.get(mesh.geometry), inputs)) return mesh.geometry;
  const geom = makeGeometry();
  inputsOf.set(geom, inputs);
  return geom;
};

// Applies the mesh as applyMesh does, keeping the element's geometry when it was built from the same
// inputs, so an unchanged surface isn't triangulated again on every rebuild.
const applyMeshFrom = (options: InputsMeshOptions) => {
  applyMesh({ el: options.el, geom: geometryFrom(options) });
};

// Takes the element's mesh off it and frees the geometry. The material is left alone, since it
// belongs to the element's material component, or to whoever assigned it.
const removeMesh = (el: Entity) => {
  const mesh = el.getObject3D(MESH);
  if (!isMesh(mesh)) return;
  el.removeObject3D(MESH);
  mesh.geometry.dispose();
};

export { applyMesh, applyMeshFrom, getMaterial, isMesh, MESH, removeMesh };
