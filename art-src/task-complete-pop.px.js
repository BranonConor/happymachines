// Review-only world cue: a quick, readable “work finished” mark above an agent.
// It pairs with the completion bounce; placement, scale and timing stay in the engine.
pal({
  k: "#1c1f29", // approved monitor outline
  d: "#3e2e29", // deep warm shadow
  w: "#6f483a", // approved wood shadow
  B: "#a77649", // approved warm wood highlight
  g: "#4fa03b", // approved status green
  G: "#7ba965", // approved leaf green
  p: "#cbd6cf", // approved monitor highlight
  P: "#e7f2f5", // approved paper highlight
})
shades("1234", "#4fa03b")

sprite("task-complete-pop", { w: 21, h: 21, selout: "k" },
  // Short rays give the cue a cheerful silhouette without a baked halo.
  vline(10, 0, 3, "B"),
  hline(0, 10, 3, "B"),
  hline(18, 10, 3, "B"),
  vline(10, 18, 3, "B"),
  // Compact green badge with a pale, unmistakable check.
  circ(10, 10, 7, "d"),
  circ(10, 10, 6, "g"),
  ring(10, 10, 6, "G"),
  line(6, 10, 9, 13, "P", 2),
  line(9, 13, 14, 7, "P", 2),
)
