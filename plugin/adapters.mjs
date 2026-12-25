import { execFile, spawn } from 'node:child_process'
import { promisify } from 'node:util'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir, homedir } from 'node:os'
import { join, dirname, isAbsolute } from 'node:path'
import { randomUUID } from 'node:crypto'
import { isIP } from 'node:net'
import { pathToFileURL } from 'node:url'

const runFile = promisify(execFile)
const feeds = ['remoteok', 'remotive', 'himalayas', 'weworkremotely', 'hackernews']
const packages = {
  'noa.ask': ['CRAW_NOA_ROOT', 'noa-agent', 'bin/noa.js'],
  'kirby.run': ['CRAW_KIRBY_ROOT', '@agnamo/kirby', 'bin/kirby.js'],
  'unjobbed.run': ['CRAW_UNJOBBED_ROOT', 'unjobbed', 'src/main.ts']
}
const providers = {
  boat: ['Boat', 'https://boat.dev/api/v1/sandboxes/', 'BOAT_SANDBOX_ID', 'BOAT_API_KEY'],
  agent37: ['Agent 37', 'https://sandbox.agent37.app/v1/instances/', 'AGENT37_INSTANCE_ID', 'AGENT37_API_KEY']
}

function requireValue(ok, msg) {
  if (!ok) throw new Error(msg)
}
function str(x, max, optional = false) {
  requireValue(typeof x === 'string' && x.length <= max && !x.includes('\0') && (optional || x.trim()), 'Invalid text input')
  return x.trim()
}
function limit(x, max) {
  requireValue(Number.isInteger(x) && x >= 1 && x <= max, 'Limit out of range')
  return x
}
function model() {
  const id = process.env.CRAW_NOA_MODEL || process.env.NOA_MODEL
  if (!id || !/^[\w-]+\/[\w.\/:-]+$/.test(id) || /^mock\//i.test(id)) return null
  const provider = id.split('/')[0].toUpperCase().replaceAll('-', '_')
  const key = 'NOA_' + provider + '_KEY'
  const value = process.env[key] || process.env[provider + '_API_KEY']
  if (!value && !['OLLAMA','LMSTUDIO','VLLM'].includes(provider)) return null
  return { id, env: value ? { [key]: value } : {} }
}
async function plugin(id, interactive = false) {
  const [variable, name, file] = packages[id]
  try {
    let root = process.env[variable]
    if (!root) {
      const req = createRequire(import.meta.url)
      for (const dir of req.resolve.paths(name) || []) {
        const candidate = join(dir, name)
        try {
          if ((await stat(join(candidate, 'package.json'))).isFile()) {
            root = candidate
            break
          }
        } catch {}
      }
    }
    if (!isAbsolute(root)) return null
    const meta = JSON.parse(await readFile(join(root,'package.json'), 'utf8'))
    const entry = join(root, file)
    if (meta.name !== name || !(await stat(entry)).isFile()) return null
    if (id === 'noa.ask') {
      const [major, minor] = process.versions.node.split('.').map(Number)
      if ((!interactive && !model()) || major < 22 || (major === 22 && minor < 18)) return null
    }
    const loader = id === 'unjobbed.run' ? pathToFileURL(createRequire(entry).resolve('tsx')).href : null
    return { entry, loader }
  } catch { return null }
}
export async function interactiveNoa(args = []) {
  const help = args.length === 1 && ['--help','-h'].includes(args[0])
  requireValue(!args.length || help, 'Use craw noa for interactive mode or craw ask PROMPT for a single question')
  requireValue(help || (process.stdin.isTTY && process.stdout.isTTY), 'Open a terminal to use craw noa, or use craw ask with a configured model')
  const pkg = await plugin('noa.ask', true)
  requireValue(pkg, 'Install noa-agent with Node 22.18+ or select CRAW_NOA_ROOT')
  const env = { ...process.env }
  for (const key of Object.keys(env)) if (/^(CRAW_|BOAT_|AGENT37_)/.test(key)) delete env[key]
  if (process.env.CRAW_NOA_MODEL) env.NOA_MODEL = process.env.CRAW_NOA_MODEL
  await new Promise((resolve,reject)=>{
    const child = spawn(process.execPath, help ? [pkg.entry, "--help"] : [pkg.entry], {stdio:'inherit', env})
    child.once('error', reject)
    child.once('close', code=>{ process.exitCode=code ?? 1; resolve() })
  })
}

const memoryFlows = ['memory.add','memory.search']
function memoryModules() {
  const db = import.meta.resolve('@agnamo/cognitium/db')
  return [db,new URL('memory.js',db)]
}
async function hasMemory() {
  try {
    const [major,minor] = process.versions.node.split('.').map(Number)
    if (!(major >= 24 || (major === 22 && minor >= 18))) return false
    for (const target of memoryModules()) if (!(await stat(new URL(target))).isFile()) return false
    return true
  } catch { return false }
}

async function memory(workflow, input, signal) {
  const adding = workflow === 'memory.add'
  const text = adding ? str(input.text, 8000) : str(input.query, 512)
  const scope = process.env.CRAW_MEMORY_SCOPE || 'default'
  requireValue(/^[a-zA-Z0-9_-]{1,64}$/.test(scope), 'Invalid CRAW_MEMORY_SCOPE')
  const dir = process.env.CRAW_MEMORY_DIR || join(homedir(),'.craw')
  requireValue(isAbsolute(dir), 'CRAW_MEMORY_DIR must be absolute')
  requireValue(await hasMemory(), 'Install @agnamo/cognitium and use Node 22.18 or 24+')
  const [dbUrl,memoryUrl] = memoryModules()
  const [{connect,tx},{write}] = await Promise.all([import(dbUrl),import(memoryUrl.href)])
  await mkdir(dir,{recursive:true,mode:0o700})
  signal.throwIfAborted()
  const db = connect(join(dir,'memory.sqlite3'))
  try {
    db.exec('PRAGMA busy_timeout=3000')
    db.exec('CREATE TABLE IF NOT EXISTS craw_notes (memory_id INTEGER PRIMARY KEY REFERENCES memory(id) ON DELETE CASCADE, scope TEXT NOT NULL, created TEXT NOT NULL)')
    const projection = 'SELECT m.id,m.statement AS text,n.created FROM craw_notes n JOIN memory m ON m.id=n.memory_id WHERE n.scope=?'
    if (!adding) {
      const rows=db.prepare(projection+' AND instr(lower(m.statement),lower(?))>0 ORDER BY m.id DESC LIMIT 50').all(scope,text)
      return {records:rows,errors:[]}
    }
    const note=tx(db,()=>{
      const subject = JSON.stringify(['craw',scope,randomUUID()])
      const saved = write(db,{kind:'fact',statement:text,subject,scope:'next_turn',source_path:subject,check:'memory_read',writer:'craw',session:scope})
      db.prepare('INSERT INTO craw_notes(memory_id,scope,created) VALUES(?,?,?)').run(saved.id,scope,new Date().toISOString())
      const row=db.prepare(projection+' AND m.id=?').get(scope,saved.id)
      requireValue(row,'Cognitium did not return the stored note')
      return row
    })
    return {records:[note],errors:[]}
  } catch {
    throw new Error('Cognitium operation failed. Verify the store permissions and installed engine version.')
  } finally { db.close() }
}
function vmConfig(id) {
  const [label, base, envId, envKey] = providers[id]
  const instance = process.env[envId] || ''
  const key = process.env[envKey]
  const boat = id === 'boat'
  const valid = boat ? /^bx_[23456789abcdefghjkmnpqrstuvwxyz]{8}$/.test(instance) : /^[a-zA-Z0-9_-]{1,80}$/.test(instance)
  return {
    label, available: valid && !!key,
    url: base + instance + (boat ? '/commands' : '/exec'),
    auth: boat ? { Authorization: 'Bearer ' + key } : { 'X-Agent37-Key': key }
  }
}
export async function discover() {
  const workflows = []
  for (const id of Object.keys(packages)) if (await plugin(id)) workflows.push(id)
  if (await hasMemory()) workflows.push(...memoryFlows)
  const executors = Object.keys(providers).map(id => {
    const { label, available } = vmConfig(id)
    return { id, label, available, kind:'vm', maxShards:1, workflows:['craw.scrape'] }
  })
  return { agent:'noa', workflows, executors }
}

async function jsonRequest(url, options) {
  const response = await fetch(url, { ...options, redirect:'error' })
  requireValue(response.ok, 'Provider returned HTTP ' + response.status)
  const parts = []
  let bytes = 0
  for await (const chunk of response.body) {
    bytes += chunk.byteLength
    requireValue(bytes <= 8 * 1024 * 1024, 'Provider response exceeds 8 MiB')
    parts.push(chunk)
  }
  try { return JSON.parse(Buffer.concat(parts).toString()) }
  catch { throw new Error('Invalid provider JSON') }
}

async function remote(id, input, signal) {
  const vm = vmConfig(id)
  requireValue(vm.available, 'Missing VM credentials or instance ID')
  const pages = limit(input.maxPages ?? 20, 20)
  const max = limit(input.maxRecords ?? 50, 50)
  requireValue(Array.isArray(input.startUrls) && input.startUrls.length > 0 && input.startUrls.length <= pages, 'Check target list or page limit')
  const urls = input.startUrls.map(raw => {
    const target = new URL(str(raw, 2048))
    requireValue(['http:', 'https:'].includes(target.protocol) && !target.username && !target.password && !target.port &&
      !isIP(target.hostname) && /^[\w.-]+\.[a-z]+$/i.test(target.hostname) &&
      !/\.(localhost|internal|local|test|lan|invalid)$/i.test(target.hostname), 'Expected a public DNS name')
    return "'" + target.href.replaceAll("'", "'\\''") + "'"
  })
  const command = 'craw direct ' + urls.join(' ')
  const payload = id === 'boat' ? { command, timeoutSeconds: 90 } : { command, name: randomUUID() }
  const reply = await jsonRequest(vm.url, {
    method:'POST', headers: { ...vm.auth, 'Content-Type':'application/json' }, body: JSON.stringify(payload), signal
  })
  requireValue((reply.exitCode ?? reply.exit_code) === 0 && !reply.truncated && !reply.stdoutTruncated &&
    !reply.timedOut && reply.success !== false && reply.ok !== false, 'Remote Craw failed or its output was truncated')
  let result
  try { result = JSON.parse(reply.stdout) } catch { throw new Error('VM must have Craw installed with direct JSON output') }
  requireValue(Array.isArray(result.records) && Array.isArray(result.errors), 'Invalid VM result')
  return { records: result.records.slice(0,max), errors: result.errors }
}

async function kirbyTarget(target, work, signal) {
  if (/^[a-zA-Z0-9_-]{1,64}$/.test(target)) {
    let dirs
    try { dirs = JSON.parse(process.env.CRAW_KIRBY_TARGETS || '{}') }
    catch { throw new Error('Check CRAW_KIRBY_TARGETS') }
    requireValue(dirs && Object.hasOwn(dirs,target) && typeof dirs[target] === 'string' && isAbsolute(dirs[target]), 'Unknown Kirby target alias')
    return dirs[target]
  }
  const match = /^https:\/\/github\.com\/([\w-]+)\/([a-zA-Z0-9_-][\w.-]*)\/?$/.exec(target)
  requireValue(match, 'Use a target alias or https://github.com/owner/repo')
  const [,owner,repo] = match
  const url = 'https://api.github.com/repos/' + owner + '/' + repo + '/git/trees/HEAD?recursive=1'
  const res = await jsonRequest(url, { signal, headers:{ Accept:'application/vnd.github+json', 'User-Agent':'Craw-Kirby' } })
  requireValue(Array.isArray(res.tree) && !res.truncated && res.tree.length <= 8000, 'GitHub tree is incomplete or too large')
  const dir = join(work, 'target')
  await mkdir(dir)
  for (const file of res.tree) {
    signal.throwIfAborted()
    if (file.type !== 'blob' || file.mode === '120000' ||
        !/(?:\.(?:[mc]?js|py|ps1|sh)|(?:^|\/)(?:package\.json|pyproject\.toml|requirements\.txt))$/i.test(file.path)) continue
    const parts = file.path.split('/')
    requireValue(parts.length <= 32 && parts.every(p => p.length <= 180 && !/[. ]$/.test(p) &&
      /^[a-zA-Z0-9_. @+-]+$/.test(p) && !/^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i.test(p)), 'Unsupported target filename')
    const path = join(dir, ...parts)
    await mkdir(dirname(path), { recursive:true })
    await writeFile(path, '', { flag:'wx' })
  }
  return dir
}

function jobInput(input) {
  const sources = input.sources ?? feeds
  const boards = input.companyBoards ?? []
  requireValue(Array.isArray(sources) && sources.every(s => feeds.includes(s)), 'Unsupported feed')
  requireValue(Array.isArray(boards) && boards.length <= 20 && boards.every(b => typeof b === 'string' &&
    /^(greenhouse|lever|ashby|smartrecruiters|jobvite|workable|breezy|recruitee):[a-zA-Z0-9_-]{1,80}$/.test(b)), 'Unsupported ATS board')
  requireValue(sources.length || boards.length, 'No job sources')
  return {
    sources:[...new Set(sources)], companyBoards:[...new Set(boards)],
    keywords:str(input.keywords ?? '', 200, true), location:str(input.location ?? '', 150, true),
    maxResultsPerSource:limit(input.maxResultsPerSource ?? 30, 100),
    remoteOnly:input.remoteOnly === true, minSalary:input.minSalary == null ? null : limit(input.minSalary, 100000000),
    maxConcurrency:2, maxRequestRetries:1, fetchDetails:false, stealthHeaders:false,
    outputPath:'jobs.json', outputFormat:'json'
  }
}

export async function invoke(workflow, input, executorId = 'local', signal) {
  const deadline = AbortSignal.timeout(120000)
  const stop = signal ? AbortSignal.any([deadline,signal]) : deadline
  stop.throwIfAborted()
  if (Object.hasOwn(providers,executorId) && workflow === 'craw.scrape') return remote(executorId, input, stop)
  if (executorId === 'local' && memoryFlows.includes(workflow)) return memory(workflow, input, stop)
  requireValue(executorId === 'local' && Object.hasOwn(packages,workflow), 'Unsupported adapter')
  const pkg = await plugin(workflow)
  requireValue(pkg, 'Configure ' + packages[workflow][0] + (workflow === 'noa.ask' ? ' and a real NOA_MODEL with local runtime or provider key' : ''))
  const cwd = await mkdtemp(join(tmpdir(), 'craw-'))
  const env = { HOME:cwd, USERPROFILE:cwd, NOA_HOME:join(cwd,'.noa'), NOA_DATA_DIR:join(cwd,'.noa') }
  for (const key of ['PATH','SystemRoot','TMPDIR','TEMP','TMP','LANG']) if (process.env[key]) env[key] = process.env[key]
  async function launch(args, extra = {}) {
    try {
      const {stdout} = await runFile(process.execPath, args, {
        cwd, env: { ...env, ...extra }, signal:stop, timeout:115000, killSignal:'SIGKILL',
        windowsHide:true, maxBuffer:8 * 1024 * 1024
      })
      return stdout
    } catch {
      stop.throwIfAborted()
      throw new Error('Plugin invocation failed. Check runtime, model, configuration and dependencies.')
    }
  }
  try {
    if (workflow === 'noa.ask') {
      const m = model()
      const prompt = str(input.prompt,12000)
      const result = JSON.parse(await launch([pkg.entry,'-m',m.id,'--read-only','--tools','now',
        '--no-mcp','--no-plugins','--max-turns','2','--json','-p',prompt],m.env))
      requireValue(result.ok === true && typeof result.content === 'string', 'NOA did not return an answer')
      return { records:[{ agent:'noa', model:m.id, content:result.content, usage:result.usage }], errors:[] }
    }
    if (workflow === 'kirby.run') {
      const target = str(input.url,300)
      const root = await kirbyTarget(target,cwd,stop)
      const scanned = JSON.parse(await launch([pkg.entry,'scan',root]))
      requireValue(Array.isArray(scanned.scripts), 'Invalid Kirby response')
      return { records:[{ target, scripts:scanned.scripts, packageManagers:scanned.packageManagers }], errors:[] }
    }
    const config = jobInput(input)
    const store = join(cwd,'storage','key_value_stores','default')
    await mkdir(store,{recursive:true})
    await writeFile(join(store,'INPUT.json'), JSON.stringify(config))
    await launch(['--import',pkg.loader,pkg.entry], { APIFY_LOCAL_STORAGE_DIR:join(cwd,'storage'), CRAWLEE_STORAGE_DIR:join(cwd,'storage') })
    const resultPath = join(cwd,'jobs.json')
    requireValue((await stat(resultPath)).size <= 16 * 1024 * 1024, 'Job export exceeds 16 MiB')
    const records = JSON.parse(await readFile(resultPath,'utf8'))
    const summary = JSON.parse(await readFile(join(store,'SUMMARY.json'),'utf8'))
    requireValue(Array.isArray(records) && records.length === summary.totalOutput, 'Incomplete job export')
    return { records, errors:Object.keys(summary.errors || {}).map(source=>({source,message:'Source returned errors'})) }
  } finally { await rm(cwd,{recursive:true,force:true,maxRetries:2}) }
}
