import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { castFirst, collectTargets } from "./raycast";

function box(z: number, userData: Record<string, unknown> = {}, visible = true) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 0.2), new THREE.MeshBasicMaterial());
  m.position.z = z;
  m.userData = userData;
  m.visible = visible;
  return m;
}

describe("collectTargets", () => {
  it("keeps visible meshes and invisible interact volumes", () => {
    const root = new THREE.Group();
    root.add(box(0), box(-1, { interact: { station: "profile" } }, false), box(-2, {}, false));
    expect(collectTargets(root)).toHaveLength(2);
  });
});

describe("castFirst", () => {
  it("skips pass-through volumes when asked", () => {
    const root = new THREE.Group();
    const ghost = box(-2, { passThrough: true });
    const wall = box(-4);
    root.add(ghost, wall);
    root.updateMatrixWorld(true);
    const targets = collectTargets(root);
    const ray = new THREE.Raycaster(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, -1));

    expect(castFirst(ray, targets, true)?.object).toBe(wall);
    expect(castFirst(ray, targets, false)?.object).toBe(ghost);
  });
});

describe("castFirst visibility", () => {
  it("lets bullets pass a mesh hidden after targets were collected", () => {
    const root = new THREE.Group();
    const bot = box(-2);
    const wall = box(-4);
    root.add(bot, wall);
    root.updateMatrixWorld(true);
    const targets = collectTargets(root);
    bot.visible = false;
    const ray = new THREE.Raycaster(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, -1));
    expect(castFirst(ray, targets, true)?.object).toBe(wall);
  });
});
