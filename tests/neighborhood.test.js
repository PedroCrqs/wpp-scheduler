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

const {
  extractNeighborhood,
  classifyNeighborhood,
  resolveGroups,
} = require(path.join(__dirname, "../src/neighborhood"));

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

  const zn = resolveGroups("ZONA_NORTE");
  assert.deepEqual(zn, ["gen-all@g.us", "gen-no-zs@g.us"]);
  assert.ok(!zn.includes("barra@g.us"));
  assert.ok(!zn.includes("rb@g.us"));

  const centro = resolveGroups("CENTRO");
  assert.deepEqual(centro, ["gen-all@g.us", "gen-no-zs@g.us"]);
  assert.ok(!centro.includes("barra@g.us"));

  const general = resolveGroups("GENERAL");
  assert.deepEqual(general, ["gen-all@g.us", "gen-no-zs@g.us"]);
});

test("classifyNeighborhood isolates Tijuca from Barra da Tijuca and Barra Olímpica from Barra", () => {
  assert.equal(classifyNeighborhood("Tijuca"), "ZONA_NORTE");
  assert.equal(classifyNeighborhood("tijuca"), "ZONA_NORTE");
  assert.equal(classifyNeighborhood("Barra da Tijuca"), "BARRA");
  assert.equal(classifyNeighborhood("Joá / Barra da Tijuca"), "BARRA");
  assert.equal(classifyNeighborhood("Barra"), "BARRA");
  assert.equal(classifyNeighborhood("Barra Olímpica"), "BARRA_OLIMPICA");
  assert.equal(classifyNeighborhood("Barra Olimpica"), "BARRA_OLIMPICA");
});

test("classifyNeighborhood covers all active PostgreSQL neighborhoods", () => {
  assert.equal(classifyNeighborhood("Centro"), "CENTRO");
  assert.equal(classifyNeighborhood("Botafogo"), "ZONA_SUL");
  assert.equal(classifyNeighborhood("Copacabana"), "ZONA_SUL");
  assert.equal(classifyNeighborhood("Leblon"), "ZONA_SUL");
  assert.equal(classifyNeighborhood("Recreio"), "RECREIO");
  assert.equal(classifyNeighborhood("Recreio dos Bandeirantes"), "RECREIO");
  assert.equal(classifyNeighborhood("Freguesia"), "JACAREPAGUA");
  assert.equal(classifyNeighborhood("Jacarepaguá"), "JACAREPAGUA");
  assert.equal(classifyNeighborhood("Pechincha"), "JACAREPAGUA");
  assert.equal(classifyNeighborhood("Taquara"), "JACAREPAGUA");
  assert.equal(classifyNeighborhood("Taquara/Jacarepaguá"), "JACAREPAGUA");
  assert.equal(classifyNeighborhood("Vargem Grande"), "VARGENS");
  assert.equal(classifyNeighborhood("Vargem Pequena"), "VARGENS");
  assert.equal(classifyNeighborhood(null), "GENERAL");
  assert.equal(classifyNeighborhood(""), "GENERAL");
  assert.equal(classifyNeighborhood("Bairro Desconhecido"), "GENERAL");
});

test("extractNeighborhood extracts italicized neighborhood from listing text", () => {
  assert.equal(extractNeighborhood("Apartamento em _Tijuca_"), "tijuca");
  assert.equal(
    extractNeighborhood("Casa em _Joá / Barra da Tijuca_"),
    "joá / barra da tijuca",
  );
  assert.equal(extractNeighborhood("Sem bairro"), null);
  assert.equal(extractNeighborhood(null), null);
});
