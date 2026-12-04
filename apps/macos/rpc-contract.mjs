export function syncRpcMessage(messages,messageIds,frame){
 const message=frame?.message;if(!message)return false;
 const key=typeof frame.messageId==='string'?frame.messageId:'';
 if(frame.type==='message_start'){
  const known=key?messageIds.get(key):undefined;
  if(known===undefined){messages.push(message);if(key)messageIds.set(key,messages.length-1);return true;}
  messages[known]=message;return false;
 }
 if(!['message_update','message_end'].includes(frame.type))return false;
 const known=key?messageIds.get(key):undefined;
 if(known!==undefined){messages[known]=message;return false;}
 const last=messages.length-1;
 if(last>=0&&messages[last].role===message.role){messages[last]=message;if(key)messageIds.set(key,last);return false;}
 messages.push(message);if(key)messageIds.set(key,messages.length-1);return true;
}
export function queueFromSnapshot(previous,snapshot,makeId){
 if(!snapshot||!Array.isArray(snapshot.steering)||!Array.isArray(snapshot.followUp))return null;
 const remaining=[...(previous||[])],next=[];
 for(const [kind,texts] of [['steer',snapshot.steering],['follow-up',snapshot.followUp]])for(const text of texts){
  const index=remaining.findIndex(item=>item.kind===kind&&item.text===text);
  next.push(index<0?{id:makeId(),kind,text}:remaining.splice(index,1)[0]);
 }
 return next;
}
export function rpcStateBusy(state){
 return state?.isSettled===false||state?.isStreaming===true||state?.hasPendingAsyncWork===true;
}

// Must match idle() in server.mjs: nothing running, pending or queued.
export function reloadable(w){return !w.busy&&!w.pending?.size&&!w.queue?.length;}

// OMP legt jedem Streaming-Zwischenstand die ganze bisherige Nachricht in
// assistantMessageEvent.partial ein zweites Mal bei. Die Clients lesen nur `message`.
export function slimRpcEvent(frame){
 const event=frame?.assistantMessageEvent;
 if(!event||!('partial' in event))return frame;
 const {partial,...rest}=event;return {...frame,assistantMessageEvent:rest};
}

// Bündelt message_update je Chat und Nachricht: Nach `delay` ms geht nur der jüngste
// Stand hinaus. Jedes andere Ereignis des Chats schickt offene Stände vorher ab, damit
// die Reihenfolge erhalten bleibt.
export function createUpdateCoalescer(send,{delay=100,setTimer=setTimeout,clearTimer=clearTimeout}={}){
 const pending=new Map();
 function flush(id){
  const chat=pending.get(id);if(!chat)return;
  pending.delete(id);clearTimer(chat.timer);
  for(const frame of chat.frames.values())send(id,frame);
 }
 function push(id,frame){
  if(frame.type!=='message_update'){flush(id);send(id,frame);return;}
  let chat=pending.get(id);
  if(!chat){chat={frames:new Map(),timer:setTimer(()=>flush(id),delay)};pending.set(id,chat);}
  chat.frames.set(typeof frame.messageId==='string'?frame.messageId:'',frame);
 }
 return {push,flush};
}

// Rückstau beim Client: Überholte Zwischenstände fallen weg, bevor die Verbindung
// gekappt wird. Ein späterer Stand oder message_end trägt die ganze Nachricht.
export function delivery(writableLength,droppable){
 if(writableLength>2_000_000)return 'drop';
 if(droppable&&writableLength>500_000)return 'skip';
 return 'write';
}
