import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { understandAndPlan } from '../backend/services/language-model.js';
import { DEFAULT_MODEL, ollamaUrl } from '../backend/config.js';
const fixtures = [
  ...JSON.parse(
    readFileSync(new URL('../tests/fixtures/mongolian-planning.json', import.meta.url), 'utf8'),
  ),
  ...JSON.parse(
    readFileSync(new URL('../tests/fixtures/everyday-planning.json', import.meta.url), 'utf8'),
  ).map((item) => ({ start: 600, minutes: null, ...item })),
];
const models = process.argv.slice(2).length
  ? process.argv.slice(2)
  : [process.env.OLLAMA_MODEL || DEFAULT_MODEL];
let installed;
try {
  const response = await fetch(`${ollamaUrl}/api/tags`, { signal: AbortSignal.timeout(3000) });
  installed = (await response.json()).models.map((m) => m.name);
} catch {
  console.error('Ollama is not running. Install/start it and run npm run setup:llm first.');
  process.exit(1);
}
const report = {
  scope: 'App-authored regression cases, not an independent Mongolian benchmark',
  date: new Date().toISOString(),
  models: [],
};
for (const model of models) {
  if (!installed.includes(model)) {
    console.error(`Model is not installed: ${model}`);
    continue;
  }
  let passed = 0,
    accepted = 0,
    acceptedCorrect = 0;
  const times = [];
  for (const fixture of fixtures) {
    const result = await understandAndPlan(fixture.text, [], {}, { model });
    const correct =
      result.tasks.length === (fixture.count ?? 1) &&
      ['start', 'minutes', 'title', 'category'].every(
        (key) => fixture[key] === undefined || result.tasks[0]?.[key] === fixture[key],
      );
    passed += Number(correct);
    const used = result.interpretation.engine === 'ollama';
    accepted += Number(used);
    acceptedCorrect += Number(used && correct);
    times.push(result.interpretation.latencyMs);
  }
  times.sort((a, b) => a - b);
  report.models.push({
    model,
    total: fixtures.length,
    pipelinePassed: passed,
    modelAccepted: accepted,
    modelAcceptedCorrect: acceptedCorrect,
    medianLatencyMs: times[Math.floor(times.length / 2)],
  });
}
if (!report.models.length) process.exit(1);
report.models.sort(
  (a, b) =>
    b.modelAcceptedCorrect - a.modelAcceptedCorrect ||
    b.pipelinePassed - a.pipelinePassed ||
    a.medianLatencyMs - b.medianLatencyMs,
);
report.bestOnTheseCases = report.models[0].model;
mkdirSync('.build', { recursive: true });
writeFileSync('.build/llm-evaluation.json', JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
