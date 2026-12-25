import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { themeCSS } from './adapter.ts'
const read = (p:string)=>readFileSync(new URL('../'+p,import.meta.url),'utf8')
export function validate() {
  const manifest=JSON.parse(read('ludvig.json'))
  assert.deepEqual(manifest,JSON.parse(read('ludvig.yaml')))
  const schema=JSON.parse(read('runtime/schema.json'))
  for(const key of schema.required) assert.ok(Object.hasOwn(manifest,key),key)
  assert.equal(manifest.id,schema.properties.id.const)
  assert.equal(manifest.output,schema.properties.output.const)
  assert.match(manifest.version,new RegExp(schema.properties.version.pattern))
  for(const [k,v] of Object.entries(manifest.design)) {
    assert.equal(v,schema.properties.design.properties[k].const)
    assert.ok(Object.keys(JSON.parse(read(String(v)))).length)
  }
  const theme=JSON.parse(read(manifest.design.theme))
  for(const name of ['paper','ink']) {
    assert.deepEqual(Object.keys(theme[name]).sort(),Object.keys(theme.ink).sort())
    for(const value of Object.values(theme[name]))assert.match(String(value),/^#[\da-f]{6}$/i)
  }
  const css=read('../'+manifest.output)
  const html=read('../site/index.html')
  assert.ok(css.startsWith(themeCSS(theme)),'Regenerate the theme prelude with themeCSS')
  assert.ok(html.includes('data-theme="'+manifest.defaultTheme+'"'))
  const layout=JSON.parse(read(manifest.design.layout))
  for(const value of Object.values(layout))assert.ok(css.includes(String(value)),String(value))
  return true
}
