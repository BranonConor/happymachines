import * as THREE from "three";

/** Project unrotated box faces at a fixed world-unit repeat without changing the map. */
export function boxGeometry(width: number, height: number, depth: number, tileSize: number, origin = new THREE.Vector3()) {
  if (![width, height, depth, tileSize].every(n => Number.isFinite(n) && n > 0)) throw new Error("Invalid box dimensions or tile size");
  const geometry = new THREE.BoxGeometry(width, height, depth);
  const positions = geometry.getAttribute("position");
  const normals = geometry.getAttribute("normal");
  const uv = geometry.getAttribute("uv");
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i) + origin.x;
    const y = positions.getY(i) + origin.y;
    const z = positions.getZ(i) + origin.z;
    if (Math.abs(normals.getX(i)) > .5) uv.setXY(i, z / tileSize, y / tileSize);
    else if (Math.abs(normals.getY(i)) > .5) uv.setXY(i, x / tileSize, z / tileSize);
    else uv.setXY(i, x / tileSize, y / tileSize);
  }
  uv.needsUpdate = true;
  return geometry;
}

export function configureMap(texture: THREE.Texture) {
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.needsUpdate = true;
  return texture;
}
