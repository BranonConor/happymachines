import { mountSpriteShowcase } from "../../agent-inc-live/src/sprite-showcase";

const root = document.getElementById("root");
if (!root) throw new Error("Missing sprite review root");
mountSpriteShowcase(root);
