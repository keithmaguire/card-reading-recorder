import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

import { generate } from "./practice-generator.js";

const referenceSource = readFileSync(new URL(
  "../openspec/changes/practice-query/reference/divination-text-generator.js", import.meta.url,
), "utf8");
// Expose internals only inside the test's private reference VM, not production.
const context = vm.createContext({});
vm.runInContext(referenceSource.replace(
  "const API = {generate};",
  "const API = {generate, generateCharacter, generateQuestion, questionBank, characterBank};",
), context);
const reference = context.DivinationGenerator;
const categories = Object.keys(reference.questionBank);
const plain = (value) => JSON.parse(JSON.stringify(value));

function seeded(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function introducedReference(rng) {
  let pronoun;
  const result = plain(reference.generate({ rng: () => {
    const value = rng();
    pronoun ??= reference.characterBank.presentation[Math.floor(value * 2)].pronoun;
    return value;
  } }));
  return { ...result, question: `${pronoun} asks: ${result.question}` };
}

function assertComplete(result) {
  assert.deepEqual(Object.keys(result).sort(), ["description", "question"]);
  for (const text of Object.values(result)) {
    assert.equal(typeof text, "string");
    assert.ok(text.trim().length > 0);
    assert.doesNotMatch(text, /[{}]|\b(?:undefined|null|NaN)\b/);
  }
  assert.match(result.question, /^(He|She) asks: (?!.*\b(?:He|She) asks:).*\?/);
  assert.match(result.description, /\.$/);
}

// Character generation has a variable number of random calls. Measure that
// prefix using the original, then target the category and flattened pattern
// draws through the public API, without exporting production internals.
function targetedRng(categoryIndex, patternIndex, pattern, tail = 0, clarify = true) {
  let prefixLength = 0;
  reference.generateCharacter(() => { prefixLength += 1; return 0; });
  const group = reference.questionBank[categories[categoryIndex]];
  const patternCount = group.templates.flatMap((template) => template.patterns).length;
  const slotCount = new Set([...pattern.matchAll(/\{([a-zA-Z]\w*)\}/g)].map((match) => match[1])).size;
  let index = 0;
  return () => {
    const call = index++ - prefixLength;
    if (call < 0) return 0;
    if (call === 0) return (categoryIndex + 0.5) / categories.length;
    if (call === 1) return (patternIndex + 0.5) / patternCount;
    if (call === 2 + slotCount) return clarify ? 0 : 0.999;
    return tail;
  };
}

function locate(category, pattern) {
  const categoryIndex = categories.indexOf(category);
  const patterns = reference.questionBank[category].templates.flatMap((template) => template.patterns);
  const patternIndex = patterns.indexOf(pattern);
  assert.ok(categoryIndex >= 0 && patternIndex >= 0, `Missing reference pattern: ${pattern}`);
  return [categoryIndex, patternIndex, pattern];
}

// Full source equality for the untouched banks and helpers catches dropped
// content even when a random corpus does not happen to sample a particular item.
test("retains complete reference content, including unused extension clarification arrays", () => {
  const production = readFileSync(new URL("./practice-generator.js", import.meta.url), "utf8");
  const original = referenceSource.split("\n").map((line) => line.startsWith("  ") ? line.slice(2) : line).join("\n");
  const content = (source) => source.slice(source.indexOf("const P ="), source.indexOf("function generateQuestion("));
  assert.ok(content(original).length > 40000);
  assert.equal(content(production), content(original));
  assert.equal(categories.length, 32);
});

test("only introduces the original all/mixed model and preserves RNG draws for 2,000 seeds", () => {
  for (let seed = 0; seed < 2000; seed += 1) {
    const actualRng = seeded(seed);
    const referenceRng = seeded(seed);
    let actualDraws = 0;
    let referenceDraws = 0;
    const actual = generate({ rng: () => { actualDraws++; return actualRng(); } });
    const expected = introducedReference(() => { referenceDraws++; return referenceRng(); });
    assert.deepEqual(actual, expected, `seed ${seed}`);
    assert.equal(actualDraws, referenceDraws, `RNG draws, seed ${seed}`);
    assertComplete(actual);
  }
});

test("both one-sentence presentations introduce first-person questions without sketch pronoun inference", () => {
  for (const [presentation, pronoun] of [[0, "She"], [0.999, "He"]]) {
    const rng = () => {
      let index = 0;
      return () => index++ === 0 ? presentation : 0;
    };
    const actual = generate({ rng: rng() });
    assert.equal(actual.description.match(/\./g).length, 1);
    assert.doesNotMatch(actual.description, /\b(?:He|She|he|she)\b/);
    assert.equal(actual.question, `${pronoun} asks: Will my brother marry their present companion? I am asking about marriage itself, not simply the continuation of the relationship.`);
    assert.deepEqual(actual, introducedReference(rng()));
    assertComplete(actual);
  }
});

test("every base and extension pattern is reachable with first/last slots and optional clarification", () => {
  let count = 0;
  categories.forEach((category, categoryIndex) => {
    const group = reference.questionBank[category];
    let patternIndex = 0;
    for (const template of group.templates) {
      for (const pattern of template.patterns) {
        for (const tail of [0, 0.999]) {
          for (const clarify of [false, true]) {
            const args = [categoryIndex, patternIndex, pattern, tail, clarify];
            const actual = generate({ rng: targetedRng(...args) });
            const expected = introducedReference(targetedRng(...args));
            assert.deepEqual(actual, expected, `${category}: ${pattern}, tail ${tail}, clarify ${clarify}`);
            const expectedQuestion = pattern.replace(/\{([a-zA-Z]\w*)\}/g, (_, slot) => {
              const values = template.slots[slot];
              return values[tail === 0 ? 0 : values.length - 1];
            });
            assert.ok(actual.question.startsWith(`She asks: ${expectedQuestion}`));
            if (!clarify) assert.equal(actual.question, `She asks: ${expectedQuestion}`);
            assertComplete(actual);
          }
        }
        patternIndex += 1;
        count += 1;
      }
    }
  });
  assert.ok(count > 300, `exercised ${count} patterns`);
});

test("clarifies the selected pattern only, and skips missing-slot and unmatched rules", () => {
  const cases = [
    ["lostObjects", "Where is {object}?", "Where is my lost ring? I want to narrow down where my lost ring might be found."],
    // This rule needs {craft}, absent from this particular template.
    ["trades", "Will {venture} prosper?", "Will my workshop prosper?"],
    // Extension clarification arrays exist, but must not be used as fallback.
    ["loveMarriage", "Will {couple} remain together?", "Will my daughter and her fiancé remain together?"],
    // 'a child' would match a rule after substitution, but the raw pattern does not.
    ["children", "Will I have {outcome}?", "Will I have a child?"],
    ["trades", "Will I qualify as {profession}?", "Will I qualify as a physician? I mean completing the training or qualification."],
  ];
  for (const [category, pattern, question] of cases) {
    assert.equal(generate({ rng: targetedRng(...locate(category, pattern)) }).question, `She asks: ${question}`);
  }
});

test("sketch sentence boundaries preserve 12/28/35/20/5 distribution thresholds", () => {
  for (const [roll, sentences] of [[0, 1], [0.119999, 1], [0.12, 2], [0.399999, 2], [0.4, 3], [0.749999, 3], [0.75, 4], [0.949999, 4], [0.95, 5], [0.999, 5]]) {
    const rng = () => {
      let index = 0;
      return () => index++ === 5 ? roll : 0;
    };
    const actual = generate({ rng: rng() });
    assert.equal(actual.description.match(/\./g).length, sentences, `roll ${roll}`);
    assert.deepEqual(actual, introducedReference(rng()));
  }
});

test("seeded corpus varies openings, pronouns, garment details, and question length", () => {
  const descriptions = new Set();
  const questions = new Set();
  const lengths = new Set();
  let male = false;
  let female = false;
  let colouredGarment = false;
  let concreteGarment = false;
  let noOpeningGarment = false;
  let speechFirst = false;
  let demeanourFirst = false;
  let clarification = false;
  let standalone = false;
  for (let seed = 0; seed < 2000; seed += 1) {
    const { description, question } = generate({ rng: seeded(seed) });
    descriptions.add(description);
    questions.add(question);
    lengths.add(description.match(/\./g).length);
    const isMan = /\bman\b/.test(description);
    male ||= isMan;
    female ||= !isMan;
    assert.doesNotMatch(description, isMan ? /\b(?:She|she|her|herself|their|themselves)\b/ : /\b(?:He|he|his|himself|their|themselves)\b/);
    const opening = description.split(". ")[0];
    colouredGarment ||= reference.characterBank.clothingColour.some((colour) => opening.includes(colour));
    concreteGarment ||= reference.characterBank.garmentDetail.some((garment) => opening.includes(garment));
    noOpeningGarment ||= !opening.includes(", with ");
    const second = description.split(". ")[1] || "";
    speechFirst ||= reference.characterBank.speech.some((speech) => second.includes(speech));
    demeanourFirst ||= reference.characterBank.demeanour.some((demeanour) => second.includes(demeanour));
    clarification ||= question.includes("? ");
    standalone ||= question.endsWith("?");
  }
  assert.deepEqual([...lengths].sort(), [1, 2, 3, 4, 5]);
  assert.ok(descriptions.size > 1900);
  assert.ok(questions.size > 500);
  assert.ok(male && female && colouredGarment && concreteGarment && noOpeningGarment);
  assert.ok(speechFirst && demeanourFirst && clarification && standalone);
});

test("defaults to Math.random and exposes no category or setting controls", () => {
  assertComplete(generate());
  const options = { rng: seeded(42), category: "war", setting: "traditional" };
  assert.deepEqual(generate(options), generate({ rng: seeded(42) }));
  assert.deepEqual(Object.keys(options).sort(), ["category", "rng", "setting"]);
});
