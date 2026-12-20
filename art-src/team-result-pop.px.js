// Small result signal for future manager/team scene work. Palette sampled from
// the approved team-handoff-board asset; this remains a review-only concept.
pal({ k: "#1c1f29", r: "#46201b", t: "#3e2e29", b: "#6f483a", p: "#a77649",
  l: "#cbd6cf", w: "#e7f2f5", g: "#4fa03b", G: "#7ba965" })
ramps("ktbplw", "kGg")

sprite("team-result-pop", { w: 16, h: 20 },
  // A paper slip with two clear progress marks and a finished check.
  rect(3, 2, 10, 16, "k"),
  rect(4, 3, 8, 14, "l"),
  rect(5, 4, 6, 2, "p"),
  rect(5, 8, 1, 1, "b"), rect(7, 8, 5, 1, "b"),
  rect(5, 10, 1, 1, "b"), rect(7, 10, 5, 1, "b"),
  line(5, 14, 7, 16, "g", 2), line(7, 16, 11, 12, "g", 2),
  px(3, 1, "w"), px(12, 18, "w"))
