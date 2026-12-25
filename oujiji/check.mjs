for(const name of ["docs","spine","ludvig","testing","package-sync","core-app"]){
 const engine=await import('../spine/oujiji-engine/'+name+'-engine.ts')
 engine.check()
 console.log('PASS',name)
}
