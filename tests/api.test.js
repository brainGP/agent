import test from 'node:test';
import assert from 'node:assert/strict';
import { launchTestServer } from '../scripts/test-support/http-harness.mjs';

test('authenticated API persists plans, isolates accounts, supports unknown durations with API route isolation',async()=>{
  const app=await launchTestServer();
  try {
    const account=await app.login();const cookie=account.cookie;
    const request=(path,method='GET',data)=>app.request(path,method,data,cookie);
    const voice=await request('/api/voice/status');assert.equal(voice.data.language,'mn');
    assert.equal((await request('/api/voice/transcribe','POST',{})).status,415);
    const create=await request('/api/conversations','POST',{date:'2026-11-20'});assert.equal(create.status,201);const path=`/api/conversations/${create.data.id}`;
    const message=await request(path+'/messages','POST',{text:'9:00 цагаас ном унших 30 минут, дасгал хийх 30 минут',inputMode:'voice'});
    assert.equal(message.status,200,JSON.stringify(message.data)+app.errors);
    assert.equal(message.data.tasks.length,2);assert.equal(message.data.messages[0].input_mode,'voice');
    const task=message.data.tasks[0];assert.equal((await request(path+'/tasks','PATCH',{id:task.id,done:true})).data.tasks[0].done,true);
    assert.equal((await request(path+'/tasks','PATCH',{id:task.id,minutes:90})).status,400);
    assert.equal((await request(path+'/feedback','POST',{rating:'helpful'})).status,200);
    const dataset=await request('/api/export');assert.equal(dataset.data.conversations[0].events.length,3);assert.equal(dataset.data.conversations[0].events[0].kind,'interpretation');
    const latinConversation=await request('/api/conversations','POST',{date:'2026-11-20'});const latinPath=`/api/conversations/${latinConversation.data.id}`;
    const latin=await request(latinPath+'/messages','POST',{text:'10 tsagt gym yvah'});
    const gym=latin.data.tasks[0];assert.equal(gym.title,'Фитнес явах');assert.equal(gym.start,600);assert.equal(gym.minutes,null);
    const correction=await request(latinPath+'/messages','POST',{text:'ter ajliig 11 tsagt bolgo'});assert.equal(correction.data.tasks.length,1);assert.equal(correction.data.tasks[0].start,660);assert.equal(correction.data.tasks[0].minutes,null);
    assert.equal((await request(latinPath+'/tasks','PATCH',{id:gym.id,minutes:40})).data.tasks[0].minutes,40);
    assert.equal((await request(latinPath+'/tasks','PATCH',{id:gym.id,minutes:null})).data.tasks[0].minutes,null);
    assert.equal((await request(latinPath+'/tasks','PATCH',{id:gym.id,done:true})).data.tasks[0].minutes,null);
    const other=await app.login('account-two');assert.equal((await app.request(path,'GET',undefined,other.cookie)).status,404);assert.deepEqual((await app.request('/api/export','GET',undefined,other.cookie)).data.conversations,[]);
    assert.equal((await app.request(path)).status,401);
    assert.equal((await request(path+'/messages','POST',{text:''})).status,400);
    await app.restart();const persisted=await request(path);assert.equal(persisted.data.tasks[0].done,true);assert.equal(persisted.data.messages.length,2);
    assert.equal((await request(latinPath)).data.tasks[0].minutes,null);
    assert.equal((await fetch(app.base+'/missing')).status,404);
  } finally {await app.close();}
});
