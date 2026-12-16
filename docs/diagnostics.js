// Ephemeral connection metadata only. No ballots or network addresses.
function diagnostics(deliver,host=null){
  const members=new Map(), events=[]
  let sequence=0
  function record(id,action){
    events.unshift({time:Date.now(),id,action})
    events.length=Math.min(40,events.length)
  }
  function publish(){
    const now=Date.now()
    for(const [client,entry] of members){
      if(!entry.watch) continue
      const rows=Array.from(members,([key,{id,joined,last}])=>({
        id,joined,host:key===host,age:key===host?0:Math.max(0,now-last)
      }))
      deliver(client,{debug:{me:entry.id,rows,events,now}})
    }
  }
  return {
    add(client,watch=false){
      const id='#'+String(++sequence).padStart(3,'0')
      members.set(client,{id,joined:Date.now(),last:Date.now(),watch})
      record(id,client===host?'参加（集計役）':'参加')
      publish()
    },
    remove(client,reason='切断'){
      const entry=members.get(client)
      if(!entry) return
      members.delete(client)
      if(!members.size) events.length=0
      else {record(entry.id,reason); publish()}
    },
    watch(client){
      const entry=members.get(client)
      if(entry){entry.watch=true;publish()}
    },
    pong(client){
      const entry=members.get(client)
      if(entry) entry.last=Date.now()
    },
    publish
  }
}
if(typeof module!=='undefined') module.exports=diagnostics
