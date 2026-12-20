import * as THREE from "three";

export type SceneDepthFocusSettings = {
  range: number;
  falloff: number;
  maxBlurPixels: number;
};

/** Optional single-target depth blur. The normal scene path remains available as a fallback. */
export class SceneDepthFocus {
  private target: THREE.WebGLRenderTarget | null = null;
  private readonly passScene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly material: THREE.ShaderMaterial;
  private readonly quad: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly pixelSize = new THREE.Vector2(1, 1);
  private unavailable = false;

  constructor(private readonly renderer: THREE.WebGLRenderer, settings: SceneDepthFocusSettings) {
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        colorMap: { value: null }, depthMap: { value: null }, pixelSize: { value: this.pixelSize },
        focusDepth: { value: 1 }, range: { value: settings.range }, falloff: { value: settings.falloff },
        maxBlurPixels: { value: settings.maxBlurPixels }, blend: { value: 0 },
      },
      vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: `
        uniform sampler2D colorMap;
        uniform sampler2D depthMap;
        uniform vec2 pixelSize;
        uniform float focusDepth;
        uniform float range;
        uniform float falloff;
        uniform float maxBlurPixels;
        uniform float blend;
        varying vec2 vUv;
        float viewDepth(float depth) {
          return (0.1 * 100.0) / (100.0 - depth * (100.0 - 0.1));
        }
        void main() {
          vec4 center = texture2D(colorMap, vUv);
          float depth = viewDepth(texture2D(depthMap, vUv).x);
          float amount = smoothstep(range, range + max(falloff, 0.001), abs(depth - focusDepth));
          vec2 stepUv = pixelSize * maxBlurPixels * amount;
          vec4 blurred = center * 0.4;
          float total = 0.4;
          vec2 offsets[4];
          offsets[0] = vec2(stepUv.x, 0.0); offsets[1] = vec2(-stepUv.x, 0.0);
          offsets[2] = vec2(0.0, stepUv.y); offsets[3] = vec2(0.0, -stepUv.y);
          for (int i = 0; i < 4; i++) {
            vec2 uv = clamp(vUv + offsets[i], vec2(0.0), vec2(1.0));
            float neighborDepth = viewDepth(texture2D(depthMap, uv).x);
            float depthWeight = 1.0 - smoothstep(0.15, 1.25, abs(neighborDepth - depth));
            float weight = 0.15 * depthWeight;
            blurred += texture2D(colorMap, uv) * weight;
            total += weight;
          }
          gl_FragColor = mix(center, blurred / max(total, 0.001), amount * blend);
          #include <colorspace_fragment>
        }
      `,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material);
    this.quad.frustumCulled = false;
    this.passScene.add(this.quad);
  }

  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera, focusPoint: THREE.Vector3, blend: number): void {
    if (this.unavailable || !this.renderer.capabilities.isWebGL2) {
      this.renderer.render(scene, camera);
      return;
    }
    try {
      const width = Math.max(1, this.renderer.domElement.width);
      const height = Math.max(1, this.renderer.domElement.height);
      if (!this.target || this.target.width !== width || this.target.height !== height) {
        this.target?.dispose();
        const target = new THREE.WebGLRenderTarget(width, height, {
          minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter,
          format: THREE.RGBAFormat, type: THREE.UnsignedByteType,
        });
        target.texture.colorSpace = THREE.NoColorSpace;
        target.depthTexture = new THREE.DepthTexture(width, height, THREE.UnsignedIntType);
        target.depthTexture.minFilter = THREE.NearestFilter;
        target.depthTexture.magFilter = THREE.NearestFilter;
        this.target = target;
      }
      this.pixelSize.set(1 / width, 1 / height);
      camera.updateMatrixWorld();
      const viewFocus = camera.worldToLocal(focusPoint.clone());
      this.material.uniforms.colorMap!.value = this.target.texture;
      this.material.uniforms.depthMap!.value = this.target.depthTexture;
      this.material.uniforms.focusDepth!.value = Math.max(camera.near, -viewFocus.z);
      this.material.uniforms.blend!.value = THREE.MathUtils.clamp(blend, 0, 1);
      this.renderer.setRenderTarget(this.target);
      this.renderer.clear();
      this.renderer.render(scene, camera);
      this.renderer.setRenderTarget(null);
      this.renderer.render(this.passScene, this.camera);
    } catch {
      this.unavailable = true;
      this.renderer.setRenderTarget(null);
      this.target?.dispose();
      this.target = null;
      this.renderer.render(scene, camera);
    }
  }

  dispose(): void {
    this.target?.dispose();
    this.target = null;
    this.quad.geometry.dispose();
    this.material.dispose();
  }
}
