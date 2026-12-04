import test from 'node:test';
import assert from 'node:assert/strict';
import {syncRpcMessage,queueFromSnapshot,rpcStateBusy,reloadable,slimRpcEvent,createUpdateCoalescer,delivery} from '../rpc-contract.mjs';

test('RPC messageId keeps interleaved same-role messages distinct',()=>{
 const messages=[],ids=new Map();
 syncRpcMessage(messages,ids,{type:'message_start',messageId:'a',message:{role:'assistant',content:'A0'}});
 syncRpcMessage(messages,ids,{type:'message_start',messageId:'b',message:{role:'assistant',content:'B0'}});
 syncRpcMessage(messages,ids,{type:'message_update',messageId:'a',message:{role:'assistant',content:'A1'}});
 syncRpcMessage(messages,ids,{type:'message_end',messageId:'b',message:{role:'assistant',content:'B1'}});
 assert.deepEqual(messages.map(m=>m.content),['A1','B1']);
});

test('OMP queue snapshots preserve ids and settled state includes async work',()=>{
 let n=0;const previous=[{id:'kept',kind:'follow-up',text:'later'}];
 const next=queueFromSnapshot(previous,{steering:['now'],followUp:['later']},()=>`new-${++n}`);
 assert.deepEqual(next,[{id:'new-1',kind:'steer',text:'now'},{id:'kept',kind:'follow-up',text:'later'}]);
 assert.equal(rpcStateBusy({isSettled:true,isStreaming:false,hasPendingAsyncWork:false}),false);
 assert.equal(rpcStateBusy({isSettled:false,isStreaming:false,hasPendingAsyncWork:false}),true);
 assert.equal(rpcStateBusy({isSettled:true,isStreaming:false,hasPendingAsyncWork:true}),true);
});

test('reloadable only when nothing is running, pending or queued',()=>{
  assert.equal(reloadable({busy:false,pending:new Map(),queue:[]}),true);
  assert.equal(reloadable({busy:true,pending:new Map(),queue:[]}),false);
  assert.equal(reloadable({busy:false,pending:new Map([[1,{}]]),queue:[]}),false);
  assert.equal(reloadable({busy:false,pending:new Map(),queue:[{id:'a'}]}),false);
});

test('streamed updates drop the duplicate partial message but keep everything clients read',()=>{
  const message={role:'assistant',content:[{type:'thinking',thinking:'lang'}]};
  const frame={type:'message_update',messageId:'a',message,assistantMessageEvent:{type:'thinking_delta',contentIndex:0,delta:'g',partial:message}};
  const slim=slimRpcEvent(frame);
  assert.equal(slim.message,message);
  assert.deepEqual(slim.assistantMessageEvent,{type:'thinking_delta',contentIndex:0,delta:'g'});
  assert.equal('partial' in frame.assistantMessageEvent,true);
  const end={type:'message_end',message};
  assert.equal(slimRpcEvent(end),end);
});

test('updates are coalesced per chat and message, other events flush them first',()=>{
  const sent=[],timers=[];
  const c=createUpdateCoalescer((id,frame)=>sent.push(`${id}:${frame.type}:${frame.messageId??''}:${frame.n??''}`),{delay:100,setTimer:fn=>{timers.push(fn);return timers.length;},clearTimer:()=>{}});
  for(let n=1;n<=5;n++)c.push('t1',{type:'message_update',messageId:'a',n});
  c.push('t1',{type:'message_update',messageId:'b',n:1});
  c.push('t2',{type:'message_update',messageId:'x',n:1});
  assert.deepEqual(sent,[]);
  c.push('t1',{type:'message_end',messageId:'a'});
  assert.deepEqual(sent,['t1:message_update:a:5','t1:message_update:b:1','t1:message_end:a:']);
  timers.forEach(fn=>fn());
  assert.deepEqual(sent.slice(3),['t2:message_update:x:1']);
  c.push('t1',{type:'message_update',messageId:'c',n:1});
  timers.at(-1)();
  assert.deepEqual(sent.slice(4),['t1:message_update:c:1']);
});

test('a slow client skips superseded updates before it is disconnected',()=>{
  assert.equal(delivery(0,true),'write');
  assert.equal(delivery(600_000,true),'skip');
  assert.equal(delivery(600_000,false),'write');
  assert.equal(delivery(2_000_001,false),'drop');
  assert.equal(delivery(2_000_001,true),'drop');
});
