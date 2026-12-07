// Review-only desk prop: a compact work folio that makes an agent's current
// task feel present in the physical office. Colors are sampled from the
// approved workstation/plant palette; scene lighting and shadows stay in the engine.
pal({
  k: "#1c1f29", // approved monitor frame
  d: "#3e2e29", // approved plant pot shadow
  b: "#6f483a", // approved warm wood
  B: "#a77649",
  h: "#b58355",
  p: "#cbd6cf", // approved monitor highlight
  P: "#e7f2f5",
  g: "#4fa03b", // approved leaf green
  G: "#7ba965",
})
shades("1234", "#a77649")

sprite("task-folio", { w: 27, h: 34, selout: "k" },
  // Thin offset page edges give the folio a clear silhouette at room scale.
  rect(5, 4, 17, 25, "d"),
  rect(4, 3, 17, 25, "1"),
  rect(3, 2, 17, 25, "b"),
  // Paper, with a clipped top edge and three compact work rows.
  rect(6, 5, 11, 16, "p"),
  hline(7, 6, 9, "P"),
  rect(9, 4, 5, 2, "B"),
  // A title line and three short ruled rows keep it legible as a task sheet.
  hline(8, 9, 7, "b"),
  hline(8, 12, 7, "b"),
  hline(8, 15, 7, "b"),
  hline(8, 18, 6, "b"),
  // Two small checkboxes make the sheet feel used, with one task still open.
  box(7, 11, 3, 3, "d"),
  rect(8, 12, 2, 2, "g"),
  box(7, 17, 3, 3, "d"),
  hline(8, 18, 2, "G"),
  // Narrow spine seam catches the light and helps it read as a bound object.
  vline(4, 6, 18, "h"),
  // A small lower corner tab separates the folio from the paper underneath.
  rect(17, 23, 4, 3, "B"),
  hline(17, 23, 3, "h"),
)
