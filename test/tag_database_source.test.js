const assert = require("assert");
const fs = require("fs");
const path = require("path");

for (const locale of ["Index.html", "Index_en.html", "Index_hi.html"]) {
  const source = fs.readFileSync(path.join(__dirname, "..", "UI0", "post_road", locale), "utf8");
  assert.match(source, /authFetch\("\/api\/post-tags"\)/, `${locale}: tags must load from the DB API`);
  assert.doesNotMatch(source, /fallbackTags/, `${locale}: fixed fallback tags must not replace DB tags`);
}

const mapSource = fs.readFileSync(path.join(__dirname, "..", "UI0", "map", "map.js"), "utf8");
assert.match(mapSource, /const path = "\/api\/tactile-tags\?activeOnly=1"[\s\S]{0,280}authFetch\(path,/, "PRO tags must load from the DB API");
assert.match(mapSource, /traceTagOptions = \[\]/, "PRO tag load failure must not silently show fixed tags");

console.log("UI0 road and PRO tags use their development database APIs");
