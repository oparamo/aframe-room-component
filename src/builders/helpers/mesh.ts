import type { BufferGeometry, Material, Mesh, Object3D } from 'three';
import type { Entity } from '../../types/aframe';
import type { BuildingEl } from '../../types/elements';

interface MeshOptions { el: BuildingEl; geom: BufferGeometry; fallbackMaterial?: Material }

// A surface and the options its geometry is generated from.
interface GeneratedMeshOptions<T extends object> { el: BuildingEl; options: T; makeGeometry: (options: T) => BufferGeometry }

// A-Frame's own key for an entity's mesh, where its material component looks for it.
const MESH = 'mesh';

const getMaterial = (el: Entity | null | undefined) => el?.components.material?.material;

const isMesh = (object: Object3D | undefined): object is Mesh => object instanceof THREE.Mesh;

// Whether the mesh still has the material its last build gave it.
const hasBuiltMaterial = (mesh: Mesh) =>
  !Array.isArray(mesh.material) && mesh.material.uuid === mesh.userData.builtMaterial;

// Gives the mesh the material. With none, the one its last build gave it makes way for a plain one like
// new THREE.Mesh() applies, since A-Frame disposes a removed material. Any other stays: the material
// component or a consumer put it there.
const applyMaterial = (mesh: Mesh, material: Material | undefined) => {
  if (material) mesh.material = material;
  else if (hasBuiltMaterial(mesh)) mesh.material = new THREE.MeshBasicMaterial();
  mesh.userData.builtMaterial = material?.uuid;
};

// Reuses the element's mesh across rebuilds. Replaced geometry is freed, since three.js only
// releases GPU buffers on dispose(). The material comes from the element, then its parent, then the
// fallback.
const applyMesh = ({ el, geom, fallbackMaterial }: MeshOptions) => {
  const built = el.getObject3D(MESH);
  const mesh = isMesh(built) ? built : new THREE.Mesh(geom);
  if (mesh.geometry !== geom) mesh.geometry.dispose();
  mesh.geometry = geom;
  applyMaterial(mesh, getMaterial(el) ?? getMaterial(el.parentEl) ?? fallbackMaterial);
  if (mesh !== built) el.setObject3D(MESH, mesh);
};

// Every number and boolean in the options, at any depth and in order, with booleans as 0 and 1.
const inputsIn = (options: object): number[] =>
  Object.values(options).flatMap((value: object | number | boolean) =>
    typeof value === 'object' ? inputsIn(value) : [Number(value)]);

const sameInputs = (built: readonly number[] | undefined, inputs: readonly number[]) =>
  built?.length === inputs.length && built.every((value, i) => value === inputs[i]);

// The element's current geometry when it was generated from equal options, otherwise new geometry.
// Each geometry keeps its inputs in userData.
const geometryFrom = <T extends object>({ el, options, makeGeometry }: GeneratedMeshOptions<T>) => {
  const inputs = inputsIn(options);
  const mesh = el.getObject3D(MESH);
  if (isMesh(mesh) && sameInputs(mesh.geometry.userData.inputs as number[] | undefined, inputs)) return mesh.geometry;
  const geom = makeGeometry(options);
  geom.userData.inputs = inputs;
  return geom;
};

// Applies the mesh as applyMesh does, keeping the element's geometry when it was generated from equal
// options, so an unchanged surface isn't triangulated again on every rebuild.
const applyMeshFrom = <T extends object>(mesh: GeneratedMeshOptions<T>) => {
  applyMesh({ el: mesh.el, geom: geometryFrom(mesh) });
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
