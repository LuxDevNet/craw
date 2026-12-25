const $ = id => document.getElementById(id)
const base = '/api/v1'
const labels = {'craw.scrape':'Scrape','unjobbed.run':'Unjobbed','kirby.run':'Kirby','noa.ask':'NOA','memory.search':'Recall','memory.add':'Remember'}
const historyRows = new Map()
const last = new Set(['cancelled','partial','succeeded','failed'])
let flow = 'craw.scrape', mode = 'table', token = '', data = null
let executors = [], active = null, timer = 0, seq = 0, generation = 0, submitting = false
function el(tag, text, cls) {
  const n = document.createElement(tag)
  if (text !== undefined) n.textContent = text
  if (cls) n.className = cls
  return n
}
const arr = x => Array.isArray(x) ? x : []
const pretty = x => JSON.stringify(x, null, 2)
function pressed(id, value) {
  for (const b of $(id).querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.value === value))
}
async function request(path, method = 'GET', body) {
  if (!/^https?:$/.test(location.protocol)) throw Error('Serve this site from the Craw runtime.')
  const headers = { Accept: 'application/json' }
  if (token && path.startsWith(base+'/')) headers.Authorization = 'Bearer ' + token
  if (body) headers['Content-Type'] = 'application/json'
  const response = await fetch(path,{
    method, headers, body: body && JSON.stringify(body), cache:'no-store', mode:'same-origin',
    credentials:'same-origin', redirect:'error', signal:AbortSignal.timeout(method==='POST'?120000:15000)
  })
  const value = await response.json().catch(()=>null)
  if (!response.ok || !value) throw Error(typeof value?.error==='string' ? value.error : 'Runtime request failed ('+response.status+')')
  return value
}
function plugins(items) {
  $('catalog').replaceChildren()
  $('num-plugins').textContent = items.length
  if (!items.length) $('catalog').append(el('p','No manifests available.'))
  for (const p of items) {
    const card = el('article')
    const meta = [p.kind,p.vertical,p.version?'v'+p.version:''].filter(Boolean).join(' / ')
    card.append(el('small',meta),el('h3', p.title || p.name || p.id),el('p',p.description||arr(p.endpoints).join(' · ')))
    const workflow = p.workflow || ({'craw':'craw.scrape','craw-jobs':'unjobbed.run','unjobbed':'unjobbed.run','kirby':'kirby.run','noa':'noa.ask'})[p.id]
    if (Object.hasOwn(labels,workflow)) {
      const b = el('button','Configure '+labels[workflow]+' ↗')
      b.onclick=()=>jump(workflow)
      card.append(b)
    }
    if (p.homepage) {
      try {
        const url = new URL(p.homepage)
        if (url.protocol==='https:' && !url.username && !url.password) {
          const a = el('a','Homepage ↗')
          a.href = url.href
          a.rel = 'noreferrer'
          card.append(a)
        }
      } catch {}
    }
    $('catalog').append(card)
  }
}
function sync() {
  const available = executors.filter(x=>x.available===true && arr(x.workflows).includes(flow))
  const select = $('executor')
  const saved = select.value
  select.replaceChildren()
  for (const ex of available) select.add(new Option(ex.label || ex.id,ex.id))
  if (available.some(x=>x.id===saved)) select.value = saved
  if (!available.length) select.add(new Option('No available executor',''))
  select.disabled = !available.length
  const ex = available.find(x=>x.id===select.value)
  const max = Number.isSafeInteger(ex?.maxShards) && ex.maxShards>0 ? ex.maxShards : 1
  $('shards').max = max
  $('shards').value = Math.max(1,Math.min(max,Number($('shards').value)||1))
  $('shards').readOnly = max===1
  $('config').disabled = submitting || !!active
  $('submit').disabled = !ex || submitting || !!active
  $('cancel').hidden = !active
  $('executor-link').textContent = ex ? 'Executors ↗' : 'Connect ↗'
  for(const id of ['credentials','clear','refresh']) {
    if(id==='credentials') for(const n of $(id).elements)n.disabled=!!active || submitting
    else $(id).disabled = !!active || submitting
  }
}
async function discover() {
  const g = ++generation
  $('connection').textContent = 'Checking runtime…'
  $('num-executors').textContent = '—'
  executors = []
  sync()
  $('providers').replaceChildren()
  const [caps,feed] = await Promise.allSettled([request(base+'/capabilities'),request('/plugins.json')])
  if(g!==generation) return
  const merged = new Map()
  for (const p of [...arr(feed.value?.plugins),...arr(caps.value?.plugins)]) {
    if (typeof p?.id==='string') merged.set(p.id,{...merged.get(p.id),...p})
  }
  plugins([...merged.values()])
  if(Array.isArray(caps.value?.executors)){
    executors = caps.value.executors.filter(x=>typeof x?.id==='string' && x.id.length>0)
    $('connection').textContent = 'API connected'
    $('num-executors').textContent = executors.filter(x=>x.available===true).length
    for(const ex of executors) {
      const d = el('div',undefined,'provider')
      d.append(el('strong',ex.label || ex.id), el('small',ex.available===true ? arr(ex.workflows).join(' · ') : 'Unavailable'))
      $('providers').append(d)
    }
  } else {
    $('connection').textContent='Connect runtime ↗'
    $('providers').append(el('p',caps.reason?.message || 'Invalid runtime response.','pad'))
  }
  sync()
}
function choose(value) {
  flow=value
  pressed('workflows',value)
  for (const field of document.querySelectorAll('[data-flow]')) field.disabled = field.hidden = field.dataset.flow!==flow
  $('message').textContent=''
  sync()
}
function jump(value) {
  if(!active&&!submitting) choose(value)
  else $('message').textContent='Finish the current run to switch workflows.'
  location.hash='workspace'
}
function parts(id,sep=',') {
  return [...new Set($(id).value.split(sep).map(s=>s.trim()).filter(Boolean))]
}
function http(value) {
  const u = new URL(value)
  if(!['http:','https:'].includes(u.protocol)||u.username||u.password) throw Error('Enter public HTTP(S) URLs without credentials.')
  return u.href
}
function build() {
  let input
  if (flow==='craw.scrape') {
    const startUrls=parts('targets',/\r?\n/).map(http)
    const maxPages=Number($('pages').value)
    if(!startUrls.length || startUrls.length>maxPages) throw Error('Enter between 1 and '+maxPages+' URLs.')
    input={startUrls,maxPages,maxRecords:Number($('records').value)}
  } else if(flow==='unjobbed.run'){
    const sources=parts('sources'),companyBoards=parts('boards')
    if(!sources.length&&!companyBoards.length) throw Error('Enter a source or company board.')
    input={keywords:$('keywords').value.trim(),location:$('location').value.trim(),sources,companyBoards,maxResultsPerSource:Number($('limit').value)}
  } else if(flow==='kirby.run') {
    input={url:$('target').value.trim()}
    if(!input.url) throw Error('Enter a repository URL or local alias.')
  } else if(flow==='memory.search'){
    input={query:$('query').value.trim()}
    if(!input.query)throw Error('Enter a search term.')
  } else if(flow==='memory.add'){
    input={text:$('note').value.trim()}
    if(!input.text)throw Error('Enter a note.')
  } else {
    input={prompt:$('prompt').value.trim()}
    if(!input.prompt) throw Error('Enter a question for NOA.')
  }
  return {workflow:flow,executorId:$('executor').value||'auto',shards:Number($('shards').value),input}
}
function aggregate(rows, key) {
  const counts=new Map()
  for(const row of rows) {
    const name=String(row?.[key]??'Unknown')
    counts.set(name,(counts.get(name)||0)+1)
  }
  return [...counts].sort((a,b)=>b[1]-a[1])
}
function bars(root, counts) {
  const peak = counts[0]?.[1]||1
  for (const [key,value] of counts) {
    const line=el('div',undefined,'chartline')
    const label=el('b',key)
    label.title=key
    const meter=el('meter')
    meter.max=peak
    meter.value=value
    meter.setAttribute('aria-label',key)
    line.append(label,meter,el('span',value))
    root.append(line)
  }
}
function paint() {
  pressed('modes',mode)
  const root=$('output')
  const rows=arr(data?.records)
  $('filters').hidden=mode==='json'||!rows.length
  $('group').hidden=mode!=='chart'
  root.replaceChildren()
  if(!data) return root.append(el('p','Start a run or preview its request.','empty'))
  if(mode==='json') return root.append(el('pre',pretty(data)))
  if(!rows.length) return root.append(el('p','No records in this response. Open JSON for details.','empty'))
  const filter=$('filter').value.toLowerCase()
  const matches=filter ? rows.filter(x=>JSON.stringify(x).toLowerCase().includes(filter)) : rows
  if(!matches.length) return root.append(el('p','No matching records.','empty'))
  if(mode==='chart') return bars(root,aggregate(matches,$('group').value))
  root.append(el('p',matches.length+' matching records'))
  for (const [i,row] of matches.slice(0,250).entries()) {
    const d = el('details')
    d.append(el('summary',row?.title||row?.name||row?.url||row?.text||'Record '+(i+1)))
    d.ontoggle=()=>{if(d.open&&!d.querySelector('pre'))d.append(el('pre',pretty(row)))}
    root.append(d)
  }
  if(matches.length>250) root.append(el('p','Showing the first 250. Export JSON for all records.'))
}
function show(value, title, initialMode) {
  data=value
  mode=initialMode
  $('result-title').textContent=title
  $('state').textContent=value.status||'Preview'
  $('copy').disabled=$('export').disabled=false
  $('filter').value=''
  $('notice').textContent=''
  const group=$('group')
  group.replaceChildren()
  const fields = new Set(['source','extractedBy','kind','company','status'])
  for(const r of arr(data.records).slice(0,100)) if(r && typeof r==='object') for(const [k,v] of Object.entries(r))if(['number','string','boolean'].includes(typeof v))fields.add(k)
  for(const field of fields)if(arr(data.records).some(r=>r?.[field]!=null))group.add(new Option('By '+field,field))
  paint()
}
function record(run) {
  const item={run,flow,executor:$('executor').value}
  historyRows.set(run.id,item)
  const rows=[...historyRows.values()].reverse()
  $('num-runs').textContent=rows.length
  $('num-records').textContent=rows.reduce((n,r)=>n+arr(r.run.records).length,0)
  $('status-bars').replaceChildren()
  bars($('status-bars'),aggregate(rows.map(r=>r.run),'status'))
  $('history').replaceChildren()
  for(const entry of rows) {
    const b=el('button',undefined,'history')
    const left=el('span',labels[entry.flow]+' · '+entry.executor)
    left.append(el('small',entry.run.id))
    b.append(left,el('span',entry.run.status+' · '+arr(entry.run.records).length+' records'))
    b.onclick=()=>{show(entry.run,labels[entry.flow],arr(entry.run.records).length?'table':'json');location.hash='workspace'}
    $('history').append(b)
  }
  if(!data||!active||data?.id===run.id||last.has(run.status))show(run,labels[flow],arr(run.records).length?'table':'json')
}
function check(run) {
  if(typeof run.id!=='string'||!run.id||['.','..'].includes(run.id)||typeof run.status!=='string'||(active&&run.id!==active))throw Error('Invalid run response.')
  return run
}
function accept(run) {
  check(run)
  clearTimeout(timer)
  active=last.has(run.status)?null:run.id
  record(run)
  $('retry').hidden=true
  $('message').textContent=active?'Active run · '+active:arr(run.errors).length?'Review errors in the JSON response.':''
  if(active)timer=setTimeout(()=>poll(),2000)
  sync()
}
async function poll(method='GET') {
  if(!active)return
  const ticket=++seq
  clearTimeout(timer)
  $('retry').hidden=true
  $('cancel').disabled=method==='DELETE'
  try {
    const run=await request(base+'/runs/'+encodeURIComponent(active),method)
    if(ticket===seq)accept(run)
  }catch(e){
    if(ticket===seq){
      $('message').textContent=e.message+' · Check run '+active+' before starting another.'
      $('retry').hidden=false
    }
  }finally{if(ticket===seq)$('cancel').disabled=false}
}
$('composer').onsubmit=async event=>{
  event.preventDefault()
  if(active||submitting||$('submit').disabled)return
  let body
  try{body=build()}catch(e){$('message').textContent=e.message;return}
  submitting=true
  sync()
  $('message').textContent='Submitting…'
  try{
    const run=check(await request(base+'/runs','POST',body))
    data=null
    accept(run)
  }catch(e){$('message').textContent=e.message+' · Check the runtime before retrying.'}
  finally{submitting=false;sync()}
}
$('preview').onclick=()=>{
  if(!$('composer').reportValidity())return
  try{show(build(),'Request','json');$('message').textContent=''}
  catch(e){$('message').textContent=e.message}
}
$('cancel').onclick=()=>poll('DELETE')
$('retry').onclick=()=>poll()
$('copy').onclick=async()=>{
  try{await navigator.clipboard.writeText(pretty(data));$('notice').textContent='Copied JSON.'}
  catch{$('notice').textContent='Clipboard unavailable. Use Export JSON.'}
}
$('export').onclick=()=>{
  const url=URL.createObjectURL(new Blob([pretty(data)],{type:'application/json'}))
  const a=el('a')
  a.href=url
  a.download='craw-'+(data.id||'request')+'.json'
  a.click()
  setTimeout(()=>URL.revokeObjectURL(url),10000)
}
$('credentials').onsubmit=e=>{
  e.preventDefault()
  const next=$('token').value.trim()
  if (next!==token) forget()
  if(next && location.protocol!=='https:'&&!['localhost','127.0.0.1','[::1]'].includes(location.hostname)){
    $('connection').textContent='HTTPS required'
    return
  }
  token=next
  $('token').value=''
  discover()
}
function forget(){
  historyRows.clear()
  data=null
  $('history').replaceChildren(el('p','Completed and active runs appear here.','pad'))
  $('num-runs').textContent=$('num-records').textContent='0'
  $('status-bars').textContent='No activity yet'
  $('copy').disabled=$('export').disabled=true
  $('state').textContent='Ready'
  $('result-title').textContent='Output'
  $('notice').textContent=$('message').textContent=''
  $('composer').reset()
  paint()
}
$('clear').onclick=()=>{
  forget()
  token=''
  $('token').value=''
  generation++
  executors=[]
  $('providers').replaceChildren()
  $('connection').textContent='Disconnected'
  $('num-executors').textContent='—'
  sync()
}
$('install').onclick=async()=>{
  try{await navigator.clipboard.writeText('npm i -g @agnamo/craw');$('install-label').textContent='Copied'}
  catch{$('install-label').textContent='Select text'}
  setTimeout(()=>$('install-label').textContent='Copy',2000)
}
$('refresh').onclick=discover
$('executor').onchange=sync
$('filter').oninput=paint
$('group').onchange=paint
$('agent').onclick=()=>jump('noa.ask')
for(const b of $('workflows').querySelectorAll('button'))b.onclick=()=>choose(b.value)
for(const b of $('modes').querySelectorAll('button'))b.onclick=()=>{mode=b.value;paint()}
$('theme').onclick=()=>{
  const paper=document.documentElement.dataset.theme==='paper'
  document.documentElement.dataset.theme=paper?'ink':'paper'
  $('theme').textContent=paper?'Ink × Lime':'Paper × Rose'
  render()
}
discover()

const canvas=$('globe'),ctx=canvas.getContext('2d')
const motion=matchMedia('(prefers-reduced-motion: reduce)')
let spin=0, stamp=0
const points=Array.from({length:2200},(_,i)=>{
  const y=1-2*(i+.5)/2200, r=Math.sqrt(1-y*y), a=i*2.39996323
  return [r*Math.cos(a),y,r*Math.sin(a)]
})
function render() {
  if(!ctx)return
  const scale=Math.min(2,devicePixelRatio||1)
  const width=canvas.clientWidth,height=canvas.clientHeight
  if(!width||!height)return
  if(canvas.width!==Math.round(width*scale)||canvas.height!==Math.round(height*scale)){
    canvas.width=Math.round(width*scale)
    canvas.height=Math.round(height*scale)
  }
  const style=getComputedStyle(document.documentElement)
  const color=k=>style.getPropertyValue('--'+k).trim()
  ctx.setTransform(scale,0,0,scale,0,0)
  ctx.clearRect(0,0,width,height)
  ctx.translate(width/2,height/2)
  const r=Math.min(width*.36,height*.403)
  ctx.rotate(-.32)
  const cs=Math.cos(spin),sn=Math.sin(spin)
  const grad=ctx.createRadialGradient(0,0,r*.2,0,0,r*1.24)
  grad.addColorStop(0,color('glow'))
  grad.addColorStop(1,color('glow')+'00')
  ctx.fillStyle=grad
  ctx.globalAlpha=.52
  ctx.fillRect(-r*1.3,-r*1.3,r*2.6,r*2.6)
  ctx.fillStyle=color('accent')
  for (let i=0;i<points.length;i++) {
    const [x,y,z]=points[i],depth=x*sn+z*cs
    if(depth<-.15)continue
    const px=r*(x*cs-z*sn),py=y*r
    const size=Math.max(.7,r/106)*(1+depth*.4)
    ctx.globalAlpha=.28+depth*.6
    ctx.fillRect(px,py,size,size)
  }
  for (let i=0;i<3;i++){
    const a=spin*(i+1)+i*2
    const rx=r*(1.27+i*.04),ry=r*(.31+i*.09)
    ctx.save()
    ctx.rotate(i*.53-.53)
    ctx.globalAlpha=.47
    ctx.strokeStyle=color(i===1?'accent':'fg')
    ctx.lineWidth=.8
    ctx.beginPath()
    ctx.ellipse(0,0,rx,ry,0,0,Math.PI*2)
    ctx.stroke()
    ctx.globalAlpha=1
    ctx.fillStyle=color('accent')
    ctx.shadowColor=color('accent')
    ctx.shadowBlur=12
    ctx.beginPath()
    ctx.arc(rx*Math.cos(a),ry*Math.sin(a),Math.max(2,r*.025),0,Math.PI*2)
    ctx.fill()
    ctx.restore()
  }
}
function frame(t){
  if(t-stamp>60){
    if(!motion.matches&&scrollY<canvas.offsetHeight+140){spin+=.008;render()}
    stamp=t
  }
  requestAnimationFrame(frame)
}
window.addEventListener('resize',render)
window.addEventListener('pointermove',e=>{
  if(!motion.matches)document.body.style.setProperty('--x',18+e.clientX/innerWidth*19+'%')
},{passive:true})
render()
requestAnimationFrame(frame)
