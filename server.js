const http = require('node:http')
const {readFileSync} = require('node:fs')
const {WebSocketServer} = require('ws')
const page = readFileSync(__dirname+'/docs/index.html')
const server = http.createServer((req,res)=>{
  if (!['/','/index.html'].includes(req.url)) return res.writeHead(404).end()
  res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'}).end(page)
})
const sockets = new WebSocketServer({server,path:'/vote',maxPayload:512})
const sizes = ['SS','S','M','L']
const votes = new Map()
let result = null, round = 1

function reset(){
  round++
  result = null
  for(const client of votes.keys()) votes.set(client,null)
}
function sync(){
  if (!votes.size) return reset()
  const submitted = [...votes.values()].filter(Boolean)
  if (!result && submitted.length === votes.size){
    result = sizes.map(size=>submitted.filter(v=>v===size).length)
    for(const client of votes.keys()) votes.set(client,null)
  }
  for(const [client,mine] of votes){
    client.send(JSON.stringify({round,online:votes.size,done:result?0:submitted.length,mine,result}))
  }
}
sockets.on('connection',client=>{
  client.on('error',()=>client.terminate())
  client.alive=true
  client.on('pong',()=>client.alive=true)
  client.on('close',()=>{votes.delete(client); sync()})
  client.on('message',raw=>{
    let data
    try {data=JSON.parse(raw.toString())} catch {return}
    if(data?.round!==round) return
    if(data.reset===true) reset()
    else if(!result && sizes.includes(data.vote)) votes.set(client,data.vote)
    else return
    sync()
  })
  votes.set(client,null)
  sync()
})
setInterval(()=>{
  for(const client of votes.keys()){
    if(!client.alive) client.terminate()
    else {client.alive=false; client.ping()}
  }
},15000).unref()
server.listen(process.env.PORT||3000,()=>console.log('Listening on port',server.address().port))
