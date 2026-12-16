const {test}=require('node:test')
const assert=require('node:assert/strict')
const {EventEmitter}=require('node:events')
const vm=require('node:vm')
const html=require('node:fs').readFileSync(__dirname+'/../docs/index.html','utf8')
const code=html.slice(html.indexOf('function manageVotes('),html.indexOf("addEventListener('pageshow'"))

function room(){
  const peer=new EventEmitter()
  const context={
    peer,debugMode:true,diagnostics:require('../docs/diagnostics'),
    sizes:['SS','S','M','L'],states:[],
    render(state){context.states.push(state)},
    updateDebug(data){context.debug=data},
    setInterval(fn){context.tick=fn},
    setTimeout(fn){context.expire=fn;return 1},
    clearTimeout(){}
  }
  vm.runInNewContext(code+';manageVotes(peer,()=>false)',context)
  context.connect=tabId=>{
    const c=new EventEmitter()
    c.metadata={tabId}
    c.open=true
    c.send=()=>assert.ok(c.open)
    c.close=()=>{c.open=false;c.emit('close')}
    peer.emit('connection',c)
    c.emit('open')
    return c
  }
  return context
}
test('reload before close never counts twice or accepts stale messages',()=>{
  const r=room(),old=r.connect('first')
  old.emit('data',{round:1,vote:'M'})
  const fresh=r.connect('first')
  assert.equal(r.states.at(-1).online,2)
  assert.equal(r.debug.rows.length,2)
  assert.equal(r.states.at(-1).done,1)
  old.emit('data',{round:1,reset:true})
  old.close()
  r.relay({round:1,vote:'M'})
  assert.equal(r.states.at(-1).result[2],2)
  fresh.emit('data',{round:1,reset:true})
  r.connect('another')
  assert.equal(r.states.at(-1).online,3)
})
test('close before reload does not prematurely reveal',()=>{
  const r=room(),old=r.connect('first')
  r.relay({round:1,vote:'S'})
  old.close()
  r.tick()
  const fresh=r.connect('first')
  r.expire()
  assert.equal(r.states.at(-1).result,null)
  fresh.close()
  r.expire()
  assert.equal(r.states.at(-1).result[1],1)
})
test('only silent participants time out',()=>{
  const r=room()
  r.connect('silent')
  const live=r.connect('live')
  for(let i=0;i<15;i++){r.tick();live.emit('data',{pong:true})}
  assert.equal(r.states.at(-1).online,2)
  assert.equal(r.debug.rows.length,2)
})

test('only the leader can reveal a nonempty partial tally',()=>{
  const r=room()
  const guest=r.connect('guest'), pending=r.connect('pending')
  let received
  pending.send=state=>{received=state}
  const reveal={round:1,reveal:true,done:1}
  r.relay({...reveal,done:0})
  assert.equal(r.states.at(-1).result,null)
  guest.emit('data',{round:1,vote:'L'})
  guest.emit('data',reveal)
  assert.equal(received.leader,false)
  assert.equal(received.result,null)
  assert.equal(r.states.at(-1).leader,true)
  r.relay(reveal)
  assert.deepEqual([...received.result],[0,0,0,1])
  assert.equal(received.manual,true)
  pending.emit('data',{round:1,vote:'SS'})
  assert.deepEqual([...r.states.at(-1).result],[0,0,0,1])
  guest.emit('data',{round:1,reset:true})
  guest.emit('data',{round:2,vote:'L'})
  r.relay(reveal)
  assert.equal(received.result,null)
  pending.emit('data',{round:2,vote:'S'})
  r.relay({round:2,vote:'S'})
  assert.equal(received.manual,false)
  assert.deepEqual([...received.result],[0,2,0,1])
})
