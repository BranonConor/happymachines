// Matching small scene cues for manager-led work. Colors are sampled from the
// approved team-handoff-board; these are review candidates, not live assets.
pal({ k: "#1c1f29", r: "#46201b", t: "#3e2e29", b: "#6f483a", p: "#a77649",
  l: "#cbd6cf", w: "#e7f2f5", g: "#4fa03b", G: "#7ba965" })
ramps("ktbplw", "kGg")

sprite("team-progress-pop", { w: 16, h: 20 },
  rect(2, 2, 12, 16, "k"), rect(3, 3, 10, 14, "l"),
  rect(6, 4, 4, 1, "p"),
  circ(7, 10, 4, "b"), circ(7, 10, 3, "p"), circ(7, 10, 2, "l"),
  line(7, 10, 7, 7, "k"), line(7, 10, 10, 11, "k"),
  px(2, 1, "w"), px(13, 18, "w"))

sprite("team-attention-pop", { w: 16, h: 20 },
  rect(2, 2, 12, 16, "k"), rect(3, 3, 10, 14, "l"),
  rect(6, 4, 4, 1, "p"),
  poly([7, 6, 11, 14, 3, 14], "k"),
  poly([7, 8, 9, 13, 5, 13], "p"),
  vline(7, 9, 2, "k"), vline(7, 12, 2, "r"),
  px(2, 1, "w"), px(13, 18, "w"))
