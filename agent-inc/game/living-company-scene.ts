import * as THREE from "three";
import { createLivingCompanyBuildings } from "./living-company-buildings";
import { createLivingCompanyLighting, livingCompanyTimeBlend, LIVING_COMPANY_LIGHT_MODES } from "./living-company-lighting";
import { createLivingCompanyTerrain } from "./living-company-terrain";
import { createLivingCompanyVegetation, tiltLivingCompanyVegetation } from "./living-company-vegetation";

/** Mount the reference island inside the existing World and renderer. */
export function createLivingCompanyScene(track: <T extends THREE.Texture>(texture: T) => T, disposed: () => boolean) {
  const landscapeUrls = new Map([
    [0, new URL("../../tests/fixtures/campus-world-experiment/review-assets/landscape-0.png", import.meta.url).href],
    [1, new URL("../../tests/fixtures/campus-world-experiment/review-assets/landscape-1.png", import.meta.url).href],
    [2, new URL("../../tests/fixtures/campus-world-experiment/review-assets/landscape-2.png", import.meta.url).href],
    [3, new URL("../../tests/fixtures/campus-world-experiment/review-assets/landscape-3.png", import.meta.url).href],
    [9, new URL("../../tests/fixtures/campus-world-experiment/review-assets/landscape-9.png", import.meta.url).href],
    [13, new URL("../../tests/fixtures/campus-world-experiment/review-assets/landscape-13.png", import.meta.url).href],
  ]);
  const surfaces = {
    wall: new URL("./living-company-assets/studio-plaster.png", import.meta.url).href,
    wood: new URL("./living-company-assets/studio-oak.png", import.meta.url).href,
    roof: new URL("./living-company-assets/studio-metal.png", import.meta.url).href,
    stone: new URL("../../tests/fixtures/campus-world-experiment/review-assets/materials/limestone.png", import.meta.url).href,
    rock: new URL("../../tests/fixtures/campus-world-experiment/review-assets/materials/cliff-earth.png", import.meta.url).href,
  };
  const vineUrls = [
    new URL("./living-company-assets/campus-vines-a2.png", import.meta.url).href,
    new URL("./living-company-assets/campus-vines-b2.png", import.meta.url).href,
    new URL("./living-company-assets/campus-vines-c2.png", import.meta.url).href,
  ];
  const group = new THREE.Group();
  const material = (color: number, extra: THREE.MeshStandardMaterialParameters = {}) =>
    new THREE.MeshStandardMaterial({ color, roughness: 1, ...extra });
  const materials = {
    grass: material(0x6d8250), moss: material(0x516a42), stone: material(0xc3b69a),
    edge: material(0x8e816b), wood: material(0xcbbba4), dark: material(0x252c2b),
    wall: material(0xded8c9), roof: material(0x363c3c, { roughness: .8, metalness: .2 }),
    glass: material(0x98c6ba, { transparent: true, opacity: .25, roughness: .3, depthWrite: false }),
    rug: material(0xa96050), screen: material(0x354f52, { emissive: 0x253d3b, emissiveIntensity: .4 }),
    monitor: material(0x426d68, { emissive: 0x65c9b8, emissiveIntensity: 1.4, roughness: .8 }),
    rock: material(0xffffff, { flatShading: true, emissive: 0x544536, emissiveIntensity: .38 }),
  };
  const terrain = createLivingCompanyTerrain(materials);
  const buildings = createLivingCompanyBuildings(materials);
  const lighting = createLivingCompanyLighting(buildings.windows);
  group.add(terrain.group, buildings.group, lighting.group);
  const lampMaterial = material(0xffdc91, { emissive: 0xffb55c, emissiveIntensity: .5 });
  const lanterns: THREE.PointLight[] = [];
  const glowMaterial = (color: number) => new THREE.ShaderMaterial({
    uniforms: { glowColor: { value: new THREE.Color(color) }, strength: { value: 0 } },
    vertexShader: "varying vec2 point; void main(){point=uv*2.0-1.0; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}",
    fragmentShader: "varying vec2 point; uniform vec3 glowColor; uniform float strength; void main(){float a=pow(max(0.0,1.0-length(point)),2.0)*strength; gl_FragColor=vec4(glowColor,a);}",
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const lanternGlows: THREE.ShaderMaterial[] = [];
  for (const [x, z] of [[-2.5, 1.5], [2.5, 1.5], [-8, -1], [8, -1], [0, -5]] as const) {
    for (const [y, width, height, depth, surface] of [
      [.48, .18, .88, .18, materials.dark], [.9, .29, .3, .29, lampMaterial],
    ] as const) {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), surface);
      mesh.position.set(x, y, z);
      mesh.castShadow = mesh.receiveShadow = true;
      group.add(mesh);
    }
    const light = new THREE.PointLight(0xffc777, 0, 5, 2);
    light.position.set(x, 1, z);
    group.add(light);
    lanterns.push(light);
    const glow = glowMaterial(0xffbb60);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.7), glow);
    mesh.position.set(x, .93, z);
    mesh.rotation.y = Math.atan2(19, 28);
    group.add(mesh);
    lanternGlows.push(glow);
  }
  const interiorLights = [[-6.1, 2.4, -3.3], [6.1, 2.1, -1.7], [0, 2.7, -6.05], [6.4, 2.1, 4.4]].map(([x, y, z]) => {
    const light = new THREE.PointLight(0xffbd73, 0, 7, 2);
    light.position.set(x, y, z);
    group.add(light);
    return light;
  });
  const screenLights: THREE.PointLight[] = [];
  const screenGlows: THREE.ShaderMaterial[] = [];
  for (const [x, z] of [[-7.3, -4], [-5.3, -4], [-7.3, -2.05], [-5.3, -2.05],
    [6.2, -1.7], [0, -5.7], [6.4, 4.4]] as const) {
    const light = new THREE.PointLight(0x9fe5dc, .55, 1.8, 2);
    light.position.set(x, 1.4, z + .1);
    group.add(light);
    screenLights.push(light);
    const glow = glowMaterial(0x9fe5dc);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.05, .8), glow);
    mesh.position.set(x, 1.34, z - .12);
    mesh.rotation.y = Math.atan2(19, 28);
    group.add(mesh);
    screenGlows.push(glow);
  }
  const sunGlow = glowMaterial(0xff9a47);
  const sunGlowMesh = new THREE.Mesh(new THREE.PlaneGeometry(12, 9), sunGlow);
  sunGlowMesh.position.set(-5.4, 6, -6.8);
  sunGlowMesh.rotation.y = Math.atan2(19, 28);
  group.add(sunGlowMesh);
  const shafts = [[-7.2, -4], [-5.3, -4], [4.8, -2.7]].map(([x, z]) => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(12, 3));
    geometry.setIndex([0, 1, 2, 1, 3, 2]);
    const shaft = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({
      color: 0xffd18c, transparent: true, opacity: 0, depthWrite: false,
      blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    }));
    shaft.position.set(x, 2.6, z);
    group.add(shaft);
    return shaft;
  });
  const dustPositions = new Float32Array(24 * 3);
  for (let i = 0; i < 24; i++) {
    dustPositions[i * 3] = -7.5 + (i * 17 % 120) / 10;
    dustPositions[i * 3 + 1] = .7 + (i * 11 % 19) / 10;
    dustPositions[i * 3 + 2] = -3.2 + (i * 13 % 65) / 10;
  }
  const dustGeometry = new THREE.BufferGeometry();
  dustGeometry.setAttribute("position", new THREE.BufferAttribute(dustPositions, 3));
  const dust = new THREE.Points(dustGeometry, new THREE.PointsMaterial({
    color: 0xffd69a, size: 2, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false,
  }));
  group.add(dust);
  const skyMaterial = new THREE.ShaderMaterial({
    uniforms: { top: { value: new THREE.Color(0x85aab1) }, bottom: { value: new THREE.Color(0xd6e1d6) },
      mist: { value: new THREE.Color(0x526779) }, resolution: { value: new THREE.Vector2(1, 1) }, nightHaze: { value: 0 } },
    vertexShader: "varying vec3 vPosition; void main(){vPosition=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}",
    fragmentShader: "uniform vec3 top; uniform vec3 bottom; uniform vec3 mist; uniform vec2 resolution; uniform float nightHaze; void main(){float h=clamp(gl_FragCoord.y/resolution.y,0.0,1.0); vec3 sky=mix(bottom,top,h); sky=mix(sky,mist,nightHaze*(1.0-smoothstep(0.0,.48,h))*.8); gl_FragColor=vec4(sky,1.0);}",
    side: THREE.BackSide, depthWrite: false,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(80, 24, 16), skyMaterial);
  sky.frustumCulled = false;
  group.add(sky);
  const clouds: { mesh: THREE.Mesh; x: number; phase: number }[] = [];
  for (const [x, y, z, width, height, phase] of [
    [-10, -6.4, -5, 16, 6.1, 0], [5, -7, -5, 19, 6.5, 1.7],
    [-8, -3.9, 13, 14, 5.2, 2.8], [1, -4.1, 14, 16, 5.4, 4.1],
    [10, -4.1, 11, 13, 5.1, 5.3], [-2, -8, 5, 19, 6.5, 6.2], [13, -7, 4, 13, 5.8, 7.3],
  ] as const) {
    const cloud = new THREE.ShaderMaterial({
      uniforms: { tint: { value: new THREE.Color(0xe7efed) }, opacity: { value: .43 }, seed: { value: phase * 7.3 } },
      vertexShader: "varying vec2 vUv; void main(){vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}",
      fragmentShader: `varying vec2 vUv; uniform vec3 tint; uniform float opacity; uniform float seed;
        float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
        float noise(vec2 p){vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
          return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),f.x),f.y);}
        float blob(vec2 p,vec2 c,vec2 s){return exp(-dot((p-c)/s,(p-c)/s)*1.5);}
        void main(){vec2 p=vUv;
          float shape=blob(p,vec2(.20,.38),vec2(.23,.26))+blob(p,vec2(.36,.53),vec2(.25,.36))+
            blob(p,vec2(.55,.43),vec2(.28,.29))+blob(p,vec2(.73,.56),vec2(.22,.31))+
            blob(p,vec2(.86,.31),vec2(.17,.18));
          float n=noise(p*vec2(7.,6.)+seed)*.65+noise(p*vec2(15.,13.)+seed*3.)*.25;
          float a=smoothstep(.15,.80,shape*(.55+n));
          a*=smoothstep(0.,.16,p.x)*(1.-smoothstep(.84,1.,p.x))*smoothstep(0.,.18,p.y)*(1.-smoothstep(.82,1.,p.y));
          gl_FragColor=vec4(tint*(.88+n*.18),a*opacity);}`,
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), cloud);
    mesh.position.set(x, y, z);
    mesh.rotation.y = Math.atan2(19, 28);
    group.add(mesh);
    clouds.push({ mesh, x, phase });
  }
  const loader = new THREE.TextureLoader();
  const load = async (url: string, repeating = false) => {
    const texture = await loader.loadAsync(url);
    if (disposed()) { texture.dispose(); throw new Error("Living Company scene was disposed while assets were loading."); }
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.magFilter = texture.minFilter = THREE.NearestFilter;
    if (repeating) texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    return track(texture);
  };
  let vegetation: ReturnType<typeof createLivingCompanyVegetation> | undefined;
  let polar = new THREE.Spherical().setFromVector3(new THREE.Vector3(19, 21, 28)).phi;
  let lastTime = Number.NaN;
  let lastBloom = .18;
  const ready = Promise.all([
    ...Object.entries(surfaces).map(async ([name, url]) => {
      const texture = await load(url, true);
      const target = materials[name as keyof typeof surfaces];
      target.map = texture;
      target.color.setHex(name === "wood" ? 0xffd9ae : 0xffffff);
      target.needsUpdate = true;
    }),
    (async () => {
      const [tree, ...textures] = await Promise.all([
        load("/assets/hd2d/happymachines-assets/candidates/plants/campus-pixellab-landmark-tree-review-01.png"),
        ...[...landscapeUrls.values()].map(url => load(url)),
      ]);
      if (!tree) throw new Error("Living Company tree asset is missing.");
      const landscape = new Map([...landscapeUrls.keys()].map((key, index) => {
        const texture = textures[index];
        if (!texture) throw new Error(`Living Company landscape texture ${key} is missing.`);
        return [key, texture] as const;
      }));
      vegetation = createLivingCompanyVegetation(tree, landscape);
      tiltLivingCompanyVegetation(vegetation, polar);
      group.add(vegetation.group);
    })(),
    (async () => {
      const maps = await Promise.all(vineUrls.map(url => load(url)));
      const spots = [
        [-7.8, 8.4, 1.35, 2.9, -.38], [-4.5, 8.3, 1.05, 2.25, -.38],
        [1.8, 8.4, 1.15, 3.2, -.38], [5, 8.2, 1.15, 2.55, -.38],
        [7.3, 8.2, .9, 1.8, -1.6], [8.3, 8.2, .9, 1.8, -2],
      ] as const;
      terrain.cliff.updateMatrixWorld(true);
      const raycaster = new THREE.Raycaster();
      const oldSide = materials.rock.side;
      materials.rock.side = THREE.DoubleSide;
      try {
        for (const [index, [x, z, width, height, top]] of spots.entries()) {
          const geometry = new THREE.PlaneGeometry(width, height, 24, 48);
          const vertices = geometry.getAttribute("position") as THREE.BufferAttribute;
          let anchorZ = 0;
          if (index >= 4) {
            raycaster.set(new THREE.Vector3(x, top, 20), new THREE.Vector3(0, 0, -1));
            const anchor = raycaster.intersectObject(terrain.cliff)[0];
            if (!anchor) throw new Error(`Living Company vine ${index} has no cliff anchor.`);
            anchorZ = anchor.point.z + .18;
          }
          for (let vertex = 0; vertex < vertices.count; vertex++) {
            const across = vertices.getX(vertex);
            const y = top - height / 2 + vertices.getY(vertex);
            if (index >= 4) {
              vertices.setXYZ(vertex, x + across, y, anchorZ - .17 * (top - y));
            } else {
              raycaster.set(new THREE.Vector3(x + across, y, 20), new THREE.Vector3(0, 0, -1));
              const hit = raycaster.intersectObject(terrain.cliff)[0];
              if (!hit) throw new Error(`Living Company vine ${index} has no cliff surface at vertex ${vertex}.`);
              vertices.setXYZ(vertex, hit.point.x, hit.point.y, hit.point.z + .18);
            }
          }
          vertices.needsUpdate = true;
          geometry.computeVertexNormals();
          geometry.computeBoundingSphere();
          group.add(new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({
            map: maps[index % maps.length], alphaTest: .5, side: THREE.DoubleSide,
          })));
        }
      } finally { materials.rock.side = oldSide; }
    })(),
  ]);
  return {
    group, ready, glowing: new Set<THREE.Material>([materials.monitor, materials.screen, lampMaterial]),
    setTime(time: number) {
      if (time === lastTime) return lastBloom;
      lastTime = time;
      const { from, to, mix } = livingCompanyTimeBlend(time);
      const a = LIVING_COMPANY_LIGHT_MODES[from], b = LIVING_COMPANY_LIGHT_MODES[to];
      const value = (key: "lamps" | "emission" | "screen" | "screenLight" | "cloudOpacity" | "bloom") =>
        THREE.MathUtils.lerp(a[key], b[key], mix);
      const color = (target: THREE.Color, first: number, second: number) => target.setHex(first).lerp(new THREE.Color(second), mix);
      const weight = (mode: typeof from) => (from === mode ? 1 - mix : 0) + (to === mode ? mix : 0);
      const golden = weight("golden"), evening = weight("evening");
      lighting.setBlend(from, to, mix);
      color(skyMaterial.uniforms.top!.value, a.skyTop, b.skyTop);
      color(skyMaterial.uniforms.bottom!.value, a.skyBottom, b.skyBottom);
      skyMaterial.uniforms.nightHaze!.value = evening;
      clouds.forEach(({ mesh }) => {
        const cloud = mesh.material as THREE.ShaderMaterial;
        color(cloud.uniforms.tint!.value, a.cloud, b.cloud);
        // Blend night clouds toward the sky rather than letting them form a hard bank.
        cloud.uniforms.tint!.value.lerp(skyMaterial.uniforms.bottom!.value, evening * .7);
        cloud.uniforms.opacity!.value = value("cloudOpacity") * (1 - evening * .45);
      });
      materials.rock.emissive.setHex(0x544536).lerp(new THREE.Color(0x171d24), evening);
      materials.rock.emissiveIntensity = THREE.MathUtils.lerp(.38, .2, evening);
      lampMaterial.emissiveIntensity = value("emission");
      materials.monitor.emissiveIntensity = value("screen");
      materials.screen.emissiveIntensity = THREE.MathUtils.lerp(.4, 4, evening);
      lanterns.forEach(light => { light.intensity = value("lamps"); });
      interiorLights.forEach(light => { light.intensity = value("lamps"); });
      lanternGlows.forEach(glow => { glow.uniforms.strength!.value = golden * .12 + evening * .5; });
      screenLights.forEach(light => { light.intensity = value("screenLight"); });
      screenGlows.forEach(glow => { glow.uniforms.strength!.value = weight("day") * .15 + golden * .12 + evening * .28; });
      sunGlow.uniforms.strength!.value = golden * .42;
      dust.material.opacity = golden * .55;
      shafts.forEach(shaft => {
        const direction = lighting.sun.position.clone().normalize().negate();
        const sideways = new THREE.Vector3(-direction.z, 0, direction.x).normalize().multiplyScalar(.25);
        const end = direction.multiplyScalar(4.5);
        const positions = shaft.geometry.getAttribute("position") as THREE.BufferAttribute;
        for (const [index, offset, side] of [[0, 0, -1], [1, 0, 1], [2, 1, -1], [3, 1, 1]] as const) {
          const point = end.clone().multiplyScalar(offset).addScaledVector(sideways, side);
          positions.setXYZ(index, point.x, point.y, point.z);
        }
        positions.needsUpdate = true;
        shaft.geometry.computeBoundingSphere();
        shaft.material.opacity = golden * .055;
      });
      lastBloom = value("bloom");
      return lastBloom;
    },
    tilt(value: number) { polar = value; if (vegetation) tiltLivingCompanyVegetation(vegetation, polar); },
    resize(width: number, height: number) { skyMaterial.uniforms.resolution!.value.set(width, height); },
    animate(seconds: number, reducedMotion: boolean) {
      dust.position.y = reducedMotion ? 0 : Math.sin(seconds / 3.5) * .06;
      clouds.forEach(({ mesh, x, phase }) => { mesh.position.x = x + (reducedMotion ? 0 : Math.sin(seconds / 7 + phase) * .24); });
    },
  };
}
