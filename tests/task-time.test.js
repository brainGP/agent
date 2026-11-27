import test from 'node:test';
import assert from 'node:assert/strict';
import { planFromText } from '../backend/services/planner.js';
import { upgradeTaskTiming } from '../backend/services/task-time.js';

test('start-only gym request never invents an end time or duration',()=>{
  const result=planFromText('10 tsagt gym yvah');const task=result.tasks[0];assert.equal(task.start,600);assert.equal(task.minutes,null);assert.equal(task.title,'Фитнес явах');assert.match(result.reply,/10:00 ·/);assert(!result.reply.includes('11:00'));assert.equal(task.durationSource,'unknown');
});
test('explicit duration and end time are preserved',()=>{
  assert.equal(planFromText('10 tsagt gym yvah 40 minut').tasks[0].minutes,40);
  assert.equal(planFromText('10-11 gym yvah').tasks[0].minutes,60);
});
test('an unknown duration allows a later explicit start without pretending to know the end',()=>{
  const first=planFromText('10 tsagt gym').tasks;const second=planFromText('10:30 tsagt hural',first);assert.equal(second.tasks.length,2);assert.equal(second.tasks[0].minutes,null);
});
test('unknown previous end asks for the next task start instead of guessing it',()=>{
  const first=planFromText('10 tsagt gym').tasks;const result=planFromText('ном унших',first);assert.equal(result.tasks.length,1);assert.match(result.reply,/дуусах цаг тодорхойгүй/);
});
test('a known interval still rejects a start-only task inside it',()=>{
  const first=planFromText('10-11 gym').tasks;const result=planFromText('10:30 цагт хурал',first);assert.equal(result.tasks.length,1);assert.match(result.reply,/давхцаж/);
});
test('startup migration removes documented guesses while preserving explicit edits',()=>{
  const tasks=[{id:'a',start:600,minutes:60},{id:'b',start:700,minutes:45},{id:'c',start:800,minutes:40}];
  const events=[{kind:'interpretation',payload:{intent:'add',assumptions:[{taskId:'a',field:'minutes',value:60},{taskId:'b',field:'minutes',value:30}]}},{kind:'task_edit',payload:{before:{id:'b'},changes:{minutes:45}}}];
  const result=upgradeTaskTiming(tasks,events);assert.equal(result[0].minutes,null);assert.equal(result[1].minutes,45);assert.equal(result[2].minutes,40);
});
