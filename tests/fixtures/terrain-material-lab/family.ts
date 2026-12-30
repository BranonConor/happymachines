import * as THREE from "three";

type Point = readonly [number, number];
type Stone = { points:Point[]; variant:number };
const random=(x:number,z:number,seed:number)=>{
  const n=Math.sin(x*127.1+z*311.7+seed*74.7)*43758.5453;
  return n-Math.floor(n);
};
const interpolate=(a:Point,b:Point,t:number):Point=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];

/** Split disjoint grid-cell pairs into coherent large stones, leaving the rest smaller. */
export function stoneLayout(columns:number,rows:number,size:number,seed:number):Stone[] {
  if(!Number.isInteger(columns)||!Number.isInteger(rows)||columns<1||rows<1||!Number.isFinite(size)||size<=0) throw new Error("Invalid layout");
  const vertex=(x:number,z:number):Point=>[
    x*size+(x===0||x===columns?0:(random(x,z,seed)-.5)*size*.3),
    z*size+(z===0||z===rows?0:(random(x,z,seed+7)-.5)*size*.3),
  ];
  const used=new Set<string>(), stones:Stone[]=[];
  for(let z=0;z<rows;z++) for(let x=0;x<columns;x++) {
    const key=`${x},${z}`; if(used.has(key)) continue;
    const merge=x+1<columns && random(x,z,seed+19)>.57 && !used.has(`${x+1},${z}`);
    const end=x+(merge?2:1); used.add(key); if(merge) used.add(`${x+1},${z}`);
    const a=vertex(x,z),b=vertex(end,z),c=vertex(end,z+1),d=vertex(x,z+1);
    if(!merge && random(x,z,seed+29)>.62) {
      const t=.38+random(x,z,seed+31)*.24;
      const top=interpolate(a,b,t),bottom=interpolate(d,c,t);
      stones.push({points:[a,top,bottom,d],variant:(x+z)%2},{points:[top,b,c,bottom],variant:(x+z+1)%2});
    } else stones.push({points:merge?[a,vertex(x+1,z),b,c,vertex(x+1,z+1),d]:[a,b,c,d],variant:(x+z+(merge?1:0))%2});
  }
  return stones;
}

export function polygonArea(points:readonly Point[]) {
  return Math.abs(points.reduce((sum,p,i)=>{const next=points[(i+1)%points.length]!;return sum+p[0]*next[1]-next[0]*p[1];},0))/2;
}
export function inset(points:readonly Point[],gap:number):Point[] {
  if(!Number.isFinite(gap)||gap<0) throw new Error("Invalid inset");
  const center=points.reduce((a,p)=>[a[0]+p[0]/points.length,a[1]+p[1]/points.length] as [number,number],[0,0]);
  return points.map(([x,z])=>{
    const dx=center[0]-x,dz=center[1]-z,d=Math.hypot(dx,dz);
    if(d<=gap) throw new Error("Inset exceeds polygon radius");
    return [x+dx/d*gap,z+dz/d*gap] as const;
  });
}
function stoneGeometry(points:readonly Point[],thickness:number,tileSize:number) {
  const shape=new THREE.Shape();points.forEach(([x,z],i)=>i?shape.lineTo(x,-z):shape.moveTo(x,-z));shape.closePath();
  const geo=new THREE.ExtrudeGeometry(shape,{depth:thickness,bevelEnabled:false});geo.rotateX(-Math.PI/2);
  const p=geo.getAttribute("position"),uv=geo.getAttribute("uv");
  for(let i=0;i<p.count;i++) uv.setXY(i,p.getX(i)/tileSize,p.getZ(i)/tileSize);
  return geo;
}
export function makeStoneField(materials:THREE.Material[]) {
  const group=new THREE.Group(), layout=stoneLayout(10,7,.6,11);
  for(const stone of layout) {
    const mesh=new THREE.Mesh(stoneGeometry(inset(stone.points,.018),.055,1.5),materials[stone.variant]);
    mesh.position.set(-3,0,-2);mesh.castShadow=true;mesh.receiveShadow=true;group.add(mesh);
  }
  return group;
}
/** Matching end sections let adjacent modules join without a geometric crack. */
export function bankGeometry(width:number,depth:number,height:number) {
  if([width,depth,height].some(n=>!Number.isFinite(n)||n<=0)) throw new Error("Invalid bank dimensions");
  const shape=new THREE.Shape();
  shape.moveTo(-depth/2,0);shape.lineTo(depth/2,0);shape.lineTo(depth/2,height*.42);
  shape.lineTo(depth*.12,height);shape.lineTo(-depth/2,height);shape.closePath();
  const geometry=new THREE.ExtrudeGeometry(shape,{depth:width,bevelEnabled:false});
  geometry.rotateY(Math.PI/2);geometry.translate(-width/2,0,0);return geometry;
}
export function foliageCluster(textures:THREE.Texture[],indices:number[]) {
  const group=new THREE.Group();
  indices.forEach((index,i)=>{
    const material=new THREE.MeshStandardMaterial({map:textures[index],alphaTest:.5,side:THREE.DoubleSide,roughness:1});
    const plane=new THREE.Mesh(new THREE.PlaneGeometry(.8,1.0),material);
    plane.position.set((i-1)*.32,.5,(i%2)*.13);plane.rotation.y=(i-1)*.6;
    plane.castShadow=true;plane.customDepthMaterial=new THREE.MeshDepthMaterial({depthPacking:THREE.RGBADepthPacking,map:textures[index],alphaTest:.5,side:THREE.DoubleSide});
    group.add(plane);
  });
  return group;
}
