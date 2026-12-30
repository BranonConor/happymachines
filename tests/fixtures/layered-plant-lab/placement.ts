export type Bounds={width:number;height:number;left:number;top:number;right:number;bottom:number};

/** Place the bottom centre of the visible bounds at the local origin, without changing source pixels. */
export function placement(bounds:Bounds,visibleHeight:number) {
  const {width,height,left,right,top,bottom}=bounds;
  if(![width,height,left,right,top,bottom,visibleHeight].every(Number.isFinite)||
    width<=0||height<=0||left<0||top<0||right>width||bottom>height||
    right<=left||bottom<=top||visibleHeight<=0) throw new Error("Invalid sprite bounds");
  const scale=visibleHeight/(bottom-top);
  return {width:width*scale,height:height*scale,
    x:(width/2-(left+right)/2)*scale,y:(bottom-height/2)*scale};
}

/** Keep the current frame until 5 degrees past the sector boundary. */
export function viewSector(angle:number,current:number|null) {
  const step=Math.PI/4;
  if(current!==null) {
    const delta=Math.atan2(Math.sin(angle-current*step),Math.cos(angle-current*step));
    if(Math.abs(delta)<=step/2+5*Math.PI/180)return current;
  }
  return ((Math.round(angle/step)%8)+8)%8;
}
