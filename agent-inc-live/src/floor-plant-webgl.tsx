import { useEffect, useRef } from "react";
import * as THREE from "three";

type Point = readonly [number, number];
type Polygon = readonly Point[];

const WIDTH = 96;
const HEIGHT = 128;

// PixelLab Workbench authored the matching layered pixel-grid reference:
// drawing 7c4b59df-eacd-4246-908b-f772f5cbc11c. Its PNG is for comparison;
// this preview stays native Three.js geometry.

function polygon(scene: THREE.Scene, points: Polygon, color: number, depth: number) {
  const shape = new THREE.Shape();
  points.forEach(([x, y], index) => {
    const point = new THREE.Vector2(x, HEIGHT - y);
    if (index === 0) shape.moveTo(point.x, point.y);
    else shape.lineTo(point.x, point.y);
  });
  shape.closePath();
  const mesh = new THREE.Mesh(
    new THREE.ShapeGeometry(shape),
    new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, toneMapped: false }),
  );
  mesh.position.z = depth;
  scene.add(mesh);
}

function buildFloorPlant(scene: THREE.Scene) {
  // Ordered, stepped contours are the authored sprite. Each polygon is a flat
  // WebGL layer; no texture, canvas painting, or generated pixels are involved.
  const ink = 0x26352e;
  const deepLeaf = 0x174b35;
  const leaf = 0x247448;
  const shade = 0x1d603d;
  const light = 0x4f9850;
  const sun = 0x8dbb52;
  const gold = 0xf0bd4d;

  // Grounding shadow and the branches sit behind the dense canopy.
  polygon(scene, [[23, 118], [29, 115], [39, 114], [56, 114], [68, 117], [73, 120], [64, 122], [34, 122]], 0x574936, 0);
  polygon(scene, [[45, 92], [51, 92], [52, 51], [49, 47], [46, 51]], ink, 1);
  polygon(scene, [[47, 91], [50, 91], [50, 51], [48, 50]], 0x946044, 2);
  polygon(scene, [[47, 74], [43, 70], [36, 64], [30, 58], [25, 54], [27, 51], [33, 56], [39, 62], [47, 67]], ink, 1);
  polygon(scene, [[48, 72], [53, 67], [59, 61], [66, 55], [71, 51], [73, 54], [68, 58], [62, 64], [54, 71]], ink, 1);
  polygon(scene, [[47, 61], [42, 56], [38, 49], [35, 43], [38, 41], [42, 48], [47, 54]], 0x80523b, 2);
  polygon(scene, [[49, 59], [53, 53], [57, 46], [61, 42], [64, 44], [60, 50], [54, 57]], 0x80523b, 2);

  const canopy: Polygon = [
    [44, 12], [51, 10], [57, 12], [60, 16], [66, 17], [69, 21], [70, 26], [75, 29],
    [78, 34], [76, 39], [80, 43], [80, 49], [77, 53], [79, 58], [77, 64], [72, 67],
    [70, 72], [65, 74], [61, 79], [55, 78], [51, 82], [44, 81], [39, 84], [33, 81],
    [27, 82], [22, 78], [17, 78], [15, 73], [11, 71], [12, 65], [9, 61], [11, 55],
    [14, 51], [11, 45], [14, 40], [18, 37], [19, 31], [24, 29], [27, 24], [33, 23],
    [36, 18], [41, 18],
  ];
  polygon(scene, canopy, ink, 3);
  polygon(scene, [
    [44, 15], [51, 13], [56, 15], [59, 19], [65, 20], [67, 24], [68, 28], [73, 31],
    [75, 35], [73, 40], [77, 44], [77, 48], [74, 53], [76, 58], [74, 62], [69, 65],
    [67, 70], [63, 71], [60, 76], [54, 75], [50, 79], [44, 78], [39, 81], [34, 78],
    [28, 79], [24, 75], [19, 75], [17, 71], [14, 69], [15, 64], [12, 60], [14, 56],
    [17, 51], [14, 46], [17, 42], [21, 39], [22, 33], [26, 31], [29, 27], [35, 26],
    [38, 21], [42, 21],
  ], deepLeaf, 4);

  // Broad, connected color masses create volume without drawing individual leaves.
  polygon(scene, [
    [41, 18], [48, 15], [54, 17], [57, 21], [63, 22], [66, 27], [64, 33], [69, 36],
    [68, 42], [72, 46], [69, 52], [73, 58], [70, 63], [64, 65], [60, 71], [54, 69],
    [49, 74], [42, 72], [37, 76], [31, 72], [25, 73], [21, 68], [18, 65], [20, 59],
    [16, 55], [19, 49], [17, 44], [22, 40], [23, 34], [29, 32], [32, 27], [37, 27],
  ], leaf, 5);
  polygon(scene, [[19, 52], [25, 48], [31, 50], [37, 47], [43, 51], [47, 58], [44, 64], [39, 67], [32, 64], [25, 67], [19, 63], [16, 58]], shade, 6);
  polygon(scene, [[45, 51], [50, 46], [57, 47], [63, 44], [70, 48], [74, 54], [72, 61], [67, 65], [61, 63], [56, 68], [49, 65], [45, 59]], deepLeaf, 6);
  polygon(scene, [[28, 34], [33, 29], [39, 30], [43, 34], [41, 40], [35, 43], [29, 40], [25, 38]], 0x2d8147, 6);
  polygon(scene, [[48, 19], [54, 18], [58, 22], [57, 28], [53, 31], [47, 28], [45, 23]], 0x348448, 6);
  polygon(scene, [[58, 31], [64, 30], [68, 34], [68, 39], [64, 42], [58, 40], [55, 35]], 0x2b7c45, 6);

  // Sparse warm highlights are small clusters, rather than speckled noise.
  polygon(scene, [[38, 20], [42, 17], [47, 19], [48, 23], [45, 27], [40, 26], [37, 23]], light, 7);
  polygon(scene, [[50, 16], [54, 16], [57, 19], [56, 22], [52, 23], [49, 20]], sun, 8);
  polygon(scene, [[26, 33], [31, 30], [35, 32], [35, 36], [32, 39], [27, 37], [24, 35]], light, 7);
  polygon(scene, [[62, 35], [66, 34], [69, 37], [68, 41], [64, 42], [61, 39]], light, 7);
  polygon(scene, [[21, 54], [26, 51], [31, 52], [34, 56], [31, 60], [26, 61], [21, 58]], light, 7);
  polygon(scene, [[54, 55], [59, 51], [65, 52], [68, 56], [65, 60], [60, 61], [55, 59]], light, 7);
  polygon(scene, [[41, 40], [44, 37], [47, 39], [48, 42], [45, 45], [42, 44]], gold, 8);
  polygon(scene, [[29, 58], [32, 56], [35, 58], [34, 61], [31, 62]], gold, 8);
  polygon(scene, [[65, 47], [68, 45], [71, 47], [70, 50], [67, 51]], gold, 8);

  // Cream planter: block-stepped silhouette, wide lip, soil, and two broad values.
  polygon(scene, [[28, 91], [68, 91], [70, 94], [68, 98], [65, 98], [64, 118], [61, 122], [35, 122], [32, 118], [31, 98], [28, 98], [26, 95]], ink, 9);
  polygon(scene, [[30, 93], [66, 93], [67, 95], [65, 97], [32, 97], [29, 95]], 0xf0e2bf, 10);
  polygon(scene, [[32, 97], [64, 97], [62, 116], [59, 119], [37, 119], [34, 116]], 0xe4d2aa, 10);
  polygon(scene, [[33, 98], [43, 98], [43, 116], [40, 118], [36, 116]], 0xf5e9cd, 11);
  polygon(scene, [[55, 98], [63, 98], [61, 116], [58, 119], [53, 119]], 0xc5ad83, 11);
  polygon(scene, [[32, 94], [65, 94], [64, 95], [32, 95]], 0xfff3d8, 11);
  polygon(scene, [[34, 91], [62, 91], [65, 93], [33, 93]], 0x574535, 12);
}

/** Flat, hand-authored Three.js polygons rendered on a native pixel coordinate grid. */
export function FloorPlantWebGLPreview() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: false, powerPreference: "low-power" });
    } catch {
      return;
    }
    renderer.setPixelRatio(1);
    renderer.setSize(WIDTH, HEIGHT, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setClearColor(0x000000, 0);

    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(0, WIDTH, HEIGHT, 0, 0.1, 100);
    camera.position.set(WIDTH / 2, HEIGHT / 2, 50);
    camera.lookAt(WIDTH / 2, HEIGHT / 2, 0);
    buildFloorPlant(scene);
    renderer.render(scene, camera);

    return () => {
      scene.traverse((object) => {
        if (object instanceof THREE.Mesh) {
          object.geometry.dispose();
          const materials = Array.isArray(object.material) ? object.material : [object.material];
          materials.forEach((material) => material.dispose());
        }
      });
      renderer.dispose();
    };
  }, []);

  return <div className="hm-recreation-canvas"><canvas ref={canvasRef} aria-label="Three.js polygon recreation of the floor plant sprite" /></div>;
}
