import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { planFromText } from '../backend/services/planner.js';
import { normalizeMongolian } from '../backend/services/mongolian.js';
const fixtures=JSON.parse(readFileSync(new URL('./fixtures/mongolian-planning.json',import.meta.url),'utf8'));

for(const fixture of fixtures) test(`Mongolian planning: ${fixture.text}`,()=>{
  const result=planFromText(fixture.text);
  assert.equal(result.tasks.length,fixture.count??1);
  if(!result.tasks.length)return;
  for(const property of ['start','minutes','title','category'])if(fixture[property]!==undefined)assert.equal(result.tasks[0][property],fixture[property]);
});

test('Latin normalization preserves task names, explicit times and the input log',()=>{
  const text='bi 9 tsagaas biy tamirtai';const result=planFromText(text);
  assert.equal(result.interpretation.normalized,'би 9 цагаас биеийн тамиртай');assert(!result.reply.includes('Эхлэх цаг хэлээгүй'));assert.equal(text,'bi 9 tsagaas biy tamirtai');
});
test('mixed scripts normalize without changing Cyrillic words',()=>{assert.equal(normalizeMongolian('bi 9 tsagaas биеийн тамиртай'),'би 9 цагаас биеийн тамиртай');});
test('contextual time edit preserves identity and existing completion',()=>{
  const tasks=planFromText('bi 9 tsagaas biy tamirtai').tasks;tasks[0].done=true;
  const edited=planFromText('ter ajliig 11 tsagt bolgo',tasks);assert.equal(edited.tasks.length,1);assert.equal(edited.tasks[0].id,tasks[0].id);assert.equal(edited.tasks[0].start,660);assert.equal(edited.tasks[0].done,true);assert.equal(edited.interpretation.intent,'update');
});
test('contextual duration edit uses the last task',()=>{
  const tasks=planFromText('9 цагт биеийн тамир, 11 цагт ном унших').tasks;
  const edited=planFromText('тэр ажлын хугацааг 20 минут болго',tasks);assert.equal(edited.tasks[1].minutes,20);assert.equal(edited.tasks[0].minutes,null);
});
test('ambiguous clock versus duration asks instead of guessing',()=>{
  const tasks=planFromText('9 цагт ном унших').tasks;const result=planFromText('10 цаг болго',tasks);assert.deepEqual(result.tasks,tasks);assert.match(result.reply,/Эхлэх цагийг өөрчлөх үү/);
});
test('named deletion removes only the matching task',()=>{
  const tasks=planFromText('9 цагт математик, 11 цагт фитнес').tasks;const result=planFromText('matematikiig hasaarai',tasks);assert.equal(result.tasks.length,1);assert.equal(result.tasks[0].title,'Фитнес');assert.equal(result.interpretation.intent,'remove');
});
test('completing and querying do not create tasks',()=>{
  const tasks=planFromText('9 цагт ном унших').tasks;const completed=planFromText('сүүлийн ажил дууслаа',tasks);assert.equal(completed.tasks[0].done,true);const query=planFromText('huvaariig haruul',completed.tasks);assert.deepEqual(query.tasks,completed.tasks);assert.match(query.reply,/09:00/);assert.equal(query.interpretation.intent,'query');
});
test('date references require the correct selected date',()=>{
  const text='margaash 9 tsagt hicheeltei';assert.equal(planFromText(text,[],{today:'2026-11-20',date:'2026-11-20'}).tasks.length,0);assert.equal(planFromText(text,[],{today:'2026-11-20',date:'2026-11-21'}).tasks.length,1);
});
test('implicit task follows the last existing block with a break',()=>{
  const first=planFromText('10 цагт хурал 30 минут').tasks;const next=planFromText('ном унших 20 минут',first);assert.equal(next.tasks[1].start,640);
});
