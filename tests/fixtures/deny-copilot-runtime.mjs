import { registerHooks } from "node:module";

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "@github/copilot-sdk") {
      return { url: "data:text/javascript," + encodeURIComponent(`
        import { writeFileSync } from "node:fs";
        export class CopilotClient {
          constructor() {
            writeFileSync(process.env.TEST_COPILOT_MARKER, "unexpected provider startup");
            throw new Error("Copilot runtime is forbidden in this fixture");
          }
        }
        export class ToolSet {}
        export const BuiltInTools = {};
      `), shortCircuit: true };
    }
    return nextResolve(specifier, context);
  }
});
