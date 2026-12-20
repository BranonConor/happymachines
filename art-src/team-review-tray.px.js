// Review-only office prop for the manager's desk: checked and waiting work
// cards sit in a warm wooden tray. Scene lighting remains in the renderer.
pal({
  k: "#1c1f29", // approved monitor frame
  d: "#3e2e29", // approved deep pot shadow
  w: "#6f483a", // approved warm wood
  W: "#a77649", // approved wood highlight
  h: "#b58355", // warm light edge
  p: "#cbd6cf", // approved screen highlight
  P: "#e7f2f5", // paper highlight
  g: "#4fa03b", // approved status green
  G: "#7ba965", // approved leaf green
  v: "#8b78a6", // subdued waiting marker
})
shades("1234", "#a77649")

sprite("team-review-tray", { w: 34, h: 27, selout: "k" },
  // Low wooden tray with a thick front lip and readable side silhouette.
  rect(3, 10, 28, 13, "d"),
  rect(2, 8, 28, 12, "1"),
  hline(4, 8, 24, "1"),
  rect(4, 10, 24, 7, "1"),
  hline(3, 19, 26, "W"),
  // Three separate cards fan out above the tray rim, each with a clear state.
  rect(6, 4, 8, 12, "d"),
  rect(5, 3, 8, 12, "p"),
  hline(7, 5, 4, "P"),
  hline(7, 7, 4, "w"),
  rect(7, 9, 2, 2, "g"),
  hline(10, 10, 2, "w"),
  rect(15, 3, 8, 13, "d"),
  rect(14, 2, 8, 13, "p"),
  hline(16, 4, 4, "P"),
  hline(16, 6, 4, "w"),
  hline(16, 8, 4, "w"),
  rect(16, 10, 2, 2, "v"),
  rect(24, 6, 7, 10, "d"),
  rect(23, 5, 7, 10, "p"),
  hline(25, 7, 3, "P"),
  hline(25, 9, 3, "w"),
  rect(25, 11, 2, 2, "G"),
  // Tray handles and feet keep the bottom anchor clear at desk scale.
  rect(14, 20, 5, 2, "d"),
  rect(8, 22, 3, 2, "d"),
  rect(23, 22, 3, 2, "d"),
)
