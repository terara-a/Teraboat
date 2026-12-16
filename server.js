const http = require('node:http')
const {readFileSync} = require('node:fs')
const {WebSocketServer} = require('ws')
const page = readFileSync(__dirname+'/docs/index.html')
const monitor=require('./docs/diagnostics.js')((client,msg)=>{
  if(client.readyState===1) client.send(JSON.stringify(msg))
})
const script=readFileSync(__dirname+'/docs/diagnostics.js')
const favicon=readFileSync(__dirname+'/docs/favicon.svg')
const server = http.createServer((req,res)=>{
  const path=req.url.split('?')[0]
  if(path==='/favicon.svg') return res.writeHead(200,{'Content-Type':'image/svg+xml'}).end(favicon)
  if(path==='/diagnostics.js') return res.writeHead(200,{'Content-Type':'text/javascript'}).end(script)
  if (!['/','/index.html'].includes(path)) return res.writeHead(404).end()
  res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'}).end(page)
})
const sockets = new WebSocketServer({server,path:'/vote',maxPayload:512})
const sizes = ['SS','S','M','L']
const votes = new Map()
let result = null, round = 1, manual = false
const leader = ()=>votes.keys().next().value

function reset(){
  manual = false
  round++
  result = null
  for(const client of votes.keys()) votes.set(client,null)
}
function sync(force=false){
  if (!votes.size) return reset()
  const submitted = [...votes.values()].filter(Boolean)
  if (!result && submitted.length && (force || submitted.length === votes.size)){
    manual = force
    result = sizes.map(size=>submitted.filter(v=>v===size).length)
    for(const client of votes.keys()) votes.set(client,null)
  }
  for(const [client,mine] of votes){
    client.send(JSON.stringify({round,online:votes.size,done:result?0:submitted.length,mine,result,manual,leader:client===leader()}))
  }
}
sockets.on('connection',client=>{
  client.on('error',()=>client.terminate())
  client.alive=true
  client.on('pong',()=>{client.alive=true;monitor.pong(client)})
  client.on('close',()=>{votes.delete(client); monitor.remove(client,client.alive?'切断':'応答なしで切断'); sync()})
  client.on('message',raw=>{
    let data
    try {data=JSON.parse(raw.toString())} catch {return}
    if(data?.watch) return monitor.watch(client)
    if(data?.round!==round) return
    if(data.reveal===true){
      if(client===leader() && !result){
        // Refresh the count if it changed while the leader was confirming.
        sync(data.done===[...votes.values()].filter(Boolean).length)
      }
      return
    }
    if(data.reset===true) reset()
    else if(!result && sizes.includes(data.vote)) votes.set(client,data.vote)
    else return
    sync()
  })
  votes.set(client,null)
  monitor.add(client)
  sync()
})
setInterval(()=>{
  for(const client of votes.keys()){
    if(!client.alive) client.terminate()
    else {client.alive=false; client.ping()}
  }
  monitor.publish()
},15000).unref()
server.listen(process.env.PORT||3000,()=>console.log('Listening on port',server.address().port))
