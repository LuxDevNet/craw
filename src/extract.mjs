export function extract(html){
  function clean(value){
    return value.replace(/<[^>]+>/g,' ').replace(/&(amp|lt|gt|quot|apos|nbsp|#39);/gi,(_,k)=>({amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' ','#39':"'"}[k.toLowerCase()])).replace(/\s+/g,' ').trim()
  }
  const title=clean(html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1]||'').slice(0,500)
  const text=clean(html.replace(/<!--[\s\S]*?-->/g,' ').replace(/<(head|script|style|noscript|svg|template)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,' ')).slice(0,64000)
  return {title,text}
}
export function allowed(txt,path){
  const groups=[]
  let g
  for(const line of txt.split(/\r?\n/)){
    const m=line.split('#')[0].match(/^\s*([\w-]+)\s*:\s*(.*?)\s*$/)
    if(!m)continue
    const key=m[1].toLowerCase(),v=m[2]
    if(key==='user-agent'){
      if(!g||g.rules.length){g={agents:[],rules:[]};groups.push(g)}
      g.agents.push(v.toLowerCase())
    }else if(g&&['allow','disallow'].includes(key)&&v)g.rules.push({v,allow:key==='allow'})
  }
  const agent=groups.some(g=>g.agents.includes('craw'))?'craw':'*'
  let best=-1,permit=true
  for(const group of groups.filter(g=>g.agents.includes(agent)))for(const {v,allow} of group.rules){
    const end=v.endsWith('$'),parts=(end?v.slice(0,-1):v).split('*')
    let pos=0,ok=true
    for(let i=0;i<parts.length;i++){
      const at=path.indexOf(parts[i],pos)
      if(at<0||(!i&&at!==0)){ok=false;break}
      pos=at+parts[i].length
    }
    if(ok&&(!end||path.endsWith(parts.at(-1)))&&(v.length>best||v.length===best&&allow)){best=v.length;permit=allow}
  }
  return permit
}
