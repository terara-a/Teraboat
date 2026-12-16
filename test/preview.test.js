const {test}=require('node:test')
const assert=require('node:assert/strict')
const vm=require('node:vm')
const html=require('node:fs').readFileSync(__dirname+'/../docs/index.html','utf8')
const script=html.slice(html.indexOf('function startVoting()'),html.lastIndexOf('</script>'))

function load(userAgent,prerendering=false){
  const ui={online:{},hint:{},joinButton:{hidden:true}}
  const document={prerendering,addEventListener(type,fn){this[type]=fn}}
  let connections=0
  vm.runInNewContext(script,{document,navigator:{userAgent},$:id=>ui[id],connect(){connections++}})
  return {document,ui,count:()=>connections}
}

test('preview clients stay out until explicit participation',()=>{
  for(const agent of ['Googlebot/2.1','Slackbot-LinkExpanding 1.0','facebookexternalhit/1.1','HeadlessChrome/130','OAI-SearchBot/1.0']){
    const tab=load(agent)
    assert.equal(tab.count(),0,agent)
    assert.equal(tab.ui.joinButton.hidden,false)
    tab.ui.joinButton.onclick()
    assert.equal(tab.count(),1)
  }
})

test('ordinary browsers connect automatically after prerendering',()=>{
  const browser='Mozilla/5.0 Chrome/130.0 Safari/537.36'
  assert.equal(load(browser).count(),1)
  const tab=load(browser,true)
  assert.equal(tab.count(),0)
  tab.document.prerendering=false
  tab.document.prerenderingchange()
  assert.equal(tab.count(),1)
})
