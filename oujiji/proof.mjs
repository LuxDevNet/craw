import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {existsSync} from 'node:fs'
assert.equal(existsSync('node_modules'),false,'Run before installing packages')
for(const url of ['https://example.com/','https://example.org/']){
 const result=spawnSync(process.execPath,['bin/craw.js','direct',url],{encoding:'utf8',timeout:65000,env:{PATH:process.env.PATH}})
 const parsed=JSON.parse(result.stdout)
 console.log(JSON.stringify({commit:process.env.GITHUB_SHA,url,exit:result.status,node:process.version,env:['PATH'],node_modules:false,sha256:createHash('sha256').update(result.stdout).digest('hex'),...parsed}))
 assert.equal(result.status,0)
 assert.match(parsed.records[0].title,/Example Domain/i)
 assert.match(parsed.records[0].text,/documentation/i)
}
