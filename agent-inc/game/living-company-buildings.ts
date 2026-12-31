import * as THREE from "three";

export type LivingCompanyBuildingMaterials = {
  moss: THREE.Material;
  stone: THREE.Material;
  edge: THREE.Material;
  wood: THREE.Material;
  dark: THREE.Material;
  wall: THREE.Material;
  roof: THREE.Material;
  glass: THREE.Material;
  rug: THREE.Material;
  screen: THREE.Material;
  monitor: THREE.Material;
};

export type LivingCompanyWindow = {
  x: number; z: number; bottom: number; top: number; width: number;
  roomWidth: number; front: number; projection: number;
  pool: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  pane: THREE.MeshBasicMaterial;
};

/** The original three pavilions and garden, without renderer or actors. */
export function createLivingCompanyBuildings(materials: LivingCompanyBuildingMaterials): {
  group: THREE.Group;
  windows: LivingCompanyWindow[];
} {
  const group = new THREE.Group();
  const box = (x: number, y: number, z: number, width: number, height: number, depth: number, material: THREE.Material) => {
    const geometry = new THREE.BoxGeometry(width, height, depth);
    const positions = geometry.getAttribute("position");
    const normals = geometry.getAttribute("normal");
    const uv = geometry.getAttribute("uv");
    for (let index = 0; index < positions.count; index++) {
      const px = positions.getX(index), py = positions.getY(index), pz = positions.getZ(index);
      if (Math.abs(normals.getY(index)) > .5) uv.setXY(index, px, pz);
      else if (Math.abs(normals.getX(index)) > .5) uv.setXY(index, pz, py);
      else uv.setXY(index, px, py);
    }
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };
  const island = (x: number, z: number, rx: number, rz: number, height: number, material: THREE.Material) => {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, height, 12), material);
    mesh.scale.set(rx, 1, rz);
    mesh.position.set(x, height / 2, z);
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    group.add(mesh);
  };
  const windows: LivingCompanyWindow[] = [];
  const backWindow = (cx: number, z: number, wallWidth: number, wallHeight: number, bottom: number,
    top: number, width: number, front: number, projection: number) => {
    const floor = .55;
    const wallTop = floor + wallHeight;
    const side = (wallWidth - width) / 2;
    for (const sign of [-1, 1]) box(cx + sign * (width + side) / 2, floor + wallHeight / 2, z, side, wallHeight, .2, materials.wall);
    box(cx, (floor + bottom) / 2, z, width, bottom - floor, .2, materials.wall);
    box(cx, (top + wallTop) / 2, z, width, wallTop - top, .2, materials.wall);
    for (const x of [cx - width / 2, cx, cx + width / 2]) box(x, (bottom + top) / 2, z + .12, .09, top - bottom + .14, .14, materials.wood);
    for (const y of [bottom, top]) box(cx, y, z + .12, width + .18, .1, .14, materials.wood);
    const pane = new THREE.MeshBasicMaterial({ color: 0xb7d2ba, transparent: true, opacity: .25,
      side: THREE.DoubleSide, depthWrite: false });
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(width, top - bottom), pane);
    glass.position.set(cx, (bottom + top) / 2, z);
    group.add(glass);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(new Float32Array(12), 3));
    geometry.setIndex([0, 1, 2, 1, 3, 2]);
    const pool = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({
      color: 0xffd89e, transparent: true, opacity: 0, depthWrite: false,
      side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    }));
    group.add(pool);
    windows.push({ x: cx, z, bottom, top, width, roomWidth: wallWidth, front, projection, pool, pane });
  };
  island(-5, 3.8, 4, 2.4, .22, materials.moss);
  island(5, 4.1, 3.8, 2.3, .22, materials.moss);
  island(-9, -.3, 1.3, 3, .18, materials.moss);
  island(9, -1, 1.1, 3, .18, materials.moss);
  for (const [x, z, radius] of [
    [-2.8, 5.9, 1.25], [-1.4, 4.7, 1.35], [.1, 3.4, 1.4], [1.3, 2, 1.45], [2.5, .75, 1.35],
    [4, -.2, 1.2], [-1, -1.2, 1.3], [-2.8, -1.5, 1.3], [-4.5, -1.2, 1.25],
  ] as const) island(x, z, radius, radius * .8, .13, materials.stone);

  const pavilion = (cx: number, cz: number, width: number, depth: number, height: number, floor: THREE.Material) => {
    box(cx, .25, cz, width, .5, depth, materials.edge);
    box(cx, .52, cz, width - .12, .08, depth - .12, floor);
    const library = height > 3;
    backWindow(cx, cz - depth / 2 + .1, width, height, library ? 2.45 : 1.45, library ? 3.45 : 2.35,
      library ? 2.15 : 2.5, cz + depth / 2 - .08, library ? .65 : 1);
    box(cx - width / 2 + .1, .55 + height / 2, cz - depth / 2 + .85, .2, height, 1.7, materials.wall);
    for (const x of [cx - width / 2 + .12, cx + width / 2 - .12]) {
      for (const z of [cz - depth / 2 + .12, cz + depth / 2 - .12]) box(x, .55 + height / 2, z, .16, height, .16, materials.dark);
    }
    box(cx, .55 + height, cz - depth / 2 + .15, width + .35, .2, .4, materials.dark);
    for (const x of [cx - width / 2 + .1, cx + width / 2 - .1]) box(x, .55 + height, cz, .2, .18, depth + .25, materials.dark);
    box(cx + width / 2 - .12, 1.65, cz - .6, .04, 1.9, depth - 1.6, materials.glass);
  };
  pavilion(-6.1, -3.1, 6.2, 5.3, 2.7, materials.wood);
  pavilion(6.1, -1.7, 5.4, 4.4, 2.2, materials.wood);
  pavilion(0, -6.05, 5.4, 3.4, 3.5, materials.stone);
  box(-6.1, 3.4, -5.18, 7, .16, 1.85, materials.roof).rotation.x = -.22;
  for (let x = -8.7; x < -3.4; x += .95) box(x, 3.22, -3.3, .1, .12, 4.4, materials.wood);
  box(6.1, 3, -3.3, 5.9, .16, 1.3, materials.roof).rotation.x = .28;
  for (let x = 3.8; x < 8.7; x += 1.05) box(x, 2.8, -1.7, .1, .12, 3.9, materials.wood);
  box(0, 4.28, -7.2, 5.9, .18, 1.3, materials.roof).rotation.x = -.3;
  box(-2.2, 3.65, -7.05, .55, 1.4, .55, materials.edge);
  for (let index = 0; index < 3; index++) box(-6.1, .12 + index * .1, -.28 - index * .25, 2.8, .2, .5, materials.edge);
  for (let index = 0; index < 3; index++) box(6.1, .12 + index * .1, .82 - index * .25, 2.4, .2, .5, materials.edge);
  const table = (x: number, z: number, width = 1.45, depth = .76) => {
    box(x, .98, z, width, .13, depth, materials.wood);
    for (const dx of [-width / 2 + .13, width / 2 - .13]) {
      for (const dz of [-depth / 2 + .13, depth / 2 - .13]) box(x + dx, .68, z + dz, .1, .55, .1, materials.dark);
    }
  };
  const desk = (x: number, z: number) => {
    table(x, z);
    computer(x, z);
    box(x, .64, z + .68, .55, .16, .55, materials.dark);
    box(x, .93, z + .91, .55, .6, .1, materials.dark);
  };
  const computer = (x: number, z: number) => {
    box(x, 1.34, z - .23, .62, .43, .08, materials.dark);
    box(x, 1.34, z - .18, .53, .34, .025, materials.monitor);
    box(x, 1.07, z + .15, .55, .04, .2, materials.wall);
  };
  desk(-7.3, -4); desk(-5.3, -4); desk(-7.3, -2.05); desk(-5.3, -2.05);
  box(6.2, .58, -1.7, 3.8, .06, 2.4, materials.rug);
  table(6.2, -1.7, 2.5, 1.05);
  computer(6.2, -1.7);
  for (const x of [5.05, 7.35]) for (const z of [-2.5, -.9]) box(x, .67, z, .52, .45, .52, materials.wood);
  for (let x = -2; x <= 2; x += .7) {
    box(x, 1.4, -7.55, .64, 1.9, .26, materials.wood);
    for (let y = .8; y < 2.2; y += .45) box(x, y, -7.36, .55, .06, .22, materials.wall);
  }
  table(0, -5.7, 2.3, .8);
  computer(0, -5.7);
  for (let x = -8.5; x < -3.5; x += .65) {
    if (x > -7.5 && x < -4.7) continue;
    box(x, 2, -5.46, .06, 1.2, .18, materials.dark);
    box(x, 1.55, -5.3, .48, .08, .28, materials.wood);
    box(x, 2.15, -5.3, .48, .08, .28, materials.wood);
  }
  for (let x = -1.85; x < 2; x += .28) {
    box(x, 1.08, -7.28, .19, .4, .18, Math.round((x + 2) * 10) % 3 ? materials.rug : materials.dark);
    box(x, 1.54, -7.28, .19, .36, .18, Math.round((x + 2) * 10) % 2 ? materials.wood : materials.screen);
  }
  for (const x of [4.6, 8.2]) for (const z of [3.4, 5.4]) box(x, 1.3, z, .14, 2.5, .14, materials.wood);
  for (const z of [3.4, 5.4]) box(6.4, 2.58, z, 3.8, .16, .17, materials.wood);
  for (let x = 4.7; x <= 8.1; x += .55) box(x, 2.67, 4.4, .12, .12, 2.2, materials.wood);
  box(6.4, 1.25, 3.42, 3.55, 2.2, .14, materials.wall);
  box(8.17, 1.3, 4.4, .08, 2, 1.8, materials.glass);
  table(6.4, 4.4, 2.2, .9);
  computer(6.4, 4.4);
  return { group, windows };
}
