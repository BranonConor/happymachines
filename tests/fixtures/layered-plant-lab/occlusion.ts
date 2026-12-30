import * as THREE from "three";
import { SyntheticActorAdapter } from "../campus-world-experiment/actor-adapter";

/** Exercise the real generated image against the same adapter used by the lab. */
export function checkGeneratedOcclusion(texture:THREE.Texture) {
  const image=texture.image as HTMLImageElement,canvas=document.createElement("canvas");
  canvas.width=image.width;canvas.height=image.height;const ctx=canvas.getContext("2d",{willReadFrequently:true});
  if(!ctx)throw new Error("Cannot inspect generated sprite alpha");
  ctx.drawImage(image,0,0);const data=ctx.getImageData(0,0,image.width,image.height).data;
  const sample=(value:number)=>{
    for(let y=32;y<96;y++)for(let x=14;x<114;x++) {
      let ok=true;for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++)
        if((data[((y+dy)*image.width+x+dx)*4+3]!>=128)!==(value===255))ok=false;
      if(ok)return {x,y};
    }
    throw new Error(`Missing stable ${value} alpha sample`);
  };
  const transparent=sample(0),opaque=sample(255);
  const scene=new THREE.Scene(),actorTexture=new THREE.DataTexture(new Uint8Array([255,255,255,255]),1,1);
  const adapter=new SyntheticActorAdapter(scene,actorTexture);adapter.upsert("worker",{x:0,y:0,z:0});
  const plane=new THREE.Mesh(new THREE.PlaneGeometry(1,1.15),new THREE.MeshBasicMaterial({map:texture,alphaTest:.5,side:THREE.DoubleSide}));
  plane.position.set(0,.575,2);scene.add(plane);
  const camera=new THREE.OrthographicCamera(-1,1,1,-1,.1,20);camera.position.set(0,.575,5);camera.lookAt(0,.575,0);camera.updateMatrixWorld();
  const ray=new THREE.Raycaster();
  const pick=(point:{x:number;y:number})=>{
    scene.updateMatrixWorld(true);
    ray.setFromCamera(new THREE.Vector2((point.x+.5)/image.width-.5,(.5-(point.y+.5)/image.height)*1.15),camera);
    return adapter.pick(ray);
  };
  const through=pick(transparent),blocked=pick(opaque);
  const wall=new THREE.Mesh(new THREE.BoxGeometry(1,1.15,.1),new THREE.MeshBasicMaterial());wall.position.set(0,.575,1);scene.add(wall);
  const solid=pick(transparent);
  adapter.dispose();plane.geometry.dispose();plane.material.dispose();wall.geometry.dispose();wall.material.dispose();actorTexture.dispose();
  return {transparent,opaque,through,blocked,solid};
}
