import { readFile } from "node:fs/promises";
import { validateDatasets } from "./lib/data-schema.js";

const read = async name => JSON.parse(await readFile(new URL(`../data/${name}.json`, import.meta.url), "utf8"));
const [en, fr, pools] = await Promise.all([
  read("ee-draws"), read("ee-draws-fr"), read("distribution"),
]);
validateDatasets(en, fr, pools);
process.stdout.write(JSON.stringify({ en, fr, pools }) + "\n");
