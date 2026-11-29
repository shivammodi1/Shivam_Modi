import * as THREE from "three";

/** Shared by the viewmodel and every rifle on the arsenal table. */
export const metal = new THREE.MeshStandardMaterial({ color: "#232a32", metalness: 0.7, roughness: 0.38 });
export const polymer = new THREE.MeshStandardMaterial({ color: "#3d444c", metalness: 0.25, roughness: 0.55 });
export const dark = new THREE.MeshStandardMaterial({ color: "#11161c", metalness: 0.4, roughness: 0.55 });

/** Frees the shared rifle materials' GPU programs when the lobby closes; they rebuild on next use. */
export function disposeGunMaterials() {
  metal.dispose();
  polymer.dispose();
  dark.dispose();
}
