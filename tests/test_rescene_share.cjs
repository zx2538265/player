const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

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
