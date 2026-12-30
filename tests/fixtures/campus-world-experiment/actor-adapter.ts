import * as THREE from "three";

export type SyntheticPose = { x: number; y: number; z: number };

type AlphaPixels = { data: Uint8Array | Uint8ClampedArray; width: number; height: number };
const alphaCache = new WeakMap<THREE.Texture, AlphaPixels>();

function pixelsFor(texture: THREE.Texture): AlphaPixels | null {
  const cached = alphaCache.get(texture);
  if (cached) return cached;
  const image = texture.image as { data?: Uint8Array; width?: number; height?: number } | undefined;
  if (!image?.width || !image.height) return null;
  let data: Uint8Array | Uint8ClampedArray;
  if (image.data instanceof Uint8Array) {
    if (texture.format !== THREE.RGBAFormat) throw new Error("Unsupported alpha texture format");
    data = image.data;
  } else {
    const canvas = document.createElement("canvas");
    canvas.width = image.width; canvas.height = image.height;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) throw new Error("Cannot read texture alpha for picking");
    context.drawImage(texture.image as CanvasImageSource, 0, 0);
    data = context.getImageData(0, 0, image.width, image.height).data;
  }
  const pixels = { data, width: image.width, height: image.height };
  alphaCache.set(texture, pixels);
  return pixels;
}

function isVisibleHit(hit: THREE.Intersection): boolean {
  const material = (hit.object as THREE.Mesh).material;
  if (!(material instanceof THREE.Material)) return true;
  if (material.transparent && material.opacity < .5) return false;
  if (material.alphaTest <= 0 || !hit.uv || !("map" in material) || !(material.map instanceof THREE.Texture)) return true;
  const texture = material.map;
  const pixels = pixelsFor(texture);
  if (!pixels) return true;
  if (texture.matrixAutoUpdate) texture.updateMatrix();
  const uv = texture.transformUv(hit.uv.clone());
  const x = Math.min(pixels.width - 1, Math.max(0, Math.floor(uv.x * pixels.width)));
  const y = Math.min(pixels.height - 1, Math.max(0, Math.floor(uv.y * pixels.height)));
  return pixels.data[(y * pixels.width + x) * 4 + 3]! / 255 * material.opacity >= material.alphaTest;
}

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
    const first = hits.find(isVisibleHit);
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
