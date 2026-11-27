import {verifyDateWorkflow} from '../scripts/test-support/date-workflow.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { launchTestServer } from '../scripts/test-support/http-harness.mjs';
import { mkdtemp,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

test('PostgreSQL wire adapter shares login, settings, revisions and history across API processes',async()=>{
  const db=await PGlite.create();const socket=new PGLiteSocketServer({db,port:0,host:'127.0.0.1',maxConnections:10});
  let first,second;
  try{
    await socket.start();const keys=generateKeyPairSync('rsa',{modulusLength:2048});const options={databaseUrl:`postgres://postgres:postgres@${socket.getServerConn()}/postgres`,keys};
    first=await launchTestServer(options);second=await launchTestServer(options);
    const challenge=await first.challenge();const login=await second.request('/api/auth/google','POST',{credential:first.credential(challenge.nonce)},challenge.cookie);
    assert.equal(login.status,200,second.errors);const cookie=login.cookies.find(c=>c.startsWith('api_session=')).split(';')[0];
    assert.equal((await first.request('/api/auth/session','GET',undefined,cookie)).data.user.id,login.data.user.id);
    const prefs=(await first.request('/api/settings','GET',undefined,cookie)).data;
    assert.equal((await second.request('/api/settings','PUT',{...prefs,breakMinutes:25},cookie)).status,200);
    assert.equal((await first.request('/api/settings','GET',undefined,cookie)).data.breakMinutes,25);
    const plan=(await first.request('/api/conversations','POST',{date:'2026-11-20'},cookie)).data;const path=`/api/conversations/${plan.id}`;
    const response=await second.request(path+'/messages','POST',{text:'10 tsagt gym yvah',revision:0,requestKey:'cross-instance-123'},cookie);assert.equal(response.status,200,second.errors);
    const read=(await first.request(path,'GET',undefined,cookie)).data;assert.equal(read.tasks[0].minutes,null);assert.equal(read.messages[0].role,'user');assert.equal(read.messages[1].role,'assistant');
    assert.equal((await first.request(path+'/tasks','PATCH',{id:read.tasks[0].id,minutes:30,revision:0},cookie)).status,409);
    assert.equal((await first.request(path+'/tasks','PATCH',{id:read.tasks[0].id,minutes:30,revision:read.revision},cookie)).status,200);
    assert.equal((await second.request('/api/export','GET',undefined,cookie)).data.learningExamples.length,1);
    assert.equal((await (await fetch(first.base+'/health/ready')).json()).database,'postgres');
    await verifyDateWorkflow(first);
  }finally{if(first)await first.close();if(second)await second.close();await socket.stop();await db.close();}
});

test('SQLite to PostgreSQL migration copies settings, drafts, account sessions and examples',async()=>{
  const folder=await mkdtemp(join(tmpdir(),'api-migration-'));const sourcePath=join(folder,'source.sqlite');
  const db=await PGlite.create();const socket=new PGLiteSocketServer({db,port:0,host:'127.0.0.1',maxConnections:10});let source,target;
  try{
    source=await launchTestServer({dbPath:sourcePath});const auth=await source.login();
    const request=(path,method='GET',data)=>source.request(path,method,data,auth.cookie);
    const prefs=(await request('/api/settings')).data;await request('/api/settings','PUT',{...prefs,dayStart:480});
    const plan=(await request('/api/conversations','POST',{date:'2026-11-20'})).data;const path=`/api/conversations/${plan.id}`;
    const created=(await request(path+'/messages','POST',{text:'10 tsagt gym',requestKey:'migration-message-123'})).data;
    const edited=(await request(path+'/tasks','PATCH',{id:created.tasks[0].id,minutes:25,revision:created.revision})).data;
    await request(path+'/draft','PUT',{draft:'Дараагийн хийх ажил',revision:edited.revision});
    await source.close();source=null;
    await socket.start();const url=`postgres://postgres:postgres@${socket.getServerConn()}/postgres`;
    const {stdout}=await promisify(execFile)(process.execPath,['scripts/migrate-postgres.js'],{env:{...process.env,MONGODB_URI:'',MONGO_URL:'',DATABASE_URL:url,DB_PATH:sourcePath,DB_POOL_SIZE:'1'},timeout:15000});
    assert.equal(JSON.parse(stdout).sourcePreserved,true);
    target=await launchTestServer({databaseUrl:url});
    const restored=await target.request(path,'GET',undefined,auth.cookie);assert.equal(restored.status,200);assert.equal(restored.data.draft,'Дараагийн хийх ажил');assert.equal(restored.data.tasks[0].minutes,25);
    assert.equal((await target.request('/api/settings','GET',undefined,auth.cookie)).data.dayStart,480);
    assert.equal((await target.request('/api/export','GET',undefined,auth.cookie)).data.learningExamples.length,1);
  }finally{if(source)await source.close();if(target)await target.close();await socket.stop();await db.close();await rm(folder,{recursive:true,force:true});}
});
