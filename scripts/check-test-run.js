#!/usr/bin/env node
// Which typed answers count as right in the vocab test. Run: node scripts/check-test-run.js
const { matches } = require("../js/test-run.js");
const cases = [
  ["car", "car, automobile", true], ["automobile", "car, automobile", true], ["sleepy", "tired / sleepy", true],
  ["eat", "to eat", true], ["to eat", "eat", true], ["gato", "el gato", true], ["la mano", "mano", true],
  ["manana", "mañana", true], ["¿Cómo estás?", "como estas", true], ["you", "you (informal)", true],
  ["you informal", "you (informal)", true], ["laugh", "la ugh", false], ["dog", "cat", false], ["", "cat", false],
  ["hello", "Hello, my very old good friend", false], ["la", "la", true], ["the", "the", true], ["Tokyo", "to kyo", false],
  ["行く", "行く (いく)", true], ["いく", "行く (いく)", false], ["(", "()", false],
];
const wrong = cases.filter(([typed, correct, want]) => matches(typed, correct) !== want);
wrong.forEach((c) => console.log("Wrong:", c));
console.log(wrong.length ? `${wrong.length} of ${cases.length} failed.` : `All ${cases.length} passed.`);
process.exit(wrong.length ? 1 : 0);
