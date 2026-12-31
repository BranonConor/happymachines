import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { SSAOPass } from "three/examples/jsm/postprocessing/SSAOPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";

export function createLivingCompanyBloomComposite(bloomTexture: THREE.Texture): ShaderPass {
  const composite = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, bloomTexture: { value: null }, bloomMix: { value: .22 } },
    vertexShader: "varying vec2 vUv; void main(){vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}",
    fragmentShader: "uniform sampler2D tDiffuse; uniform sampler2D bloomTexture; uniform float bloomMix; varying vec2 vUv; void main(){vec4 base=texture2D(tDiffuse,vUv); vec3 glow=texture2D(bloomTexture,vUv).rgb; gl_FragColor=vec4(base.rgb+glow*bloomMix,base.a);}",
  });
  // ShaderPass clones its input uniforms and discards render-target textures.
  composite.uniforms.bloomTexture!.value = bloomTexture;
  return composite;
}

/** Reuse the World renderer for the reference orthographic AO and selective bloom. */
export function createLivingCompanyEffects(renderer: THREE.WebGLRenderer, scene: THREE.Scene,
  camera: THREE.OrthographicCamera, glowing: ReadonlySet<THREE.Material>) {
  const bloomComposer = new EffectComposer(renderer);
  bloomComposer.renderToScreen = false;
  bloomComposer.setPixelRatio(.5);
  bloomComposer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), .18, .5, .65);
  bloomComposer.addPass(bloom);
  const composer = new EffectComposer(renderer);
  composer.setPixelRatio(1);
  composer.addPass(new RenderPass(scene, camera));
  const ao = new SSAOPass(scene, camera, 1, 1, 16);
  ao.ssaoMaterial.defines.PERSPECTIVE_CAMERA = 0;
  ao.depthRenderMaterial.defines.PERSPECTIVE_CAMERA = 0;
  ao.kernelRadius = 5;
  ao.minDistance = .003;
  ao.maxDistance = .08;
  const renderAO = ao.render.bind(ao);
  ao.render = (...args: Parameters<typeof ao.render>) => {
    const excluded: THREE.Object3D[] = [];
    scene.traverse(object => {
      if (object.visible && (object instanceof THREE.Sprite ||
        (object instanceof THREE.Mesh && object.material instanceof THREE.Material &&
          (object.material.transparent || object.material.alphaTest > 0)))) {
        object.visible = false;
        excluded.push(object);
      }
    });
    try { renderAO(...args); } finally { excluded.forEach(object => { object.visible = true; }); }
  };
  composer.addPass(ao);
  const composite = createLivingCompanyBloomComposite(bloomComposer.renderTarget2.texture);
  composer.addPass(composite);
  composer.addPass(new OutputPass());
  const black = new THREE.MeshBasicMaterial({ color: 0x000000 });
  const maskedMaterials = new Map<THREE.Material, THREE.MeshBasicMaterial>();
  const original = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();
  const hidden: THREE.Object3D[] = [];
  const mask = (material: THREE.Material): THREE.Material => {
    if (glowing.has(material)) return material;
    if (material instanceof THREE.MeshBasicMaterial && material.map && material.alphaTest > 0) {
      let masked = maskedMaterials.get(material);
      if (!masked) {
        masked = new THREE.MeshBasicMaterial({ color: 0, map: material.map, alphaTest: material.alphaTest, side: material.side });
        maskedMaterials.set(material, masked);
      }
      masked.map = material.map;
      return masked;
    }
    return black;
  };
  return {
    resize(width: number, height: number) { bloomComposer.setSize(width, height); composer.setSize(width, height); },
    setBloomStrength(strength: number) { bloom.strength = strength; },
    render() {
      const background = scene.background;
      scene.background = new THREE.Color(0);
      scene.traverse(object => {
        if (!camera.layers.test(object.layers)) return;
        if (object instanceof THREE.Sprite || object instanceof THREE.Points ||
          (object instanceof THREE.Mesh && (object.material instanceof THREE.ShaderMaterial ||
            (object.material instanceof THREE.Material && object.material.transparent)))) {
          if (object.visible) { hidden.push(object); object.visible = false; }
        } else if (object instanceof THREE.Mesh) {
          original.set(object, object.material);
          object.material = Array.isArray(object.material) ? object.material.map(mask) : mask(object.material);
        }
      });
      try { bloomComposer.render(); }
      finally {
        original.forEach((material, mesh) => { mesh.material = material; }); original.clear();
        hidden.forEach(object => { object.visible = true; }); hidden.length = 0;
        scene.background = background;
      }
      ao.ssaoMaterial.uniforms.cameraProjectionMatrix.value.copy(camera.projectionMatrix);
      ao.ssaoMaterial.uniforms.cameraInverseProjectionMatrix.value.copy(camera.projectionMatrixInverse);
      composer.render();
    },
    dispose() {
      composer.dispose(); bloomComposer.dispose(); ao.dispose(); bloom.dispose();
      composite.dispose(); black.dispose(); maskedMaterials.forEach(material => material.dispose());
    },
  };
}
