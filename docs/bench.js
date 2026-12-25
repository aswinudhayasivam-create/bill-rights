// Measures the line classifier against the labelled set in docs/lines.json.
// npm i @xenova/transformers@2.17.2 && node docs/bench.js
const fs = require("fs");
const path = require("path");
// the browser build imports the model from a CDN; in node it comes from npm
const src = fs.readFileSync(path.join(__dirname, "..", "classifier.js"), "utf8")
  .replace("https://cdn.jsdelivr.net/npm/@xenova/transformers@2.17.2", "@xenova/transformers");
const tmp = path.join(__dirname, ".classifier-bench.js");
fs.writeFileSync(tmp, src);
global.window = global;
require(tmp);
const C = global.LineClassifier;
const lines = JSON.parse(fs.readFileSync(path.join(__dirname, "lines.json"), "utf8"));
(async () => {
  await C.ensure();
  let right = 0, kwRight = 0;
  const wrong = [];
  for (const [name, want] of lines) {
    const got = await C.classifyOne(name);
    if (got.category === want) right++;
    else wrong.push({ line: name, expected: want, got: got.category, confidence: got.confidence, source: got.source });
    if (C.keywordClassify(name).category === want) kwRight++;
  }
  console.log(`model:   ${right}/${lines.length} = ${(100 * right / lines.length).toFixed(1)}%`);
  console.log(`keyword: ${kwRight}/${lines.length} = ${(100 * kwRight / lines.length).toFixed(1)}%`);
  console.log(JSON.stringify(wrong, null, 2));
  fs.unlinkSync(tmp);
})();
