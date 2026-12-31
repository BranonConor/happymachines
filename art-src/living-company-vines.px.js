// Reference: campus-world-vines.px.js at c2ac0898d48dc4688b362ba810554c98266fed33.
// Original review-only hanging vines; colors derive from the existing campus plant palette.
pal({ d:"#234d31", m:"#526d42", g:"#7ba965", h:"#a5c584",
  k:"#1d342b", s:"#354e36", l:"#718d59" })

for (const [name, stems] of [
  ["campus-vines-a2", [[9,11,7,87],[23,7,27,73],[36,10,39,92]]],
  ["campus-vines-b2", [[7,8,13,66],[21,8,18,91],[39,9,34,76]]],
  ["campus-vines-c2", [[10,9,6,78],[26,7,31,94],[39,10,36,57]]],
]) {
  sprite(name, {w:48,h:96},
    ...stems.map(([x,y,ex,ey]) => line(x,y,ex,ey,"k")),
    ...stems.flatMap(([x,y,ex,ey], index) =>
      [18,31,45,59,73,85].filter(at => at < ey-3).flatMap((at, i) => {
        const cx = Math.round(x+(ex-x)*(at-y)/(ey-y));
        const side = (i+index)%2 ? 1 : -1;
        return [
          poly([cx,at,cx+side*5,at-5,cx+side*8,at-2,cx+side*6,at+3,cx+side*2,at+5],"k"),
          poly([cx+side,at,cx+side*5,at-4,cx+side*7,at-2,cx+side*5,at+2,cx+side*2,at+4],"m"),
          line(cx+side*3,at-1,cx+side*5,at-2,i%3 ? "l" : "g",2),
        ];
      })),
    ellipse(10,10,8,5,"k"), ellipse(24,8,10,6,"k"), ellipse(38,10,7,5,"k"),
    ellipse(10,9,7,4,"s"), ellipse(24,7,9,5,"s"), ellipse(38,9,6,4,"s"),
    ellipse(8,7,3,2,"g"), ellipse(15,9,3,2,"l"), ellipse(21,5,4,2,"g"),
    ellipse(29,8,3,2,"l"), ellipse(37,7,3,2,"g"));
}
