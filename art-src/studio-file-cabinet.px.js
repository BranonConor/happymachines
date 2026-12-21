// Compact floor cabinet sized to sit beside the approved studio desk.
pal({
  k: "#1e1b1c",
  d: "#2d292a",
  s: "#393537",
  w: "#5b462f",
  W: "#917051",
  p: "#cbd6cf",
  b: "#6f483a",
  h: "#a77649",
})
ramps("kd", "kds", "kwW", "kbh")

sprite("studio-file-cabinet", { w: 38, h: 48, selout: "k" },
  // The shallow top and right side establish the same low-oblique view as the desk.
  poly([5, 6, 9, 3, 32, 3, 35, 6, 31, 9, 5, 9], "W"),
  poly([5, 9, 31, 9, 31, 40, 5, 40], "w"),
  poly([31, 9, 35, 6, 35, 37, 31, 40], "d"),
  hline(6, 8, 24, "h"),
  rect(7, 11, 22, 12, "b"),
  rect(7, 25, 22, 12, "b"),
  hline(8, 11, 20, "W"),
  hline(8, 25, 20, "W"),
  hline(9, 22, 18, "w"),
  hline(9, 36, 18, "w"),
  rect(15, 15, 6, 2, "s"),
  hline(16, 15, 4, "p"),
  rect(15, 29, 6, 2, "s"),
  hline(16, 29, 4, "p"),
  rect(8, 40, 4, 3, "d"),
  rect(27, 40, 4, 3, "d"),
)
