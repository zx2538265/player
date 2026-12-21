const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

test('stale entry updates once before interaction and never interrupts playback', async () => {
  const script = fs.readFileSync('rescene/remine.js','utf8');
  async function check(version, type='navigate', active=false, elapsed=500) {
    let reloads=0, requests=0;
    const control = {dataset:{},setAttribute(){},querySelector(){return {};}};
    const document = {
      currentScript:{src:'https://allenka.com/rescene/remine.js?v=1111111111111111'},
      body:{append(){}}, querySelector:()=>control, createElement:()=>control
    };
    const context = {
      document, URL, navigator:{userActivation:{hasBeenActive:active}},
      location:{reload(){reloads++;}},
      performance:{getEntriesByType:()=>[{type}],now:()=>elapsed},
      fetch:async (url,options)=>{
        if (url.pathname==='/rescene/version.json' && options.cache==='no-store') requests++;
        return {ok:true,json:async()=>({version})};
      }
    };
    vm.runInNewContext(script,context);
    await new Promise(resolve=>setImmediate(resolve));
    return [requests,reloads];
  }
  const next='2222222222222222';
  assert.deepEqual(await check(next),[1,1]);
  assert.deepEqual(await check('1111111111111111'),[1,0]);
  assert.deepEqual(await check(next,'reload'),[0,0]);
  assert.deepEqual(await check(next,'navigate',true),[1,0]);
  assert.deepEqual(await check(next,'navigate',false,6000),[1,0]);
  assert.deepEqual(await check('invalid'),[1,0]);
});

for (const site of ['rescene', 'song-tournament/rescene']) {
  test(site + ' shares the public entry URL and supports manual copy', async () => {
    const html = fs.readFileSync(site + '/index.html', 'utf8');
    const url = 'https://allenka.com/' + site + '/';
    assert.ok(html.includes('rel="canonical" href="' + url + '"'));
    assert.match(html, /id="invite".*data-title=.*data-description=/);
    assert.match(html, /src="[^"]*remine\.js"/);
    const trigger = {dataset:{}};
    const fields = new Map();
    const dialog = {
      setAttribute(){}, showModal(){this.open=true;}, close(){this.open=false;},
      querySelector(selector) {
        if (!fields.has(selector)) fields.set(selector, {focus(){}, select(){this.selected=true;}});
        return fields.get(selector);
      }
    };
    const document = {
      querySelector: s => s === '#invite' ? trigger : {href:url},
      createElement: () => dialog, body:{append(){}}
    };
    let copied;
    const navigator = {clipboard:{writeText: async value => {copied=value;}}};
    vm.runInNewContext(fs.readFileSync('rescene/remine.js','utf8'), {document,navigator});
    trigger.onclick();
    assert.equal(dialog.open,true);
    assert.equal(fields.get('input').value,url);
    await fields.get('[data-copy]').onclick();
    assert.equal(copied,url);
    navigator.clipboard = undefined;
    await fields.get('[data-copy]').onclick();
    assert.equal(fields.get('input').selected,true);
    fields.get('[data-close]').onclick();
    assert.equal(dialog.open,false);
  });
}
