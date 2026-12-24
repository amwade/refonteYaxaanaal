import {test} from 'node:test'
import assert from 'node:assert/strict'
import {carte} from './compteur.mjs'
const x={online:true,powerKw:1.5,phases:[{kw:0.5,kva:0.6},{kw:0},{kw:1}],today:{coverage:78,kwh:9}}
test('unités et phases',()=>{const c=carte(x);assert.equal(c.total,1500);assert.equal(c.phases[0].s,600);assert.equal(c.phases[1].p,0);assert.equal(c.triphase,true)})
test('absence de relevé',()=>{assert.equal(carte().total,null);assert.equal(carte(x).phases[0].pf,null)})
test('hors ligne',()=>{const c=carte({...x,online:false});assert.equal(c.total,null);assert.equal(c.energie,9);assert.deepEqual(c.phases,[])})
test('couverture nulle',()=>assert.equal(carte({...x,today:{coverage:0,kwh:0}}).energie,null))
test('une seule phase reçue',()=>assert.equal(carte({...x,phases:[{kw:1}]}).triphase,false))
