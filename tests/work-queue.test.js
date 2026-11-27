import test from 'node:test';
import assert from 'node:assert/strict';
import { WorkQueue } from '../backend/services/work-queue.js';
test('bounded queue limits active inference and rejects excess work',async()=>{
  const queue=new WorkQueue({concurrency:1,maxPending:1,waitMs:500});let release;
  const first=queue.run(()=>new Promise(resolve=>release=resolve));
  const second=queue.run(()=>42);await assert.rejects(queue.run(()=>99),e=>e.status===429);
  assert.equal(queue.stats().active,1);assert.equal(queue.stats().pending,1);release();await first;assert.equal(await second,42);assert.equal(queue.stats().active,0);
});
test('queue failures release capacity and waiting requests time out',async()=>{
  const queue=new WorkQueue({concurrency:1,maxPending:1,waitMs:10});let release;const first=queue.run(()=>new Promise(resolve=>release=resolve));
  await assert.rejects(queue.run(()=>null),e=>e.status===429);release();await first;
  await assert.rejects(queue.run(()=>{throw new Error('failure');}));assert.equal(await queue.run(()=>1),1);
});
