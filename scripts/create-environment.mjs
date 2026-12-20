#!/usr/bin/env node
import { link, readFile, readdir, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import { ENVIRONMENT_ASSET_REGISTRY } from "../agent-inc/game/asset-registry.ts";
import { createBlankEnvironmentDefinition, loadEnvironmentDefinition, validateEnvironmentAssetReferences, validateEnvironmentDefinition } from "../agent-inc/game/environment-content.ts";
import { environmentNavigationIssues } from "../agent-inc/game/live-layout.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const environmentDirectory = path.join(root, "agent-inc/game/environments");

async function writePackAtomically(fileName, content) {
  const destination = path.join(environmentDirectory, fileName);
  const temporary = path.join(environmentDirectory, `.${fileName}.${randomUUID()}.tmp`);
  try {
    // Finish the complete, validated JSON file before making it discoverable by
    // the room-pack loader. A process interruption must not leave a partial
    // environment in the auto-discovered content directory.
    await writeFile(temporary, content, { flag: "wx" });
    // A hard link is an atomic create-if-absent on the same filesystem. It also
    // closes the race between the earlier friendly existence check and write.
    try {
      await link(temporary, destination);
    } catch (error) {
      if (error?.code === "EEXIST") throw new Error(`A room file named "${fileName}" already exists. Choose a different room name.`);
      throw error;
    }
  } finally {
    await unlink(temporary).catch(error => {
      if (error?.code !== "ENOENT") throw error;
    });
  }
}

function parseArgs(args) {
  const options = { template: "happymachines.office", dryRun: false, listTemplates: false, blank: false, templateSpecified: false };
  for (let index = 0; index < args.length; index += 1) {
    const flag = args[index];
    if (flag === "--help" || flag === "-h") return { help: true };
    if (flag === "--dry-run") { options.dryRun = true; continue; }
    if (flag === "--list-templates") { options.listTemplates = true; continue; }
    if (flag === "--blank") { options.blank = true; continue; }
    if (flag !== "--name" && flag !== "--template" && flag !== "--from") throw new Error(`Unknown option: ${flag}`);
    const value = args[++index];
    if (!value || value.startsWith("--")) throw new Error(`${flag} needs a value.`);
    options[flag === "--name" ? "name" : flag === "--template" ? "template" : "from"] = value.trim();
    if (flag === "--template") options.templateSpecified = true;
  }
  if (options.listTemplates && (options.name || options.from || options.blank || options.template !== "happymachines.office" || options.dryRun)) {
    throw new Error("Use --list-templates by itself.");
  }
  if (!options.listTemplates && !options.name) throw new Error("Pass a room name with --name.");
  if (options.blank && (options.from || options.templateSpecified)) throw new Error("Use --blank by itself; do not combine it with --template or --from.");
  if (options.from && options.template !== "happymachines.office") throw new Error("Choose either --from or --template, not both.");
  return options;
}

function slugify(name) {
  return name.normalize("NFKD").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48).replace(/-$/g, "");
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    process.stdout.write("Create a validated room pack from an existing environment, a workbench export, or a blank scaffold.\n\nUsage:\n  npm run world:new -- --list-templates\n  npm run world:new -- --name \"Cozy Cabin\" --blank [--dry-run]\n  npm run world:new -- --name \"Cozy Cabin\" [--template happymachines.night-studio] [--dry-run]\n  npm run world:new -- --name \"Cozy Cabin\" --from ~/Downloads/happymachines.custom-room.json [--dry-run]\n\n--blank keeps one required starter workstation and shared room structure, but removes room-specific decor.\n--dry-run validates and previews the new room ID without writing a file.\n");
    return;
  }
  const files = (await readdir(environmentDirectory)).filter(file => file.endsWith(".json")).sort();
  const packs = await Promise.all(files.map(async file => ({
    fileName: file,
    content: JSON.parse(await readFile(path.join(environmentDirectory, file), "utf8")),
  })));
  if (options.listTemplates) {
    for (const pack of packs) process.stdout.write(`${pack.content.id}\t${pack.content.name}\n`);
    return;
  }
  const slug = slugify(options.name);
  if (!slug) throw new Error("Room name needs at least one letter or number.");
  const id = `happymachines.${slug}`;
  const fileName = `${id}.json`;
  const template = options.from || options.blank ? undefined : packs.find(pack => pack.content.id === options.template);
  if (!options.from && !options.blank && !template) throw new Error(`Template \"${options.template}\" was not found. Available rooms: ${packs.map(pack => pack.content.id).join(", ")}`);
  if (packs.some(pack => pack.content.id === id)) throw new Error(`A room with ID \"${id}\" already exists.`);
  if (files.includes(fileName)) throw new Error(`The output file \"${fileName}\" already exists.`);

  let source;
  if (options.from) {
    const sourceFile = path.resolve(process.cwd(), options.from.replace(/^~(?=\/)/, process.env.HOME ?? "~"));
    try { source = JSON.parse(await readFile(sourceFile, "utf8")); }
    catch (error) { throw new Error(`Could not read room draft \"${sourceFile}\": ${error instanceof Error ? error.message : String(error)}`); }
  } else if (options.blank) source = createBlankEnvironmentDefinition(id, options.name);
  else source = template.content;
  if (!source || typeof source !== "object" || Array.isArray(source)) throw new Error("Room source must contain a JSON object.");
  const definition = options.blank ? source : { ...source, id, name: options.name };
  const normalized = loadEnvironmentDefinition(definition);
  validateEnvironmentDefinition(normalized);
  validateEnvironmentAssetReferences(normalized, ENVIRONMENT_ASSET_REGISTRY);
  const navigationIssue = environmentNavigationIssues(normalized)[0];
  if (navigationIssue) throw new Error(`${navigationIssue.message} Adjust workstation positions or clear a walking path.`);
  if (options.dryRun) {
    process.stdout.write(`Valid room pack: ${id} (${options.name})\n`);
    process.stdout.write(`Based on ${options.blank ? "a blank room scaffold" : options.from ? path.basename(options.from) : template.content.name}. No file was written.\n`);
    return;
  }
  await writePackAtomically(fileName, `${JSON.stringify(definition, null, 2)}\n`);
  process.stdout.write(`Created ${path.relative(root, path.join(environmentDirectory, fileName))}\n`);
  process.stdout.write(`Based on ${options.blank ? "a blank room scaffold" : options.from ? path.basename(options.from) : template.content.name}. The new room is discovered automatically; the default room remains unchanged.\n`);
}

main().catch(error => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
