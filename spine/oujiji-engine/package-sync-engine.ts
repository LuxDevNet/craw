import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const read=(path:string)=>readFileSync(path,'utf8')
const json=(path:string)=>JSON.parse(read(path))
export function check(){assert.deepEqual(json('package.json').dependencies,json('spine/modules/dependencies.json'));assert.equal(json('package.json').bin.craw,'./bin/craw.js')}
