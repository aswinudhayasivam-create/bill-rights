// Measures the suggestions for unclear stent lines against docs/stent-lines.json.
// npm i @xenova/transformers@2.17.2 && node docs/bench-stents.js
const fs = require("fs");
const path = require("path");
const src = fs.readFileSync(path.join(__dirname, "..", "classifier.js"), "utf8")
  .replace("https://cdn.jsdelivr.net/npm/@xenova/transformers@2.17.2", "@xenova/transformers");
const tmp = path.join(__dirname, ".classifier-bench.js");
fs.writeFileSync(tmp, src);
global.window = global;
require(tmp);
const C = global.LineClassifier;
const lines = JSON.parse(fs.readFileSync(path.join(__dirname, "stent-lines.json"), "utf8"));
const count = async label => {
  let right = 0, wrong = 0, none = 0;
  for (const [name, want] of lines) {
    const got = await C.suggest(name, "stent");
    if (!got) none++;
    else if (got.value === want) right++;
    else wrong++;
    if (!got || got.value !== want) console.log(`  ${label}: ${name} -> ${got ? `${got.value} (${got.nearest})` : "no suggestion"}`);
  }
  console.log(`${label}: ${right} right, ${wrong} wrong, ${none} with no suggestion, of ${lines.length}`);
};
(async () => {
  await count("list"); // before the model is loaded
  if (await C.ensure()) await count("model");
  else console.log("model could not be loaded: " + C.status().error);
  fs.unlinkSync(tmp);
})();
