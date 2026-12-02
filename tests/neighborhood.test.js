const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

process.env.ACCOUNTS_JSON = JSON.stringify({
  account1: {
    myBsuid: "000@lid",
    generalGroups: [
      "gen-all@g.us",
      { id: "gen-no-zs@g.us", excludeClasses: ["ZONA_SUL"] },
    ],
    specificGroups: [
      { id: "barra@g.us", class: "BARRA" },
      { id: "rb@g.us", class: "RECREIO_BARRA" },
      { id: "zs@g.us", class: "ZONA_SUL" },
    ],
  },
});

const { resolveGroups } = require(path.join(__dirname, "../src/neighborhood"));

test("resolveGroups includes general groups except excluded classes", () => {
  const barra = resolveGroups("BARRA");
  assert.ok(barra.includes("gen-all@g.us"));
  assert.ok(barra.includes("gen-no-zs@g.us"));
  assert.ok(barra.includes("barra@g.us"));
  assert.ok(barra.includes("rb@g.us"));
  assert.ok(!barra.includes("zs@g.us"));

  const zs = resolveGroups("ZONA_SUL");
  assert.ok(zs.includes("gen-all@g.us"));
  assert.ok(!zs.includes("gen-no-zs@g.us"));
  assert.ok(zs.includes("zs@g.us"));

  const general = resolveGroups("GENERAL");
  assert.deepEqual(general, ["gen-all@g.us", "gen-no-zs@g.us"]);
});
