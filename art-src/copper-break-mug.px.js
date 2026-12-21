// Review candidate: sampled from the approved monitor and plant-pot palette.
pal({
  k: "#3e2e29",
  d: "#6f483a",
  p: "#cbd6cf",
  h: "#e7f2f5",
})

sprite("copper-break-mug", { w: 6, h: 6 },
  rect(0, 1, 2, 3, "d"),
  px(0, 2, "k"),
  rect(2, 0, 4, 5, "k"),
  rect(3, 1, 2, 3, "p"),
  hline(3, 1, 2, "h"),
)
