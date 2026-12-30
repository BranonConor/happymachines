import * as THREE from "three";

export type SyntheticPose = { x: number; y: number; z: number };

// A local visual seam only: callers own identity, movement and the shared texture.
export class SyntheticActorAdapter {
  private readonly actors = new Map<string, THREE.Sprite>();
  private selected: string | null = null;
  private disposed = false;

  constructor(private readonly scene: THREE.Scene, private readonly texture: THREE.Texture) {}

  upsert(id: string, pose: SyntheticPose) {
    if (this.disposed) throw new Error("Actor adapter is disposed");
    if (!id || ![pose.x, pose.y, pose.z].every(Number.isFinite)) throw new Error("Invalid synthetic actor");
    let actor = this.actors.get(id);
    if (!actor) {
      actor = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.texture, transparent: true, alphaTest: .5 }));
      actor.scale.set(.9, 1.15, 1);
      this.actors.set(id, actor);
      this.scene.add(actor);
    }
    actor.position.set(pose.x, pose.y + .575, pose.z);
    return actor;
  }

  select(id: string | null) {
    if (this.disposed) throw new Error("Actor adapter is disposed");
    if (id !== null && !this.actors.has(id)) throw new Error(`Unknown synthetic actor: ${id}`);
    this.selected = id;
    return this.selected;
  }

  pick(raycaster: THREE.Raycaster) {
    if (this.disposed) throw new Error("Actor adapter is disposed");
    const hits = raycaster.intersectObjects(this.scene.children, true);
    const first = hits.find(hit => {
      const material = (hit.object as THREE.Mesh).material;
      return !(material instanceof THREE.Material && material.transparent && material.opacity < .5);
    });
    const id = first ? [...this.actors].find(([, actor]) => actor === first.object)?.[0] ?? null : null;
    return this.select(id);
  }

  getSelected() { return this.selected; }
  get(id: string) { return this.actors.get(id); }

  dispose() {
    if (this.disposed) return;
    for (const actor of this.actors.values()) {
      this.scene.remove(actor);
      actor.material.dispose();
    }
    this.actors.clear();
    this.selected = null;
    this.disposed = true;
  }
}
