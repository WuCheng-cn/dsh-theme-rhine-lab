import { readFileSync, writeFileSync } from "node:fs";
import { Script } from "node:vm";
const dir = new URL("../assets/", import.meta.url);
const bundle = ["scene.js", "theme.core.js"].map(file => readFileSync(new URL(file, dir), "utf8").trimEnd()).join("\n\n") + "\n";
new Script(bundle, { filename: "theme.js" });
writeFileSync(new URL("theme.js", dir), bundle);
