import test from 'node:test';
import assert from 'node:assert/strict';
import { planFromText } from '../backend/services/planner.js';

test('Mongolian text produces timed tasks with breaks',()=>{
  const {tasks}=planFromText('9:00 цагаас математик давтах 1 цаг, дасгал хийх 30 минут');
  assert.equal(tasks.length,2);assert.equal(tasks[0].start,540);assert.equal(tasks[0].minutes,60);assert.equal(tasks[1].start,610);assert.equal(tasks[1].minutes,30);assert.equal(tasks[1].category,'health');
});
test('explicit conflicts ask for another time and preserve completion',()=>{
  const first=planFromText('9:00 цагаас ном унших 30 минут').tasks;first[0].done=true;
  const {tasks,reply}=planFromText('9:00 цагаас дасгал хийх 30 минут',first);
  assert.equal(tasks[0].done,true);assert.equal(tasks.length,1);assert.match(reply,/давхцаж/);
});
test('tasks never extend past midnight',()=>{
  const result=planFromText('23:30 цагаас төсөл хийх 2 цаг');assert.equal(result.tasks.length,0);assert.match(result.reply,/багтахгүй/);
});
test('greeting does not become a task',()=>{assert.equal(planFromText('Сайн уу!').tasks.length,0);});
test('hours and minutes combine',()=>{assert.equal(planFromText('ном унших 1 цаг 20 минут').tasks[0].minutes,80);});
test('common Mongolian spoken durations become numbers',()=>{
  const result=planFromText('ном унших нэг цаг, дасгал хийх хорин таван минут');
  assert.equal(result.tasks[0].minutes,60);assert.equal(result.tasks[1].minutes,25);
});
