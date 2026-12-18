const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const revealMarkup = fs.readFileSync(path.join(root, "index.html"), "utf8");
assert.ok(fs.existsSync(path.join(root, "audio", "rare-reveal.wav")), "the original reveal effect is restored");
const revealStyles = fs.readFileSync(path.join(root, "css", "styles.css"), "utf8");
assert.match(revealMarkup, /<div class="reveal-orb">\s*<svg class="reveal-rift"/);
assert.match(revealStyles, /\.reveal-type-overlay\s*\{[^}]*z-index:\s*4;[^}]*border-radius:\s*50%;[^}]*overflow:\s*hidden;/);
assert.doesNotMatch(revealMarkup, /reveal-type-sigil/);
assert.match(revealStyles, /\.reveal-overlay\.rare-reveal\.pokemon-revealed \.reveal-type-text \{ animation: type-text-fade 1\.9s/);
const tiers = ["ZU", "PU", "NU", "RU", "UU", "OU", "Uber"];
const types = ["Bug", "Dark", "Dragon", "Electric", "Fairy", "Fighting", "Fire", "Flying", "Ghost", "Grass", "Ground", "Ice", "Normal", "Poison", "Psychic", "Rock", "Steel", "Water"];
const typeCheckboxes = ["All", ...types].map(value => ({ type: "checkbox", value, checked: value === "All" }));
assert.match(revealMarkup, /<details [^>]*id="type-pool-select"/);
for (const type of ["All", ...types]) {
    assert.ok(revealMarkup.includes(`type="checkbox" value="${type}"`));
}
const elements = new Map();
const cards = [];

function element(id) {
    if (!elements.has(id)) {
        elements.set(id, {
            value: "",
            dataset: {},
            addEventListener() {},
            blur() {},
            classList: { add() {}, remove() {} },
            style: { setProperty() {} },
            setAttribute() {},
            removeAttribute(name) { delete this[name]; }
        });
    }
    return elements.get(id);
}

element("pool-select").value = "gen9";
const tierMarkup = revealMarkup.split('id="tier-pool-select"')[1].split("</details>")[0];
const tierBoxes = Array.from(tierMarkup.matchAll(/type="checkbox" value="([^"]+)"( checked)?/g),
    ([, value, checked]) => ({ type: "checkbox", value, checked: Boolean(checked) }));
element("tier-pool-select").querySelectorAll = () => tierBoxes;
let changeTier;
element("tier-pool-select").addEventListener = (event, handler) => { if (event === "change") changeTier = handler; };
element("type-pool-select").querySelectorAll = () => typeCheckboxes;
element("bananza-count-select").value = "6";
element("tier-select").value = "Uber";
element("tier-select").options = tiers.map(value => ({ value, disabled: false }));
Object.defineProperty(element("tier-select"), "selectedOptions", {
    get() {
        return this.options.filter(option => option.value === this.value);
    }
});
element("odds-select").value = "++";

// Reproducible randomness; production functions and data are used unchanged.
let seed = 20261004;
const seededMath = Object.create(Math);
seededMath.random = function () {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
};

const context = vm.createContext({
    document: {
        getElementById: element,
        querySelectorAll: () => cards,
        body: { classList: { add() {}, remove() {} } }
    },
    Math: seededMath,
    setTimeout, clearTimeout, AbortController,
    console: { log() {}, table() {} }
});

const dataFiles = [
    ...Array.from({ length: 9 }, (_, index) => `gen${index + 1}.js`),
    "champions-ou.js",
    "national-dex.js",
    "pokemon-details.js"
];
for (const filename of dataFiles) {
    vm.runInContext(fs.readFileSync(path.join(root, "data", filename), "utf8"), context);
}
vm.runInContext(fs.readFileSync(path.join(root, "js/script.js"), "utf8"), context);
vm.runInContext(`globalThis.generator = {
    datasets, tierOddsProfiles, bananzaOddsProfiles,
    generateTeam, getSelectedTeamSize, getTierSelectionData, getPokemonPullWeight,
    simulateTeams, updateTierAvailability, getSelectedTypes, handleTypeSelectionChange, getRarityCategory, getRarityDetails, getSpecialPresentation, getRevealTypes, getRevealUsageDetails, getPreviewPokemon, getActivePokemonPool, shouldPlayRevealAudio, FEATURED_RARE_UBERS, renderTeam, getPokemonSpriteUrls, getFinalToneDelay, RARE_OU_POKEMON
};`, context);
const generator = context.generator;
// Every eligible form in every pool has a verified Showdown MP3 mapping.
for (const pokemon of Object.values(generator.datasets).flat()) {
    context.audioPokemon = pokemon;
    const url = vm.runInContext('getRevealAudioPath(audioPokemon)', context);
    if (generator.shouldPlayRevealAudio(pokemon)) assert.match(url, /^https:\/\/play\.pokemonshowdown\.com\/audio\/cries\/[a-z0-9-]+\.mp3$/);
    else assert.equal(url, null);
}
for (const [id, name] of [["raichumegay","raichu-megay"],["zaciancrowned","zacian-crowned"],["kyuremblack","kyurem-black"],["necrozmaduskmane","necrozma-duskmane"],["arceuswater","arceus"],["ogerponwellspring","ogerpon"]]) {
    context.audioPokemon = {id,tier:"Uber"};
    assert.equal(vm.runInContext('getRevealAudioPath(audioPokemon)', context), `https://play.pokemonshowdown.com/audio/cries/${name}.mp3`);
}

for (const profile of Object.values(generator.tierOddsProfiles)) {
    assert.equal(Object.values(profile).reduce((sum, value) => sum + value, 0), 100);
}
const bananzaTargets = {
    "--": {Uber:1.06, OU:2.45, UU:23.51, RU:72.98},
    "-":  {Uber:1.51, OU:3.55, UU:27.15, RU:67.79},
    "=":  {Uber:2.68, OU:5.85, UU:32.97, RU:58.50},
    "+":  {Uber:5.82, OU:29.04, UU:40.50, RU:24.64},
    "++": {Uber:10.00, OU:41.30, UU:37.72, RU:10.98}
};
for (const [mode, targets] of Object.entries(bananzaTargets)) {
    const profile = generator.bananzaOddsProfiles[mode];
    for (const [tier, target] of Object.entries(targets)) assert.equal(profile[tier], target);
    for (const tier of ["ZU","PU","NU"]) assert.equal(profile[tier], 0);
    assert.ok(Math.abs(Object.values(profile).reduce((sum, weight) => sum + weight, 0) - 100) < 1e-10);
    const selection = generator.getTierSelectionData(generator.datasets.bananza, generator.datasets.bananza, "Uber", mode);
    for (const [tier, target] of Object.entries(targets)) assert.equal(selection.tierWeights[tier], target);
}
// National Dex shares the tier roster but keeps the standard profile.
assert.equal(generator.getTierSelectionData(generator.datasets.nationaldex, generator.datasets.nationaldex, "Uber", "=").tierWeights.RU, 54);

const strongest = generator.tierOddsProfiles["++"];
assert.ok(strongest.Uber >= 5 && strongest.Uber <= 8);
assert.ok(strongest.OU > strongest.UU);
assert.ok(strongest.PU + strongest.ZU <= 3);
for (const [mode, beforeUU, beforeOU] of [["--",12,7],["-",18,11.5],["=",21,22.5],["+",23,30.5],["++",25,38]]) {
    const profile = generator.tierOddsProfiles[mode];
    assert.ok(profile.UU > beforeUU && profile.OU < beforeOU);
    assert.ok(Math.abs(profile.UU + profile.OU - beforeUU - beforeOU) < 1e-12);
}
assert.ok(Math.abs(strongest.UU - 25 - .1) < 1e-12);

const modes = ["--", "-", "=", "+", "++"];
for (let i = 1; i < modes.length; i++) {
    assert.ok(generator.tierOddsProfiles[modes[i]].Uber > generator.tierOddsProfiles[modes[i - 1]].Uber);
    assert.ok(generator.tierOddsProfiles[modes[i]].OU > generator.tierOddsProfiles[modes[i - 1]].OU);
}

assert.equal(generator.getPokemonPullWeight({ tier: "Uber", usageModifier: 0.85 }), 0.85);
assert.equal(generator.getPokemonPullWeight({ tier: "OU", usageModifier: 1.15 }), 1.15);
for (const tier of ["UU", "RU", "NU", "PU", "ZU"]) {
    assert.equal(generator.getPokemonPullWeight({ tier, usageModifier: 0.85 }), 1);
    assert.equal(generator.getPokemonPullWeight({ tier, usageModifier: 1.15 }), 1);
}

assert.equal(generator.getPokemonPullWeight({ id: "zaciancrowned", tier: "Uber", usageModifier: 1 }), 0.45);
assert.equal(generator.getPokemonPullWeight({ id: "kyogreprimal", tier: "Uber", usageModifier: 0.85 }), 0.3825);
assert.equal(generator.getRarityCategory({ id: "zaciancrowned", sourceTier: "AG", tier: "Uber" }).multiplier, 0.1);
assert.equal(generator.getRarityCategory({ id: "kyogre", tier: "Uber" }).multiplier, 1);
generator.RARE_OU_POKEMON.add("example");
assert.equal(generator.getPokemonPullWeight({ id: "example", tier: "OU", usageModifier: 1 }), 0.70);
assert.equal(generator.getPokemonPullWeight({ id: "example", tier: "UU", usageModifier: 1 }), 1);
generator.RARE_OU_POKEMON.delete("example");
for (let gen = 1; gen <= 4; gen++) {
    const urls = generator.getPokemonSpriteUrls("Mewtwo", gen);
    assert.ok(urls.every(url => url.includes(`/gen${gen}/`) && url.endsWith(".png")));
}
assert.match(generator.getPokemonSpriteUrls("Mewtwo", 5)[0], /gen5ani\/mewtwo\.gif$/);
assert.match(generator.getPokemonSpriteUrls("Mewtwo", 9)[0], /sprites\/ani\/mewtwo\.gif$/);
for (const [name, slug] of [["Greninja","greninja"],["Greninja-Ash","greninja-ash"],["Greninja-Mega","greninja-mega"]]) {
    assert.equal(generator.getPokemonSpriteUrls(name, 9)[0], `https://play.pokemonshowdown.com/sprites/ani/${slug}.gif`);
}
assert.ok(generator.getPokemonSpriteUrls("Greninja-Bond", 9).includes("https://play.pokemonshowdown.com/sprites/ani/greninja.gif"));
assert.equal(generator.getFinalToneDelay("Uber") - generator.getFinalToneDelay("OU"), 250);
assert.equal(generator.getFinalToneDelay("UU"), 650);

// Every tier uses actual slot chance and the same probability scale.
for (const tier of tiers) {
    for (const [pullProbability, label, className] of [
        [0.00001, "Ultra Rare", "rarity-ultra-rare"],
        [0.00009999, "Ultra Rare", "rarity-ultra-rare"],
        [0.0001, "Very Rare", "rarity-very-rare"],
        [0.00099999, "Very Rare", "rarity-very-rare"],
        [0.001, "Rare", "rarity-rare"],
        [0.00999999, "Rare", "rarity-rare"],
        [0.01, "Uncommon", "rarity-uncommon"],
        [0.04999999, "Uncommon", "rarity-uncommon"],
        [0.05, "Common", "rarity-common"],
        [1, "Common", "rarity-common"]
    ]) {
        const rarity = generator.getRarityDetails({ tier, pullProbability });
        assert.equal(rarity.probability, pullProbability);
        assert.equal(rarity.label, label);
        assert.equal(rarity.className, className);
    }
    for (const pullProbability of [undefined, null, NaN, Infinity, 0, -1, 2]) {
        assert.equal(generator.getRarityDetails({ tier, pullProbability }), null);
    }
}
assert.equal(generator.getRarityDetails({ tier: "OU", upperPoolProbability: 1 / 392 }), null);
const exampleRarity = generator.getRarityDetails({ tier: "OU", pullProbability: 1 / 392, upperPoolProbability: 0.5 });
assert.equal(exampleRarity.displayText, "Rare · 0.26% Chance");
assert.equal(generator.getRarityDetails({ tier: "Uber", pullProbability: 0.00096552 }).displayText, "Very Rare · 0.097% Chance");
assert.equal(generator.getRarityDetails({ tier: "Uber", pullProbability: 0.00009999 }).displayText, "Ultra Rare · 0.009999% Chance");
assert.equal(generator.getRarityDetails({ tier: "OU", pullProbability: 0.00999999 }).displayText, "Rare · 0.999999% Chance");
assert.equal(generator.getRarityDetails({ tier: "OU", pullProbability: 0.04999999 }).displayText, "Uncommon · 4.999999% Chance");
assert.doesNotThrow(() => generator.getRarityDetails({ tier: "Uber", pullProbability: 1e-300 }));
assert.equal(generator.getRarityDetails({ tier: "Uber", pullProbability: 0.00001 }).chanceText, "0.0010% Chance");
assert.equal(generator.getRarityDetails({ tier: "Uber", pullProbability: 0.00000001 }).chanceText, "0.0000010% Chance");
assert.equal(generator.getRarityDetails({ id: "electrode", tier: "RU", pullProbability: 1 / 1763 }).displayText, "Very Rare · 0.06% Chance");
const zapdosRarity = generator.getRarityDetails({ id: "zapdos", tier: "OU", pullProbability: 1 / 234 });
assert.equal(zapdosRarity.label, "Rare");
assert.equal(zapdosRarity.chanceText, "0.43% Chance");
assert.equal(generator.getRarityDetails({ id: "volcarona", tier: "OU", pullProbability: 1 / 6 }).displayText, "Common · 16.67% Chance");
assert.equal(generator.getRarityDetails({ id: "xerneas", tier: "Uber", sourceTier: "AG", pullProbability: 1 / 296 }).displayText, "Rare · 0.34% Chance");
assert.equal(generator.getRarityDetails({ id: "zaciancrowned", tier: "Uber", pullProbability: 1 / 84 }).label, "Uncommon");

// Render the reported examples using the real card renderer, not a copy of it.
for (let index = 0; index < 3; index++) {
    const image = {};
    const classes = new Set();
    cards.push({ innerHTML: "", classes,
        classList: { add(...names) { names.forEach(name => classes.add(name)); }, remove(...names) { names.forEach(name => classes.delete(name)); } },
        querySelector(selector) { return selector === ".pokemon-sprite" ? image : { addEventListener() {} }; }
    });
}
generator.renderTeam([
    { id: "electrode", name: "Electrode", tier: "RU", generation: 9, pullProbability: 1 / 1763 },
    { id: "zapdos", name: "Zapdos", tier: "OU", generation: 9, pullProbability: 1 / 234 },
    { id: "kyogreprimal", name: "Kyogre-Primal", tier: "Uber", generation: 9, pullProbability: 1 / 500 }
]);
assert.ok(cards[0].innerHTML.includes("pokemon-pull-rarity rarity-very-rare"));
assert.ok(cards[1].innerHTML.includes("pokemon-pull-rarity rarity-rare"));
assert.ok(!cards[0].innerHTML.includes("1 in 1,763"));
assert.ok(cards[1].innerHTML.includes("Rare · 0.43% Chance"));
assert.ok(cards[2].innerHTML.includes("Feature Rare Uber"));
assert.ok(cards[2].innerHTML.includes("Rare · 0.20% Chance"));
assert.equal((cards[2].innerHTML.match(/Feature Rare Uber/g) || []).length, 1);
generator.renderTeam([
    { id: "xerneas", name: "Xerneas", tier: "Uber", sourceTier: "AG", generation: 9, pullProbability: 1 / 296 },
    { id: "volcarona", name: "Volcarona", tier: "OU", generation: 9, pullProbability: 1 / 6 },
    { id: "ribombee", name: "Ribombee", tier: "RU", generation: 9 }
]);
assert.ok(cards[0].classes.has("special-ag"));
assert.ok(cards[0].innerHTML.includes("Rare · 0.34% Chance"));
assert.ok(cards[1].innerHTML.includes("Common · 16.67% Chance"));
generator.renderTeam([
    { id: "ribombee", name: "Ribombee", tier: "RU", generation: 9 },
    { id: "ribombee", name: "Ribombee", tier: "RU", generation: 9 },
    { id: "ribombee", name: "Ribombee", tier: "RU", generation: 9 }
]);
assert.ok(!cards[0].classes.has("special-ag"));
assert.ok(!cards[1].classes.has("special-ou"));
assert.ok(!cards[0].innerHTML.includes("pokemon-pull-rarity"));
generator.renderTeam([{ id:"greninjabond", name:"Greninja-Bond", tier:"OU", generation:9, pullProbability:.001 }]);
assert.equal(element("results").dataset.count, 1);
assert.equal(cards[0].hidden, false);
assert.equal(cards[1].hidden, true);
assert.equal(cards[2].hidden, true);
assert.ok(cards[0].classes.has("special-ou"));
assert.ok(cards[0].innerHTML.includes("Rare OU"));
vm.runInContext('revealPokemonCards(0)', context);
assert.ok(cards[0].classes.has("card-reveal"));
assert.equal(vm.runInContext('cardRevealTimers.length', context), 0);
generator.renderTeam([
    { id:"greninjabond", name:"Greninja-Bond", tier:"OU", generation:9 },
    { id:"greninja", name:"Greninja", tier:"UU", generation:9 },
    { id:"greninjamega", name:"Greninja-Mega", tier:"UU", generation:9 }
]);
assert.equal(element("results").dataset.count, 3);
assert.ok(cards.every(card => !card.hidden));
assert.ok(!cards[2].classes.has("special-ou"));
cards.length = 0;

// Exact forms, all Arceus types, and generation-dependent tier colors.
assert.equal(generator.FEATURED_RARE_UBERS.size, 42);
assert.equal(generator.RARE_OU_POKEMON.size, 13);
for (const id of ["greninja","greninjaash","greninjabond","greninjamega"]) {
    assert.ok(generator.RARE_OU_POKEMON.has(id));
    assert.equal(generator.getPokemonPullWeight({id,tier:"OU",usageModifier:1}), .70);
}
for (const id of generator.FEATURED_RARE_UBERS) {
    assert.ok(Object.values(generator.datasets).some(pool => pool.some(p => p.id === id)), `Unknown featured form: ${id}`);
    assert.equal(generator.getSpecialPresentation({ id, tier: "Uber" }).color, "#DF00FF");
    assert.equal(generator.getPokemonPullWeight({ id, tier: "Uber", usageModifier: 1 }), 0.45);
}
for (const id of generator.RARE_OU_POKEMON) {
    assert.equal(generator.getSpecialPresentation({ id, tier: "OU" }).color, "#800020");
    assert.equal(generator.getPokemonPullWeight({ id, tier: "OU", usageModifier: 1 }), 0.70);
}
for (const id of ["kyogre", "groudon", "mewtwo", "rayquazamega", "garchompmega", "ogerponhearthflame"]) {
    assert.equal(generator.getSpecialPresentation({ id, tier: "Uber" }), null);
}
assert.equal(generator.getSpecialPresentation({ id: "garchomp", tier: "Uber" }).color, "#DF00FF");
assert.equal(generator.getSpecialPresentation({ id: "spectrier", tier: "OU" }).color, "#800020");
assert.equal(generator.getSpecialPresentation({ id: "garchomp", tier: "UU" }), null);
assert.deepEqual([...generator.getRevealTypes({ id: "volcarona" })], ["Bug", "Fire"]);
assert.deepEqual([...generator.getRevealTypes({ id: "garchomp" })], ["Dragon", "Ground"]);
// Rank and usage must come from the generated tier's ladder, not an OU/Uber
// export that happens to contain a lower-tier Pokémon.
const kyurem5 = generator.getRevealUsageDetails(generator.datasets.gen5.find(p => p.id === "kyurem"));
assert.equal(kyurem5.rankText, "Rank #74 · Gen5OU");
assert.equal(kyurem5.percentageText, "1.516% Usage · 2016-03");
const kyurem9 = generator.getRevealUsageDetails(generator.datasets.gen9.find(p => p.id === "kyurem"));
assert.equal(kyurem9.rankText, "Rank #12 · Gen9OU");
assert.equal(kyurem9.percentageText, "12.023% Usage · 2026-08");
for (const pool of ["nationaldex", "bananza"]) {
    const result = generator.getRevealUsageDetails({...generator.datasets[pool].find(p => p.id === "kyurem"), selectedPool: pool});
    assert.equal(result.rankText, kyurem9.rankText);
    assert.equal(result.percentageText, kyurem9.percentageText);
    assert.ok(result.description.startsWith("Best historical usage rank"));
}
const mismatch = generator.getRevealUsageDetails({id:"kyurem", generation:5, tier:"UU", usageSource:"gen5ou", usage:{recorded:true,rank:74,usagePct:1.51566}});
assert.equal(mismatch.rankText, kyurem9.rankText);
assert.equal(mismatch.percentageText, kyurem9.percentageText);
const yveltalFallback = generator.getRevealUsageDetails({id:"yveltal",generation:9,tier:"Uber",selectedPool:"nationaldex"});
assert.equal(yveltalFallback.rankText, "Rank #1 · Gen8Uber");
assert.equal(yveltalFallback.percentageText, "38.334% Usage · 2022-10");
const yveltal6 = generator.getRevealUsageDetails({id:"yveltal",generation:6,tier:"Uber"});
assert.equal(yveltal6.rankText, "Rank #6 · Gen6Uber");
assert.ok(!yveltal6.description.startsWith("Best historical"));
const noHistory = generator.getRevealUsageDetails({id:"yveltalmega",generation:9,tier:"Uber",selectedPool:"nationaldex"});
assert.ok(noHistory.rankText.startsWith("Usage unavailable"));
assert.ok(!noHistory.percentageText.includes("%"));
assert.equal(generator.getSpecialPresentation({id:"xerneas",tier:"Uber",sourceTier:"AG"}).color, "#ffe7a6");
assert.equal(generator.getSpecialPresentation({ id: "koraidon", tier: "Uber", sourceTier: "AG" }).className, "special-ag");
assert.equal(generator.getRarityCategory({ id: "arceus", tier: "Uber", sourceTier: "AG" }).multiplier, 0.1);
assert.equal(generator.getPreviewPokemon([{id:"mewtwo",tier:"Uber"},{id:"zacian",tier:"Uber"}]).id, "zacian");
assert.equal(generator.getPreviewPokemon([{id:"garchomp",tier:"OU"},{id:"mewtwo",tier:"Uber"}]).id, "mewtwo");

// Independently reconstruct the chance for each selected slot, including
// missing/exhausted tiers and the exact forms already excluded from this team.
function verifySlotProbabilities(team, pool, ceiling, mode) {
    const available = pool.filter(p => tiers.indexOf(p.tier) <= tiers.indexOf(ceiling));
    for (const pokemon of team) {
        const selection = generator.getTierSelectionData(available, pool, ceiling, mode);
        const tierTotal = selection.availableTiers.reduce((sum, tier) => sum + selection.tierWeights[tier], 0);
        const members = available.filter(p => p.tier === pokemon.tier);
        const speciesTotal = members.reduce((sum, p) => sum + generator.getPokemonPullWeight(p), 0);
        const expected = selection.tierWeights[pokemon.tier] / tierTotal * generator.getPokemonPullWeight(pokemon) / speciesTotal;
        assert.ok(Math.abs(pokemon.pullProbability - expected) < 1e-12);
        assert.ok(!Object.hasOwn(pokemon, "upperPoolProbability"));
        const badge = generator.getRarityDetails(pokemon);
        assert.equal(badge.probability, expected);
        assert.ok(badge.displayText.endsWith("% Chance"));
        available.splice(available.findIndex(p => p.id === pokemon.id), 1);
    }
}
function forceFirstPokemon(pool, id, mode, ceiling = "Uber") {
    const available = pool.filter(p => tiers.indexOf(p.tier) <= tiers.indexOf(ceiling));
    const target = available.find(p => p.id === id);
    assert.ok(target, id);
    const selection = generator.getTierSelectionData(available, pool, ceiling, mode);
    const tierTotal = selection.availableTiers.reduce((sum, tier) => sum + selection.tierWeights[tier], 0);
    const earlierTiers = selection.availableTiers.slice(0, selection.availableTiers.indexOf(target.tier));
    const tierRoll = (earlierTiers.reduce((sum, tier) => sum + selection.tierWeights[tier], 0) + selection.tierWeights[target.tier] / 2) / tierTotal;
    const members = available.filter(p => p.tier === target.tier);
    const weights = members.map(p => generator.getPokemonPullWeight(p));
    const index = members.findIndex(p => p.id === id);
    const speciesRoll = (weights.slice(0, index).reduce((sum, w) => sum + w, 0) + weights[index] / 2) / weights.reduce((sum, w) => sum + w, 0);
    const originalRandom = seededMath.random;
    let calls = 0;
    seededMath.random = () => calls++ === 0 ? tierRoll : (calls === 2 ? speciesRoll : originalRandom());
    let team;
    try { team = generator.generateTeam(pool, ceiling, mode); }
    finally { seededMath.random = originalRandom; }
    assert.equal(team[0].id, id);
    verifySlotProbabilities(team, pool, ceiling, mode);
    return team[0];
}
const mewtwoChances = ["gen1", "nationaldex", "bananza"].map(pool =>
    forceFirstPokemon(generator.datasets[pool], "mewtwo", "++").pullProbability);
assert.equal(new Set(mewtwoChances).size, 3);
const uuExample = generator.datasets.gen9.find(p => p.tier === "UU").id;
const rebalancedOU = forceFirstPokemon(generator.datasets.gen9, "kyurem", "++");
const rebalancedUU = forceFirstPokemon(generator.datasets.gen9, uuExample, "++");
const revisedProfile = generator.tierOddsProfiles["++"];
const savedOU = revisedProfile.OU, savedUU = revisedProfile.UU;
let previousOU, previousUU;
try {
    revisedProfile.OU = 38; revisedProfile.UU = 25;
    previousOU = forceFirstPokemon(generator.datasets.gen9, "kyurem", "++");
    previousUU = forceFirstPokemon(generator.datasets.gen9, uuExample, "++");
} finally { revisedProfile.OU = savedOU; revisedProfile.UU = savedUU; }
assert.ok(rebalancedOU.pullProbability < previousOU.pullProbability);
assert.ok(rebalancedUU.pullProbability > previousUU.pullProbability);
assert.equal(generator.getRarityDetails(rebalancedUU).probability, rebalancedUU.pullProbability);
// Compare actual generated slot chances with the previous category weights.
context.currentRarityFunction = vm.runInContext('getRarityCategory', context);
for (const id of ["kyurem", "zacian"]) {
    const revised = forceFirstPokemon(generator.datasets.nationaldex, id, "++");
    let previous;
    try {
        vm.runInContext(`getRarityCategory = pokemon => {
            const result = currentRarityFunction(pokemon);
            if (result.multiplier === .70) result.multiplier = .75;
            if (result.multiplier === .45) result.multiplier = .50;
            return result;
        };`, context);
        previous = forceFirstPokemon(generator.datasets.nationaldex, id, "++");
    } finally { vm.runInContext('getRarityCategory = currentRarityFunction;', context); }
    assert.ok(revised.pullProbability < previous.pullProbability);
    assert.equal(generator.getRarityDetails(revised).probability, revised.pullProbability);
}
console.log("Mewtwo actual slot percentages (Gen 1 / National Dex / Bananza, Uber++):", mewtwoChances.map(p => (p * 100).toFixed(6) + "%").join(" / "));
// Ordinary, featured OU/Uber, and AG probabilities follow their tier weights.
for (const id of ["mewtwo", "zacian", "dragapult", "koraidon"]) {
    const pool = generator.datasets.bananza;
    const pulled = modes.map(mode => forceFirstPokemon(pool, id, mode));
    const tier = id === "dragapult" ? "OU" : "Uber";
    for (let i = 1; i < pulled.length; i++) {
        const direction = Math.sign(generator.bananzaOddsProfiles[modes[i]][tier] - generator.bananzaOddsProfiles[modes[i - 1]][tier]);
        assert.ok((pulled[i].pullProbability - pulled[i - 1].pullProbability) * direction > 0);
        const rarityOrder = ["Common", "Uncommon", "Rare", "Very Rare", "Ultra Rare"];
        const currentRarity = rarityOrder.indexOf(generator.getRarityDetails(pulled[i]).label);
        const previousRarity = rarityOrder.indexOf(generator.getRarityDetails(pulled[i - 1]).label);
        assert.ok((currentRarity - previousRarity) * direction <= 0);
    }
}
const visualScale = modes.map(mode => generator.getRarityDetails(forceFirstPokemon(generator.datasets.gen1, "mewtwo", mode)));
assert.equal(visualScale[0].label, "Rare");
assert.equal(visualScale.at(-1).label, "Uncommon");
assert.notEqual(visualScale[0].className, visualScale.at(-1).className);

// Type filtering uses each exact form's modern typing, including either dual type.
vm.runInContext('globalThis.details = POKEMON_DETAILS_DATA;', context);
for (const type of types) {
    const pool = generator.getActivePokemonPool("bananza", type);
    assert.ok(pool.length >= 6, `Too few ${type} Pokemon`);
    assert.ok(pool.every(p => context.details[p.id].modern.types.includes(type)));
    for (const mode of ["--", "-", "=", "+", "++"]) {
        const team = generator.generateTeam(pool, "Uber", mode);
        assert.equal(new Set(team.map(p => p.id)).size, 6);
        assert.ok(team.every(p => context.details[p.id].modern.types.includes(type)));
        verifySlotProbabilities(team, pool, "Uber", mode);
    }
}
assert.ok(generator.getActivePokemonPool("bananza", "Bug").some(p => p.id === "volcarona"));
assert.ok(generator.getActivePokemonPool("bananza", "Fire").some(p => p.id === "volcarona"));
assert.ok(generator.getActivePokemonPool("bananza", "Steel").some(p => p.id === "zaciancrowned"));
assert.ok(!generator.getActivePokemonPool("bananza", "Steel").some(p => p.id === "zacian"));
assert.ok(generator.getActivePokemonPool("bananza", "Psychic").some(p => p.id === "mewtwo"));
assert.equal(generator.getActivePokemonPool("gen9", "Bug"), generator.datasets.gen9);
element("pool-select").value = "bananza";
function checkTier(value) {
    const target = tierBoxes.find(box => box.value === value);
    target.checked = true;
    changeTier({target});
}
checkTier("OU");
assert.equal(generator.simulateTeams(20).tierCounts.OU, 120);
checkTier("UU");
const mixed = generator.simulateTeams(100);
assert.equal(mixed.tierCounts.OU + mixed.tierCounts.UU, 600);
assert.ok(mixed.tierCounts.OU > 0 && mixed.tierCounts.UU > 0);
checkTier("All");
checkTier("AG");
assert.equal(element("generate-button").disabled, true);
assert.throws(() => generator.simulateTeams(1), /Too few/);
element("bananza-count-select").value = "5";
generator.updateTierAvailability();
assert.equal(element("generate-button").disabled, false);
assert.equal(generator.simulateTeams(1).tierCounts.Uber, 5);
element("bananza-count-select").value = "6";
checkTier("All");
const bugCheckbox = typeCheckboxes.find(box => box.value === "Bug");
const fireCheckbox = typeCheckboxes.find(box => box.value === "Fire");
const allCheckbox = typeCheckboxes[0];
bugCheckbox.checked = true;
generator.handleTypeSelectionChange({target:bugCheckbox});
assert.equal(allCheckbox.checked, false);
assert.equal(element("type-pool-summary").textContent, "Bug");
fireCheckbox.checked = true;
generator.handleTypeSelectionChange({target:fireCheckbox});
assert.equal(element("type-pool-summary").textContent, "Bug, Fire");
assert.equal(Array.from(generator.getSelectedTypes()).join(","), "Bug,Fire");
const combinedPool = generator.getActivePokemonPool("bananza", generator.getSelectedTypes());
const bugPool = generator.getActivePokemonPool("bananza", "Bug");
const firePool = generator.getActivePokemonPool("bananza", "Fire");
assert.equal(combinedPool.length, new Set([...bugPool, ...firePool]).size);
assert.ok(combinedPool.length > bugPool.length && combinedPool.length > firePool.length);
assert.equal(combinedPool.filter(p => p.id === "volcarona").length, 1);
assert.ok(combinedPool.every(p => context.details[p.id].modern.types.some(type => ["Bug", "Fire"].includes(type))));
checkTier("OU");
const filtered = vm.runInContext('getCurrentFilters("bananza").pokemonPool', context);
assert.deepEqual(filtered, combinedPool.filter(p => p.tier === "OU"));
assert.equal(generator.simulateTeams(5).tierCounts.OU, 30);
checkTier("All");
const multiTeam = generator.generateTeam(combinedPool, "Uber", "=", 6);
verifySlotProbabilities(multiTeam, combinedPool, "Uber", "=");
bugCheckbox.checked = false;
generator.handleTypeSelectionChange({target:bugCheckbox});
assert.equal(element("type-pool-summary").textContent, "Fire");
fireCheckbox.checked = false;
generator.handleTypeSelectionChange({target:fireCheckbox});
assert.equal(allCheckbox.checked, true);
assert.equal(element("type-pool-summary").textContent, "All types");
bugCheckbox.checked = true;
generator.handleTypeSelectionChange({target:bugCheckbox});
allCheckbox.checked = true;
generator.handleTypeSelectionChange({target:allCheckbox});
assert.equal(bugCheckbox.checked, false);
assert.equal(generator.getActivePokemonPool("bananza", generator.getSelectedTypes()).length, generator.datasets.bananza.length);
element("pool-select").value = "bananza";
bugCheckbox.checked = true;
generator.handleTypeSelectionChange({target:bugCheckbox});
generator.updateTierAvailability();
assert.equal(element("type-pool-setting").hidden, false);
assert.equal(element("bananza-count-setting").hidden, false);
for (let count = 1; count <= 6; count++) {
    element("bananza-count-select").value = String(count);
    assert.equal(generator.getSelectedTeamSize(), count);
    const pool = generator.getActivePokemonPool("bananza", "Bug");
    const team = generator.generateTeam(pool, "Uber", "=", count);
    assert.equal(team.length, count);
    assert.equal(new Set(team.map(p => p.id)).size, count);
    verifySlotProbabilities(team, pool, "Uber", "=");
    generator.updateTierAvailability();
    assert.equal(element("generate-button").disabled, false);
}
assert.throws(() => generator.generateTeam(generator.datasets.bananza, "Uber", "=", 0), /Pokémon count/);
element("bananza-count-select").value = "1";
const oneSimulation = generator.simulateTeams(10);
assert.equal(oneSimulation.teamSize, 1);
assert.equal(oneSimulation.totalPokemon, 10);
element("bananza-count-select").value = "6";
context.checkSimulationPool = pool => assert.ok(pool.every(p => context.details[p.id].modern.types.includes("Bug")));
vm.runInContext('const originalGenerateForTypeTest = generateTeam; generateTeam = (...args) => { checkSimulationPool(args[0]); return originalGenerateForTypeTest(...args); }; globalThis.generator.simulateTeams = simulateTeams;', context);
const typeSimulation = generator.simulateTeams(10);
vm.runInContext('generateTeam = originalGenerateForTypeTest;', context);
assert.equal(typeSimulation.selectedType, "Bug");
assert.equal(Array.from(typeSimulation.selectedTypes).join(","), "Bug");
assert.equal(typeSimulation.totalPokemon, 60);
fireCheckbox.checked = true;
generator.handleTypeSelectionChange({target:fireCheckbox});
context.checkSimulationPool = pool => assert.ok(pool.some(p => context.details[p.id].modern.types.includes("Fire")) && pool.some(p => context.details[p.id].modern.types.includes("Bug")));
vm.runInContext('generateTeam = (...args) => { checkSimulationPool(args[0]); return originalGenerateForTypeTest(...args); }; globalThis.generator.simulateTeams = simulateTeams;', context);
const multiSimulation = generator.simulateTeams(10);
vm.runInContext('generateTeam = originalGenerateForTypeTest;', context);
assert.equal(Array.from(multiSimulation.selectedTypes).join(","), "Bug,Fire");
assert.equal(multiSimulation.selectedType, "Bug, Fire");
element("pool-select").value = "gen9";
generator.updateTierAvailability();
assert.equal(element("type-pool-setting").hidden, true);
assert.equal(element("bananza-count-setting").hidden, true);
element("bananza-count-select").value = "1";
assert.equal(generator.getSelectedTeamSize(), 6);
element("bananza-count-select").value = "6";
for (const p of [{id:"garchomp",tier:"OU"},{id:"mewtwo",tier:"Uber"},{id:"zacian",tier:"Uber"},{id:"ag",sourceTier:"AG",tier:"Uber"}]) {
    assert.equal(generator.shouldPlayRevealAudio(p), true);
}
assert.equal(generator.shouldPlayRevealAudio({id:"zapdos",tier:"OU"}), false);
assert.equal(generator.shouldPlayRevealAudio({id:"volcarona",tier:"UU"}), false);

// All selectable ceilings and modes must yield six eligible, distinct Pokemon.
for (const [poolName, pool] of Object.entries(generator.datasets)) {
    for (const ceiling of tiers) {
        if (poolName === "bananza" && ceiling !== "Uber") continue;
        if (poolName === "championsou" && ceiling === "Uber") continue;
        const eligible = pool.filter(pokemon => tiers.indexOf(pokemon.tier) <= tiers.indexOf(ceiling));
        if (eligible.length < 6) continue;
        for (const mode of modes) {
            const team = generator.generateTeam(pool, ceiling, mode);
            assert.equal(team.length, 6);
            assert.equal(new Set(team.map(pokemon => pokemon.id)).size, 6);
            verifySlotProbabilities(team, pool, ceiling, mode);
            for (const pokemon of team) {
                assert.ok(tiers.indexOf(pokemon.tier) <= tiers.indexOf(ceiling));
                assert.ok(pokemon.pullProbability > 0 && pokemon.pullProbability <= 1);
            }
        }
    }
}

// Force an AG pull and independently verify its exact first-slot probability.
const random = seededMath.random;
let calls = 0;
seededMath.random = () => calls++ % 2 === 0 ? 0.999999 : 0;
const bananza = generator.datasets.bananza;
const weightedUberTotal = bananza.filter(pokemon => pokemon.tier === "Uber")
    .reduce((sum, pokemon) => sum + generator.getPokemonPullWeight(pokemon), 0);
const forcedTeam = generator.generateTeam(bananza, "Uber", "++");
assert.equal(forcedTeam[0].sourceTier, "AG");
assert.ok(Math.abs(forcedTeam[0].pullProbability - 0.10 * 0.10 / weightedUberTotal) < 1e-12);
assert.equal(new Set(forcedTeam.map(pokemon => pokemon.id)).size, 6);
seededMath.random = random;

element("pool-select").value = "bananza";
element("tier-select").value = "RU";
generator.updateTierAvailability();
assert.equal(element("maximum-tier-setting").hidden, true);
assert.equal(element("tier-select").value, "Uber");
element("pool-select").value = "gen9";
generator.updateTierAvailability();
assert.equal(element("maximum-tier-setting").hidden, false);

console.log("PASS: profiles, OU/Uber usage weights, equal lower-tier weights, all pools/ceilings/modes, duplicate prevention, exact AG probability, Bananza ceiling handling, screenshot rarity regression, card labels, and Uber chime delay.");

if (process.argv.includes("--simulate")) {
    const result = generator.simulateTeams(100000);
    assert.equal(result.totalPokemon, 600000);
    const percentages = {};
    for (const tier of tiers) {
        percentages[tier] = result.tierCounts[tier] / result.totalPokemon * 100;
        assert.ok(Math.abs(percentages[tier] - strongest[tier]) < 0.3,
            `${tier}: simulated ${percentages[tier]}, target ${strongest[tier]}`);
    }
    assert.ok(percentages.Uber >= 5 && percentages.Uber <= 8);
    assert.ok(percentages.OU > percentages.UU);
    assert.ok(percentages.PU + percentages.ZU < 3.3);
    console.log(JSON.stringify({
        pool: result.selectedPool,
        maximumTier: result.selectedTier,
        odds: result.selectedOdds,
        teams: result.numberOfTeams,
        pokemon: result.totalPokemon,
        percentages,
        teamsWithUberPercentage: result.teamsWithUberPercentage
    }, null, 2));
}

if (process.argv.includes("--simulate-bananza")) {
    element("pool-select").value = "bananza";
    allCheckbox.checked = true;
    generator.handleTypeSelectionChange({target:allCheckbox});
    element("bananza-count-select").value = "6";
    for (const mode of modes) {
        element("odds-select").value = mode;
        const result = generator.simulateTeams(100000);
        assert.equal(result.totalPokemon, 600000);
        for (const [tier, target] of Object.entries(bananzaTargets[mode])) {
            const observed = result.tierCounts[tier] / result.totalPokemon * 100;
            assert.ok(Math.abs(observed - target) < .35, `${mode} ${tier}: ${observed.toFixed(2)}% vs ${target}%`);
        }
        for (const tier of ["ZU","PU","NU"]) assert.equal(result.tierCounts[tier], 0);
        console.log(`Bananza ${mode}: ` + Object.keys(bananzaTargets[mode]).map(tier =>
            `${tier} ${(result.tierCounts[tier] / result.totalPokemon * 100).toFixed(2)}%`).join(" / "));
    }
}

// Exercise the full reveal lifecycle in both motion modes, including transitions
// from a featured pull to an ordinary one. No browser or audio hardware needed.
(async () => {
    const overlay = element("reveal-overlay");
    let classes = new Set();
    Object.defineProperty(overlay, "className", {
        get: () => [...classes].join(" "),
        set: value => { classes = new Set(value.split(/\s+/)); }
    });
    overlay.classList = { add: (...values) => values.forEach(value => classes.add(value)), remove: (...values) => values.forEach(value => classes.delete(value)) };
    const properties = {};
    overlay.style.setProperty = (name, value) => { properties[name] = value; };
    context.window = { matchMedia: () => ({ matches: context.reducedMotion }) };
    context.revealSnapshots = [];
    context.oscillatorFrequencies = [];
    context.sampleStarts = 0;
    context.audioPhases = [];
    context.gainValues = [];
    context.sleepDurations = [];
    context.takeSnapshot = () => context.revealSnapshots.push({
        classes: overlay.className, color: properties["--reveal-color"],
        label: element("reveal-special-label").textContent,
        typeText: element("reveal-type-text").textContent
    });
    vm.runInContext(`
        sleep = async (duration) => sleepDurations.push(duration);
        waitForContinue = async () => takeSnapshot();
        prepareAudio = () => {};
        revealExplosionBufferPromise = Promise.resolve({ legacy: true });
        Object.values(pokemonCryNames).forEach(name => revealCryBuffers.set("https://play.pokemonshowdown.com/audio/cries/" + name + ".mp3", Promise.resolve({duration: 2})));
        audioContext = {
            state: "running", currentTime: 0, sampleRate: 48000, destination: {},
            createBuffer(channels, length, rate) { const data = Array.from({length:channels}, () => new Float32Array(length)); return { duration: length / rate, getChannelData(channel) { return data[channel]; } }; },
            createConvolver() { return { connect() {}, disconnect() {} }; },
            createBufferSource() { return { connect() {}, start() { sampleStarts++; audioPhases.push(document.getElementById("reveal-overlay").className); }, stop() {}, disconnect() {} }; },
            createOscillator() { return { frequency: { setValueAtTime(value) { oscillatorFrequencies.push(value); } }, connect() {}, start() {}, stop() {}, disconnect() {} }; },
            createGain() { return { gain: { setValueAtTime(value) { gainValues.push(value); }, exponentialRampToValueAtTime() {} }, connect() {}, disconnect() {} }; }
        };
    `, context);
    for (const reduced of [false, true]) {
        context.reducedMotion = reduced;
        for (const [id, tier, color, label, notes, sourceTier] of [
            ["zaciancrowned", "Uber", "#DF00FF", "Feature Rare Uber", 4],
            ["garchomp", "OU", "#800020", "Rare OU", 4],
            ["koraidon", "Uber", "#ffe7a6", "Anything Goes", 4, "AG"],
            ["mewtwo", "Uber", null, "", 4],
            ["zapdos", "OU", null, "", 6],
            ["ribombee", "RU", null, "", 6]
        ]) {
            context.oscillatorFrequencies.length = 0;
            context.sampleStarts = 0;
            context.audioPhases = [];
            context.sleepDurations = [];
            context.preview = { id, name: id, generation: 9, tier, sourceTier, pullProbability: 0.00001 };
            await vm.runInContext('playRevealSequence(preview.tier, preview)', context);
            const snapshot = context.revealSnapshots.at(-1);
            assert.equal(snapshot.label, label);
            assert.ok(snapshot.classes.includes("rarity-ultra-rare"));
            assert.equal(element("reveal-pull-chance").className, "reveal-pull-chance rarity-ultra-rare");
            const shouldHaveEffect = generator.shouldPlayRevealAudio(context.preview);
            assert.equal(snapshot.typeText, shouldHaveEffect ? generator.getRevealTypes(context.preview).join(" ◆ ") : "");
            if (shouldHaveEffect) assert.ok(snapshot.classes.includes("rare-reveal"));
            assert.equal(snapshot.classes.includes("rift-reveal"), label === "Rare OU");
            assert.equal(snapshot.classes.includes("stardust-reveal"), tier === "Uber");
            if (color) assert.equal(snapshot.color, color);
            else assert.ok(!snapshot.classes.includes('special-'));
            assert.equal(overlay.className, 'reveal-overlay');
            assert.equal(element("reveal-hologram").src, undefined);
            assert.equal(element("reveal-preview-sprite").onload, null);
            assert.equal(element("reveal-usage-rank").textContent, "");
            assert.equal(element("reveal-usage-percentage").textContent, "");
            assert.equal(context.oscillatorFrequencies.length, reduced ? 0 : notes);
            assert.equal(context.sampleStarts, !reduced && generator.shouldPlayRevealAudio(context.preview) ? 2 : 0);
            if (!reduced) assert.equal(context.sleepDurations[3], shouldHaveEffect ? 1200 : 360);
            if (!reduced && shouldHaveEffect) {
                assert.deepEqual(context.oscillatorFrequencies, [185,370,235,470]);
                assert.equal(context.audioPhases.length, 2);
                assert.ok(!context.audioPhases[0].includes("rarity-revealed") && !context.audioPhases[0].includes("pokemon-revealed"));
                assert.ok(context.audioPhases[1].includes("pokemon-revealed"));
                assert.ok(context.gainValues.some(value => Math.abs(value - .55 * Math.pow(10, -11 / 20)) < 1e-10));
                assert.ok(context.gainValues.some(value => Math.abs(value - .10 * Math.pow(10, -11 / 20)) < 1e-10));
                assert.ok(context.gainValues.some(value => Math.abs(value - .55 * Math.pow(10, 1 / 20)) < 1e-10));
                assert.equal(vm.runInContext('revealReverbBuffer.duration', context), .32);
            }
        }
    }
    // A late download must not start after the user has continued.
    context.sampleStarts = 0;
    context.audioPhases = [];
    const revealPhases = [];
    const previousSleep = vm.runInContext('sleep', context);
    context.capturePhase = () => {
        if (overlay.classList && overlay.className.includes("rarity-revealed")) {
            revealPhases.push({ classes: overlay.className, sprite: element("reveal-preview-sprite").src,
                hologram: element("reveal-hologram").src });
        }
    };
    context.reducedMotion = false;
    vm.runInContext('sleep = async () => capturePhase();', context);
    context.preview = { id: "garchomp", name: "Garchomp", tier: "OU", generation: 4, pullProbability: .002 };
    await vm.runInContext('playRevealSequence("OU", preview)', context);
    assert.ok(revealPhases.some(phase => phase.classes.includes("rift-reveal") && !phase.classes.includes("pokemon-revealed")));
    assert.ok(revealPhases.some(phase => phase.classes.includes("rift-reveal") && phase.classes.includes("pokemon-revealed")));
    for (const phase of revealPhases) assert.equal(phase.hologram, phase.sprite);
    assert.match(revealPhases[0].sprite, /sprites\/gen4\/garchomp\.png$/);
    context.sleep = previousSleep;

    context.sampleStarts = 0;
    vm.runInContext('revealCryBuffers.set(getRevealAudioPath({tier:"Uber",id:"mewtwo"}), new Promise(resolve => { globalThis.finishAudioLoad = resolve; }));', context);
    const delayedPlayback = vm.runInContext('playRevealAudio({tier:"Uber",id:"mewtwo"})', context);
    vm.runInContext('stopRevealAudio(); finishAudioLoad({});', context);
    await delayedPlayback;
    assert.equal(context.sampleStarts, 0);
    vm.runInContext('revealCryBuffers.set(getRevealAudioPath({tier:"OU",id:"volcarona"}), new Promise(resolve => { globalThis.finishOUAudioLoad = resolve; }));', context);
    const delayedOUPlayback = vm.runInContext('playRevealAudio({tier:"OU",id:"volcarona"})', context);
    vm.runInContext('stopRevealAudio(); finishOUAudioLoad({});', context);
    await delayedOUPlayback;
    assert.equal(context.sampleStarts, 0);
    // Missing cry keeps the third tone; the old sound still plays on full reveal.
    context.oscillatorFrequencies.length = 0;
    context.sampleStarts = 0;
    context.audioPhases = [];
    vm.runInContext('revealCryBuffers.set(getRevealAudioPath({tier:"Uber",id:"mewtwo"}), Promise.resolve(null));', context);
    context.preview = {id:"mewtwo",name:"Mewtwo",tier:"Uber",generation:9};
    context.sleepDurations = [];
    await vm.runInContext('playRevealSequence("Uber", preview)', context);
    assert.deepEqual(context.oscillatorFrequencies, [185,370,235,470,300,600]);
    assert.equal(context.sleepDurations[3], 360);
    assert.equal(context.sampleStarts, 1);
    assert.ok(context.audioPhases[0].includes("pokemon-revealed"));
    const impulse = vm.runInContext('revealReverbBuffer.getChannelData(0)', context);
    assert.ok(impulse.some(value => value !== 0));
    assert.ok(Math.abs(impulse.at(-1)) < 1e-9);

    // A slow preload may finish later, but its timed-out playback stays silent.
    context.sampleStarts = 0;
    vm.runInContext('revealCryBuffers.set(getRevealAudioPath({tier:"Uber",id:"mewtwo"}), new Promise(resolve => { globalThis.finishSlowCry = resolve; }));', context);
    assert.equal(await vm.runInContext('playRevealAudio({tier:"Uber",id:"mewtwo"})', context), false);
    vm.runInContext('finishSlowCry({});', context);
    await Promise.resolve();
    assert.equal(context.sampleStarts, 0);

    // Preloads share a decoded buffer; failed HTTP responses remain retryable.
    let downloads = 0, failDownload = false;
    context.fetch = async () => { downloads++; return {ok:!failDownload, arrayBuffer:async () => new ArrayBuffer(8)}; };
    context.audioContext = vm.runInContext('audioContext', context);
    context.audioContext.decodeAudioData = async () => ({decoded:true});
    vm.runInContext('revealCryBuffers.delete(getRevealAudioPath({tier:"OU",id:"volcarona"}));', context);
    const firstLoad = vm.runInContext('loadRevealAudio({tier:"OU",id:"volcarona"})', context);
    const sharedLoad = vm.runInContext('loadRevealAudio({tier:"OU",id:"volcarona"})', context);
    assert.equal(firstLoad, sharedLoad);
    assert.equal((await firstLoad).decoded, true);
    assert.equal(downloads, 1);
    vm.runInContext('revealCryBuffers.delete(getRevealAudioPath({tier:"OU",id:"volcarona"}));', context);
    failDownload = true;
    assert.equal(await vm.runInContext('loadRevealAudio({tier:"OU",id:"volcarona"})', context), null);
    failDownload = false;
    assert.equal((await vm.runInContext('loadRevealAudio({tier:"OU",id:"volcarona"})', context)).decoded, true);
    assert.equal(downloads, 3);
    // Showdown media remains playable when a browser rejects cross-origin fetch.
    const mediaEvents = [];
    const mediaPhases = [];
    context.Audio = class {
        constructor(url) { this.url = url; this.paused = true; this.currentTime = 0;
            this.duration = url.includes('magearna.mp3') ? 1.5 : 2; }
        load() { mediaEvents.push('preload'); }
        play() { this.paused = false; mediaEvents.push('play:' + this.url); mediaPhases.push({url:this.url,phase:overlay.className}); return Promise.resolve(); }
        pause() { this.paused = true; mediaEvents.push('pause'); }
    };
    context.fetch = async () => { throw new TypeError('Cross-origin request blocked'); };
    vm.runInContext('revealCryBuffers.delete(getRevealAudioPath({tier:"OU",id:"volcarona"}));', context);
    context.preview = {id:'volcarona',name:'Volcarona',tier:'OU',generation:9};
    context.oscillatorFrequencies.length = 0;
    context.sampleStarts = 0;
    context.sleepDurations = [];
    vm.runInContext('revealExplosionBufferPromise = Promise.resolve({legacy:true})', context);
    await vm.runInContext('playRevealSequence("OU", preview)', context);
    assert.equal(context.sleepDurations[3], 1200);
    assert.ok(mediaEvents.includes('play:https://play.pokemonshowdown.com/audio/cries/volcarona.mp3'));
    assert.ok(mediaEvents.includes('play:audio/rare-reveal.wav'));
    assert.ok(mediaPhases.find(event => event.url === 'audio/rare-reveal.wav').phase.includes('pokemon-revealed'));
    assert.ok(Math.abs(vm.runInContext('revealCryMedia.get(getRevealAudioPath(preview)).volume', context) - .55 * Math.pow(10, -11 / 20)) < 1e-10);
    assert.ok(Math.abs(vm.runInContext('revealExplosionMedia.volume', context) - .55 * Math.pow(10, 1 / 20)) < 1e-10);
    assert.deepEqual(context.oscillatorFrequencies, [185,370,235,470]);
    assert.equal(context.sampleStarts, 0); // Both assets play directly when fetch is blocked.
    assert.ok(mediaEvents.includes('pause'));
    for (const [id, duration, expectedDelay] of [['gougingfire',2,1200],['magearna',1.5,700]]) {
        context.preview = {id,name:id,tier:'Uber',generation:9};
        vm.runInContext('revealCryBuffers.delete(getRevealAudioPath(preview))', context);
        context.sleepDurations = [];
        await vm.runInContext('playRevealSequence("Uber", preview)', context);
        assert.equal(context.sleepDurations[3], expectedDelay, `${id}: reveal 0.8 seconds before the cry ends`);
        assert.ok(mediaEvents.includes(`play:https://play.pokemonshowdown.com/audio/cries/${id}.mp3`));
    }
    // If metadata arrives after playback starts, use the remaining playback time.
    const listeners = new Map();
    context.lateMedia = {
        duration: NaN, currentTime: .2, ended: false, error: null,
        addEventListener(event, fn) { listeners.set(event, fn); },
        removeEventListener(event) { listeners.delete(event); }
    };
    const delayedMetadata = vm.runInContext('waitForCrySilhouette({media:lateMedia})', context);
    context.lateMedia.duration = 1.5;
    listeners.get('durationchange')();
    await delayedMetadata;
    assert.equal(context.sleepDurations.at(-1), 500);
    assert.equal(listeners.size, 0);
    context.shortMedia = {duration:.3,currentTime:0};
    await vm.runInContext('waitForCrySilhouette({media:shortMedia})', context);
    assert.equal(context.sleepDurations.at(-1), 0);
    // If local media playback is rejected, the decoded WAV still gets a turn.
    context.Audio = class { constructor() { this.paused = true; } load() {} play() { return Promise.reject(new Error('Media blocked')); } pause() {} };
    vm.runInContext('revealExplosionMedia = null; revealExplosionBufferPromise = Promise.resolve({legacy:true})', context);
    context.sampleStarts = 0;
    assert.equal(await vm.runInContext('playRevealExplosionAudio({tier:"Uber",id:"mewtwo"})', context), true);
    assert.equal(context.sampleStarts, 1);
    vm.runInContext('stopRevealAudio()', context);
    console.log('PASS: curated reveal colors, normal/reduced-motion lifecycle, state reset, third-tone cry timing, reverb, and cancellation.');
})().catch(error => { console.error(error); process.exitCode = 1; });
