import test from 'node:test';
import assert from 'node:assert/strict';
import { launchTestServer } from '../scripts/test-support/http-harness.mjs';
import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';

test('Google-only auth: signup, returning login, sessions, replay protection and logout',async()=>{
  const app=await launchTestServer();
  try {
    for(const path of ['/api/conversations','/api/export','/api/voice/status'])assert.equal((await app.request(path)).status,401);
    assert.equal((await app.request('/api/voice/transcribe','POST',{})).status,401);
    assert.equal((await app.request('/api/auth/session')).data.user,null);
    const {nonce,cookie}=await app.challenge();
    const validToken=app.credential(nonce);
    const result=await app.request('/api/auth/google','POST',{credential:validToken},cookie);
    assert.equal(result.status,200);assert.equal(result.data.created,true);
    const session=result.cookies.find(c=>c.startsWith('api_session='));assert.match(session,/HttpOnly/);assert.match(session,/SameSite=Lax/);
    const sessionCookie=session.split(';')[0];
    const loggedIn=await app.request('/api/auth/session','GET',undefined,sessionCookie);assert.equal(loggedIn.data.user.id,result.data.user.id);
    assert.equal((await app.request('/api/auth/google','POST',{credential:validToken},cookie)).status,401);
    const returning=await app.login();assert.equal(returning.data.created,false);assert.equal(returning.data.user.id,result.data.user.id);
    const anotherChallenge=await app.challenge();
    const sameEmail=await app.request('/api/auth/google','POST',{credential:app.credential(anotherChallenge.nonce,'another-google-sub',{email:'account-one@example.com'})},anotherChallenge.cookie);
    assert.equal(sameEmail.status,200);assert.notEqual(sameEmail.data.user.id,result.data.user.id);
    await app.restart();assert.equal((await app.request('/api/auth/session','GET',undefined,returning.cookie)).data.user.id,result.data.user.id);
    assert.equal((await app.request('/api/auth/logout','POST',{},returning.cookie)).status,200);
    assert.equal((await app.request('/api/conversations','GET',undefined,returning.cookie)).status,401);
  } finally {await app.close();}
});

test('existing guest history transfers once, and documented inferred duration is cleared',async()=>{
  const owner=randomUUID(),conversationId=randomUUID(),taskId=randomUUID();
  const app=await launchTestServer({seed(path){
    const db=new DatabaseSync(path);
    db.exec("CREATE TABLE conversations (id TEXT PRIMARY KEY, owner TEXT NOT NULL, title TEXT NOT NULL, date TEXT NOT NULL, created_at TEXT NOT NULL, tasks TEXT NOT NULL DEFAULT '[]'); CREATE TABLE events (id TEXT PRIMARY KEY, conversation_id TEXT NOT NULL, kind TEXT NOT NULL, payload TEXT NOT NULL, created_at TEXT NOT NULL);");
    const now=new Date().toISOString();
    db.prepare('INSERT INTO conversations VALUES (?,?,?,?,?,?)').run(conversationId,owner,'Gym','2026-11-20',now,JSON.stringify([{id:taskId,title:'Фитнес',start:600,minutes:60,done:false,category:'health'}]));
    db.prepare('INSERT INTO events VALUES (?,?,?,?,?)').run(randomUUID(),conversationId,'interpretation',JSON.stringify({intent:'add',assumptions:[{taskId,field:'minutes',value:60}]}),now);
    db.close();
  }});
  try {
    const account=await app.login('account-one',`planner_session=${owner}`);
    const plans=await app.request('/api/conversations','GET',undefined,account.cookie);assert.equal(plans.data.length,1);assert.equal(plans.data[0].tasks[0].minutes,null);
    const other=await app.login('account-two',`planner_session=${owner}`);assert.deepEqual((await app.request('/api/conversations','GET',undefined,other.cookie)).data,[]);
    assert.equal((await app.request(`/api/conversations/${conversationId}`,'GET',undefined,other.cookie)).status,404);
  } finally {await app.close();}
});

test('missing Google configuration does not open a guest bypass',async()=>{
  const app=await launchTestServer({clientId:''});
  try {
    assert.equal((await app.request('/api/auth/config')).data.configured,false);
    assert.equal((await app.request('/api/auth/google','POST',{credential:'anything'})).status,503);
    assert.equal((await app.request('/api/conversations')).status,401);
  } finally {await app.close();}
});

test('Google login rejects invalid signature, audience, expiry, issuer, nonce and unverified email',async()=>{
  const app=await launchTestServer();
  try {
    const checks=[{aud:'another-client'},{iss:'https://untrusted.example'},{exp:Math.floor(Date.now()/1000)-1000},{nonce:'wrong-nonce'},{email_verified:false}];
    for(const claims of checks){const {nonce,cookie}=await app.challenge();const result=await app.request('/api/auth/google','POST',{credential:app.credential(nonce,'account-one',claims)},cookie);assert.equal(result.status,401,JSON.stringify(claims));}
    const {nonce,cookie}=await app.challenge();const token=app.credential(nonce);const parts=token.split('.');parts[1]=Buffer.from(JSON.stringify({sub:'attacker'})).toString('base64url');
    assert.equal((await app.request('/api/auth/google','POST',{credential:parts.join('.')},cookie)).status,401);
    assert.equal((await app.request('/api/auth/google','POST',{credential:token})).status,401);
    const crossOrigin=await fetch(app.base+'/api/auth/google',{method:'POST',headers:{Origin:'https://attacker.example',Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify({credential:token})});assert.equal(crossOrigin.status,403);
    assert.equal((await app.request('/api/auth/session','GET',undefined,'api_session=forged')).data.user,null);
  } finally {await app.close();}
});
