import * as THREE from "three";

type Point = readonly [number, number];
const jitter = (x:number,z:number,seed:number) => {
  const n = Math.sin(x * 127.1 + z * 311.7 + seed * 74.7) * 43758.5453;
  return (n - Math.floor(n)) * 2 - 1;
};

/** Shared jittered corners preserve topology before the gap is applied per cell. */
export function flagCell(column:number,row:number,size:number,seed:number,gap:number): Point[] {
  if (!Number.isFinite(size) || size <= 0 || !Number.isFinite(gap) || gap < 0 || gap >= size / 3) throw new Error("Invalid flag dimensions");
  const corner = (x:number,z:number): Point => [
    x*size + jitter(x,z,seed)*size*.16,
    z*size + jitter(x,z,seed+7)*size*.16,
  ];
  const points=[corner(column,row),corner(column+1,row),corner(column+1,row+1),corner(column,row+1)];
  const center=points.reduce((a,p)=>[a[0]+p[0]/4,a[1]+p[1]/4] as [number,number],[0,0]);
  return points.map(([x,z])=>{
    const dx=center[0]-x,dz=center[1]-z, distance=Math.hypot(dx,dz);
    return [x+dx/distance*gap,z+dz/distance*gap] as const;
  });
}

export function flagGeometry(points:readonly Point[], thickness:number) {
  if(points.length < 3 || !Number.isFinite(thickness) || thickness <= 0) throw new Error("Invalid flag geometry");
  const shape=new THREE.Shape();
  points.forEach(([x,z],i)=>i ? shape.lineTo(x,-z) : shape.moveTo(x,-z)); shape.closePath();
  const geometry=new THREE.ExtrudeGeometry(shape,{depth:thickness,bevelEnabled:false});
  geometry.rotateX(-Math.PI/2);
  return geometry;
}

export function addFlagField(group:THREE.Group, columns:number, rows:number, size:number, origin:Point, materials:THREE.Material[], kind:"grid"|"jitter") {
  for(let row=0;row<rows;row++) for(let col=0;col<columns;col++) {
    const points=kind==="grid"
      ? [[col*size+.035,row*size+.035],[(col+1)*size-.035,row*size+.035],[(col+1)*size-.035,(row+1)*size-.035],[col*size+.035,(row+1)*size-.035]] as Point[]
      : flagCell(col,row,size,11,.025);
    const mesh=new THREE.Mesh(flagGeometry(points,.06),materials[(col*13+row*7)%materials.length]);
    mesh.position.set(origin[0],0,origin[1]); mesh.receiveShadow=true; mesh.castShadow=true; group.add(mesh);
  }
}
