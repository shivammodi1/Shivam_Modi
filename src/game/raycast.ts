import * as THREE from "three";

/**
 * Every mesh a ray can hit: visible meshes plus invisible interaction volumes.
 * Built once after the world mounts, so per-frame raycasts skip the tree walk.
 */
export function collectTargets(root: THREE.Object3D): THREE.Mesh[] {
  const out: THREE.Mesh[] = [];
  root.traverse((o) => {
    if (!(o as THREE.Mesh).isMesh) return;
    if (!isShown(o) && o.userData.interact === undefined) return;
    out.push(o as THREE.Mesh);
  });
  return out;
}

function isShown(o: THREE.Object3D) {
  for (let p: THREE.Object3D | null = o; p; p = p.parent) if (!p.visible) return false;
  return true;
}

function hasPassThrough(o: THREE.Object3D | null) {
  for (let p = o; p; p = p.parent) if (p.userData.passThrough) return true;
  return false;
}

const hits: THREE.Intersection[] = [];

/**
 * Nearest hit among `targets`. Meshes hidden since collection (a dissolved bot) are skipped unless they are
 * interaction volumes; `skipPassThrough` also ignores pass-through volumes (bullets fly through the hologram).
 */
export function castFirst(raycaster: THREE.Raycaster, targets: THREE.Object3D[], skipPassThrough: boolean) {
  hits.length = 0;
  raycaster.intersectObjects(targets, false, hits);
  for (let i = 0; i < hits.length; i++) {
    const o = hits[i].object;
    if (o.userData.interact === undefined && !isShown(o)) continue;
    if (skipPassThrough && hasPassThrough(o)) continue;
    return hits[i];
  }
  return undefined;
}
