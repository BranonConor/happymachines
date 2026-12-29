import * as THREE from "three";
import type { WorldEnvironmentDefinition } from "./environment-content";
import type { Daylight } from "./lighting";

/** Apply the shared ambient, bounce and directional portions of the world lighting rig. */
export function createWorldLighting(
  environment: WorldEnvironmentDefinition,
  ambient: THREE.AmbientLight,
  skyBounce: THREE.HemisphereLight,
  sunlight: THREE.DirectionalLight,
) {
  const response = environment.lightingResponse;
  const palette = environment.lightingPalette;
  const rig = environment.lightingRig;
  const moonDirect = new THREE.Color(palette.moonDirect);
  const moonAmbient = new THREE.Color(palette.moonAmbient);
  const moonBounce = new THREE.Color(palette.moonBounce);
  const warmAmbient = new THREE.Color(palette.warmAmbient);
  const sunTint = new THREE.Color(rig.sun.tint);
  const ambientTint = new THREE.Color(rig.ambient.tint);
  const skyTint = new THREE.Color(rig.hemisphere.skyTint);
  const groundTint = new THREE.Color(rig.hemisphere.groundTint);
  return (light: Daylight) => {
    const moonStrength = light.moon / response.moonStrengthReference;
    const moonShare = light.sun + light.moon > 0 ? light.moon / (light.sun + light.moon) : 0;
    sunlight.color.setHex(light.sunColor).lerp(moonDirect, moonShare).multiply(sunTint);
    sunlight.intensity = (light.sun * response.directSunScale + light.moon * response.directMoonScale) * rig.sun.intensityScale;
    sunlight.position.set(
      THREE.MathUtils.lerp(light.sunX, rig.sun.nightPosition[0], moonShare),
      THREE.MathUtils.lerp(light.sunY, rig.sun.nightPosition[1], moonShare),
      THREE.MathUtils.lerp(rig.sun.position[2], rig.sun.nightPosition[2], moonShare),
    );
    ambient.color.setHex(light.skyColor).lerp(moonAmbient, moonStrength * response.moonAmbientBlend)
      .lerp(warmAmbient, light.lamp * (response.warmthBase - moonStrength * response.warmthNightReduction))
      .multiply(ambientTint);
    ambient.intensity = light.ambient * response.ambientIntensityScale * rig.ambient.intensityScale;
    skyBounce.color.setHex(light.bounceColor).lerp(moonBounce, moonStrength * response.moonAmbientBlend).multiply(skyTint);
    skyBounce.groundColor.setHex(palette.groundBounce).multiply(groundTint);
    skyBounce.intensity = light.ambient * response.hemisphereIntensityScale * rig.hemisphere.intensityScale;
  };
}
