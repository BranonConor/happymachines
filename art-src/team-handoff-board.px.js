// Review-only office prop: a small shared-work board that hints at manager
// delegation without adding text too tiny to read at scene scale.
// Palette is sampled from the approved desk-plant and modern-monitor assets.
pal({
  k: "#1c1f29", // monitor frame
  d: "#3e2e29", // plant pot shadow
  b: "#6f483a", // warm desk wood
  B: "#a77649",
  h: "#b58355",
  p: "#cbd6cf", // monitor highlight
  P: "#e7f2f5",
  g: "#4fa03b", // leaf green
  G: "#7ba965",
})
shades("1234", "#a77649")

sprite("team-handoff-board", { w: 27, h: 34, selout: "k" },
  // A compact standing board with a broad, stable foot.
  rect(4, 3, 19, 24, "d"),
  rect(3, 2, 19, 24, "1"),
  rect(4, 3, 17, 21, "b"),
  rect(6, 5, 13, 16, "p"),
  hline(7, 6, 11, "P"),
  // Three teammate rows, each with a distinct simple status mark.
  rect(7, 9, 3, 3, "B"),
  hline(12, 10, 5, "b"),
  rect(8, 14, 2, 2, "g"),
  hline(12, 14, 5, "b"),
  rect(8, 18, 2, 2, "G"),
  hline(12, 18, 4, "b"),
  // Header clip and tiny feet keep the silhouette readable when placed by a desk.
  rect(10, 2, 5, 2, "B"),
  hline(11, 2, 3, "h"),
  rect(7, 27, 3, 3, "d"),
  rect(16, 27, 3, 3, "d"),
  hline(5, 30, 16, "b"),
)
