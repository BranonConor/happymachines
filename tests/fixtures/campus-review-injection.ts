import * as THREE from "three";
import { createNormalizedSpriteDepthMaterial, createNormalizedSpriteMaterial, createSpriteNormalMap } from "../../agent-inc/game/sprite-normalization";

// Imported only by the isolated renderer test's Vite transform, never by app code.
export function attachReviewCandidates(scene: THREE.Scene): void {
  const query = new URLSearchParams(location.search);
  if (query.get("review-candidates") !== "1") return;
  const label = document.createElement("div");
  label.textContent = "TEST-ONLY REVIEW ASSETS · NOT A ROOM OR APPROVAL · NO CANDIDATE COLLISION";
  Object.assign(label.style, { position: "absolute", top: "8px", left: "8px", color: "white",
    background: "#17201d", padding: "6px", font: "12px sans-serif", zIndex: "2" });
  document.body.append(label);
  const assets = [
    { file: "campus-pixellab-landmark-tree-review-01.png", folder: "plants", anchor: [64, 115], height: 2.8, x: 7.65, z: -9.55 },
    { file: "campus-courtyard-grass-pilot-01.png", folder: "plants", anchor: [64, 117], height: 1.25, x: 5.2, z: -9.55 },
    { file: "campus-architecture-screen-pilot-01.png", folder: "architecture", anchor: [64, 117], height: 1.65, x: 4.3, z: -8.6 },
  ];
  const loader = new THREE.TextureLoader();
  void Promise.all(assets.map(async asset => {
    const texture = await loader.loadAsync(`/assets/hd2d/happymachines-assets/candidates/${asset.folder}/${asset.file}`);
    const normal = createSpriteNormalMap(texture);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(asset.height, asset.height),
      createNormalizedSpriteMaterial(texture, { normalMap: normal }));
    mesh.position.set(asset.x + (.5 - asset.anchor[0]! / 128) * asset.height,
      (asset.anchor[1]! / 128 - .5) * asset.height, asset.z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.customDepthMaterial = createNormalizedSpriteDepthMaterial(texture);
    scene.add(mesh);
  })).then(() => { document.documentElement.dataset.reviewReady = "true"; }).catch(error => {
    document.documentElement.dataset.reviewError = error instanceof Error ? error.message : String(error);
  });
}
