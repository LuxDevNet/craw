import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const read=(path:string)=>readFileSync(path,'utf8')
const json=(path:string)=>JSON.parse(read(path))
export function check(){for(const path of json('spine/modules/tokens.json'))assert.ok(Object.keys(json(path)).length)}
