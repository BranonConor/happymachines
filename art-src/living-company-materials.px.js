// Reference: campus-world-materials.px.js at c2ac0898d48dc4688b362ba810554c98266fed33.
// The original review-only studies are retained separately from existing shared assets.
pal({ a:"#5b462f", b:"#917051", c:"#af967d", d:"#d4be9d", e:"#f3e6c2",
  f:"#393537", g:"#526052", h:"#7ba965", i:"#234d31", j:"#6f483a",
  k:"#ded8c9", l:"#d8d2c3", m:"#e4ded0", n:"#bba88f", o:"#cbbba4", p:"#363c3c", q:"#282f30", r:"#464c4b" })

sprite("studio-plaster", {w:64,h:64},
  rect(0,0,64,64,"k"),
  ...[[5,9],[31,6],[51,19],[15,34],[42,43],[4,56],[57,53]].map(([x,y]) => rect(x,y,2,1,"l")),
  ...[[20,18],[46,31],[26,55]].map(([x,y]) => rect(x,y,3,1,"m")))
sprite("studio-oak", {w:64,h:64},
  rect(0,0,64,64,"o"),
  ...[0,16,32,48].flatMap(y => [rect(0,y,64,1,"n"), rect(5,y+5,23,1,"d"), rect(36,y+11,16,1,"d")]))
sprite("studio-metal", {w:64,h:64},
  rect(0,0,64,64,"p"),
  ...[0,16,32,48].flatMap(x => [rect(x,0,2,64,"q"),rect(x+2,0,1,64,"r")]))

sprite("world-stone", {w:64,h:64},
  rect(0,0,64,64,"d"),
  ...[0,16,32,48].flatMap((y, row) => [
    rect(0,y,64,2,"c"), rect(row%2 ? 15 : 31,y,2,16,"c"),
    rect(row%2 ? 47 : 63,y,2,16,"c"), rect(2,y+3,24,1,"e"),
  ]))
sprite("world-timber", {w:64,h:64},
  rect(0,0,64,64,"b"),
  ...[0,16,32,48].flatMap(y => [rect(0,y,64,2,"a"),rect(0,y+3,64,1,"c"),
    rect((y*3+9)%45,y+9,13,1,"a"),rect((y*5+21)%49,y+12,9,1,"c")]))
sprite("world-roof", {w:64,h:64},
  rect(0,0,64,64,"g"),
  ...[0,8,16,24,32,40,48,56].flatMap((y,row) => [
    rect(0,y,64,1,"f"), rect(row%2 ? 15 : 31,y,1,8,"f"), rect(row%2 ? 47 : 63,y,1,8,"f"),
    rect(2,y+2,12,1,"c")]))
sprite("world-ground", {w:64,h:64},
  rect(0,0,64,64,"g"),
  ...[[5,6],[24,4],[46,12],[12,24],[37,28],[55,38],[5,46],[25,52],[43,58]].map(([x,y]) =>
    rect(x,y,5,2,"h")))
sprite("world-plant", {w:48,h:48},
  poly([3,45,5,33,12,27,9,20,16,15,23,19,29,10,37,15,36,23,44,28,45,44],"i"),
  poly([5,36,9,27,15,27,13,19,19,17,25,24,30,15,36,16,34,25,42,29,42,37],"g"),
  poly([9,30,15,26,18,29,16,34,10,35],"h"),
  poly([27,22,32,16,35,18,33,24,29,26],"h"),
  poly([31,32,36,29,41,31,40,36,35,37],"h"))
