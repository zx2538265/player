const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '../playback-progress.js'), 'utf8');
const key = id => 'yt-srt-progress-v1:' + id;

function setup(storageOverride) {
  const data = new Map(), calls = [], prompts = [];
  const storage = { getItem: k => data.get(k) ?? null, setItem: (k, v) => data.set(k, v), removeItem: k => data.delete(k) };
  const player = {
    id: '', seconds: 0, duration: 1000, status: -1,
    getVideoData() { return { video_id: this.id }; },
    getCurrentTime() { return this.seconds; }, getDuration() { return this.duration; },
    getPlayerState() { return this.status; },
    loadVideoById() { assert.fail('Playback must wait for the native play button'); },
    cueVideoById(options) { calls.push(['cue', options]); }
  };
  const context = {};
  vm.runInNewContext(source, context);
  const progress = context.createPlaybackProgress(() => player, value => prompts.push(value), storageOverride || (() => storage));
  function state(id, status, seconds) {
    Object.assign(player, { id, status, seconds }); progress.state(status);
  }
  function seed(id, seconds = 125) { data.set(key(id), JSON.stringify({ seconds, duration: 1000 })); }
  return { data, calls, prompts, player, progress, state, seed };
}

test('reopening a video offers its saved time and continues at that point', () => {
  const a = setup(); a.seed('A'); a.progress.load('A');
  assert.equal(a.calls[0][0], 'cue');
  assert.equal(a.prompts.at(-1), 125);
  a.progress.save(); assert.equal(JSON.parse(a.data.get(key('A'))).seconds, 125);
  a.progress.choose(false);
  assert.equal(a.calls.at(-1)[1].startSeconds, 125);
  assert.equal(a.prompts.at(-1), null);
});

test('restart clears previous progress and starts at zero', () => {
  const a = setup(); a.seed('A'); a.progress.load('A'); a.progress.choose(true);
  assert.equal(a.data.has(key('A')), false);
  assert.equal(a.calls.at(-1)[1].startSeconds, 0);
});

test('a shared start time including zero takes precedence over saved progress', () => {
  const a = setup();
  a.seed('A');
  for (const seconds of [83, 0]) {
    a.progress.load('A', seconds);
    assert.equal(a.calls.at(-1)[0], 'cue');
    assert.equal(a.calls.at(-1)[1].startSeconds, seconds);
    assert.equal(a.prompts.at(-1), null);
  }
  assert.equal(JSON.parse(a.data.get(key('A'))).seconds, 125);
});

test('edited showcase starts at zero and switching videos also starts at zero', () => {
  const a = setup();
  a.progress.load('1BC-953eVP4');
  assert.equal(a.calls.at(-1)[0], 'cue');
  assert.equal(a.calls.at(-1)[1].startSeconds, 0);
  assert.equal(a.prompts.at(-1), null);
  a.progress.detach();
  a.progress.load('A');
  assert.equal(a.calls.at(-1)[1].startSeconds, 0);
});

test('showcase migrates original-upload progress and restarts at zero', () => {
  const a = setup();
  a.data.set(key('1BC-953eVP4'), JSON.stringify({ seconds: 4000, duration: 8349 }));
  a.progress.load('1BC-953eVP4');
  assert.equal(a.calls.at(-1)[0], 'cue');
  assert.equal(a.calls.at(-1)[1].startSeconds, 901.52);
  a.progress.choose(false);
  assert.equal(a.calls.at(-1)[1].startSeconds, 901.52);
  a.progress.load('1BC-953eVP4');
  a.progress.choose(true);
  assert.equal(a.calls.at(-1)[1].startSeconds, 0);
  assert.equal(a.data.has(key('1BC-953eVP4')), false);
});

test('edited showcase progress is not shifted again; removed portions restart safely', () => {
  const a = setup();
  a.data.set(key('1BC-953eVP4'), JSON.stringify({ seconds: 1200, duration: 5144.451 }));
  a.progress.load('1BC-953eVP4');
  assert.equal(a.calls.at(-1)[1].startSeconds, 1200);
  for (const seconds of [100, 8300]) {
    a.data.set(key('1BC-953eVP4'), JSON.stringify({ seconds, duration: 8349 }));
    a.progress.load('1BC-953eVP4');
    assert.equal(a.calls.at(-1)[0], 'cue');
    assert.equal(a.calls.at(-1)[1].startSeconds, 0);
  }
});

test('switching saves A before detaching; stale A events cannot write B', () => {
  const a = setup(); a.progress.load('A'); a.state('A', 1, 40);
  a.progress.detach();
  assert.equal(JSON.parse(a.data.get(key('A'))).seconds, 40);
  a.progress.load('B'); a.state('A', 1, 42); a.progress.save();
  assert.equal(a.data.has(key('B')), false);
  a.state('B', 1, 10); a.progress.save();
  assert.equal(JSON.parse(a.data.get(key('B'))).seconds, 10);
  assert.equal(JSON.parse(a.data.get(key('A'))).seconds, 40);
});

test('pause and periodic/background saves persist the current position without subtitles', () => {
  const a = setup(); a.progress.load('A'); a.state('A', 1, 50); a.progress.save();
  assert.equal(JSON.parse(a.data.get(key('A'))).seconds, 50);
  a.state('A', 2, 63);
  assert.equal(JSON.parse(a.data.get(key('A'))).seconds, 63);
  a.player.seconds = 20; a.progress.save();
  assert.equal(JSON.parse(a.data.get(key('A'))).seconds, 20);
});

test('ended clears progress and subsequent pause/pagehide cannot restore the end', () => {
  const a = setup(); a.progress.load('A'); a.state('A', 1, 900); a.progress.save();
  a.state('A', 0, 1000); a.state('A', 2, 999); a.progress.save();
  assert.equal(a.data.has(key('A')), false);
  a.state('A', 1, 5); a.progress.save();
  assert.equal(JSON.parse(a.data.get(key('A'))).seconds, 5);
});

test('native play accepts resume; unplayed cues never overwrite stored progress', () => {
  const a = setup(); a.seed('A'); a.progress.load('A'); a.state('A', 2, 0);
  a.progress.save(); assert.equal(JSON.parse(a.data.get(key('A'))).seconds, 125);
  a.state('A', 1, 126); a.progress.save();
  assert.equal(a.prompts.at(-1), null);
  assert.equal(JSON.parse(a.data.get(key('A'))).seconds, 126);
});

test('blocked storage and corrupt entries do not prevent playback', () => {
  const denied = setup(() => { throw Error('denied'); });
  assert.doesNotThrow(() => {
    denied.progress.load('A'); denied.state('A', 1, 20); denied.progress.save(); denied.state('A', 0, 1000);
  });
  assert.equal(denied.calls[0][0], 'cue');
  for (const entry of ['invalid', 'null', '{"seconds":-1,"duration":1000}', '{"seconds":1000,"duration":1000}']) {
    const a = setup(); a.data.set(key('A'), entry); a.progress.load('A');
    assert.equal(a.calls[0][1].startSeconds, 0);
  }
  const full = setup(() => ({ getItem: () => null, setItem() { throw Error('quota'); } }));
  full.progress.load('A'); full.state('A', 1, 10);
  assert.doesNotThrow(() => full.progress.save());
});

test('late native play during subtitle loading cannot overwrite saved progress', () => {
  const a = setup(); a.seed('A'); a.progress.load('A'); a.progress.detach();
  a.state('A', 1, 0); a.progress.save();
  assert.equal(JSON.parse(a.data.get(key('A'))).seconds, 125);
});

test('share covers fall back to YouTube and cannot return after switching or starting playback', async () => {
  const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
  const script = html.slice(html.indexOf('    const videoCover ='), html.indexOf('    if (queueIndex >= 0 && queueIds.length > 1)'));
  const pathFor = id => 'data/covers/' + id.repeat(64) + '.jpg';
  let finish, click, played = 0;
  const cover = {
    addEventListener(type, handler) { if (type === 'click') click = handler; },
    replaceChildren(image) { this.image = image; }
  };
  const context = {
    document: { getElementById: () => cover },
    player: { playVideo() { played++; } },
    localVideoId: work => work.id,
    loadCatalog: async () => ({ works: [
      { id: 'a', shareImage: pathFor('a') }, { id: 'b', shareImage: pathFor('b') },
      { id: 'c', image: pathFor('c') }, { id: 'd', shareImage: pathFor('d') }
    ] }),
    Image: class {
      async decode() {
        if (this.src === pathFor('a')) await new Promise(resolve => { finish = resolve; });
        if (this.src === pathFor('d')) throw Error('broken image');
      }
    }
  };
  vm.runInNewContext(script, context);
  const stale = context.loadVideoCover('a');
  await new Promise(resolve => setImmediate(resolve));
  await context.loadVideoCover('b');
  finish();
  await stale;
  assert.equal(cover.image.src, pathFor('b'));
  assert.equal(cover.hidden, false);
  click();
  assert.equal(played, 1);
  assert.equal(cover.hidden, true);
  for (const id of ['c', 'd', 'unknown']) {
    await context.loadVideoCover(id);
    assert.equal(cover.hidden, true);
  }
  const late = context.loadVideoCover('a');
  await new Promise(resolve => setImmediate(resolve));
  context.hideVideoCover();
  finish();
  await late;
  assert.equal(cover.hidden, true);
});

test('returning to a playlist video offers the position saved when switching away', async () => {
  const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
  const move = html.slice(html.indexOf('    function moveInQueue('), html.indexOf('    previousButton.addEventListener'));
  const load = html.slice(html.indexOf('    async function loadVideoById('), html.indexOf('    retrySubtitlesBtnEl.addEventListener'));
  const a = setup();
  const context = {
    URL, location: { href: 'https://example.org/?playlist=list&v=A&t=30' },
    history: { replaceState() {} }, queueIndex: 0, queueIds: ['A', 'B'], videoIdInput: {}, renderQueue() {},
    progress: a.progress, player: a.player, revealPlayerSideTools() {}, loadVideoOrientation() {}, loadVideoCover() {}, updateVideoShare() {},
    subtitleLoadingEl: {}, subtitleLoadingSpinnerEl: {}, retrySubtitlesBtnEl: {}, subtitleLoadingMessageEl: {},
    playerWrapEl: { setAttribute() {} }, setSubtitles() {}, loadSubtitleFromSrtFolder() { return true; }
  };
  vm.runInNewContext(move + load, context);
  await context.loadVideoById('A', 30);
  a.state('A', 1, 125);
  context.moveInQueue(1);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(a.calls.at(-1)[1].startSeconds, 0);
  context.moveInQueue(-1);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(JSON.parse(a.data.get(key('A'))).seconds, 125);
  assert.equal(a.calls.at(-1)[1].videoId, 'A');
  assert.equal(a.prompts.at(-1), 125);
  assert.equal(a.calls.at(-1)[1].startSeconds, 125);
});

test('actual page load flow saves before pausing and only loads the latest subtitle request', async () => {
  const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
  const load = html.slice(html.indexOf('    async function loadVideoById('), html.indexOf('    retrySubtitlesBtnEl.addEventListener'));
  const events = [], pending = {};
  let request = 0;
  const context = {
    requestedVideoId: '', alert() {}, revealPlayerSideTools() {}, loadVideoOrientation() {}, loadVideoCover() {},
    progress: { detach: () => events.push('save/detach'), load: (id, time) => events.push(`load:${id}:${time}`) },
    updateVideoShare() {},
    player: { pauseVideo: () => events.push('pause'), loadVideoById() {} },
    subtitleLoadingEl: {}, subtitleLoadingSpinnerEl: {}, retrySubtitlesBtnEl: {}, subtitleLoadingMessageEl: {},
    playerWrapEl: { setAttribute() {} }, setSubtitles() {},
    loadSubtitleFromSrtFolder(id) {
      const token = ++request;
      return new Promise(resolve => { pending[id] = () => resolve(token === request ? false : undefined); });
    }
  };
  vm.runInNewContext(load, context);
  const first = context.loadVideoById('A', 90);
  const second = context.loadVideoById('B', 83);
  pending.B(); await second; pending.A(); await first;
  assert.deepEqual(events, ['save/detach', 'pause', 'save/detach', 'pause', 'load:B:83']);
  assert.equal(context.subtitleLoadingEl.hidden, true);
});

test('actual page state and visibility hooks forward saves without loaded subtitles', () => {
  const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
  const handlers = html.slice(html.indexOf('    function handleVisibilityChange()'), html.indexOf('    function handleSubtitleListClick('));
  const events = [], data = new Map();
  const context = {
    requestedVideoId: 'AAAAAAAAAAA',
    localStorage: {
      getItem: key => data.get(key) ?? null,
      setItem: (key, value) => data.set(key, value),
      removeItem: key => data.delete(key)
    },
    document: { hidden: true }, window: {}, subtitleLoadingEl: { hidden: true }, queueIndex: -1,
    progress: { save: () => events.push('save'), state: state => events.push(state) },
    syncSubtitle() {}, refreshSyncTimerState() {}, stopSyncTimer() {}, revealPlayerSideTools() {},
    player: { pauseVideo() {}, getVideoData: () => ({ video_id: 'AAAAAAAAAAA' }), getDuration: () => 500 }, isSyncStateActive: false
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../state.js'), 'utf8'), context);
  vm.runInNewContext(handlers, context);
  data.set('yt-srt-progress-v1:AAAAAAAAAAA',JSON.stringify({seconds:125,duration:500}));
  data.set('preview:yt-srt-progress-v1:AAAAAAAAAAA',JSON.stringify({seconds:320,duration:500}));
  assert.equal(vm.runInNewContext("libraryState.position('AAAAAAAAAAA').seconds",context),125);
  context.handleVisibilityChange(); context.handlePlayerStateChange({ data: 2 });
  context.handlePlayerStateChange({ data: 0 });
  assert.deepEqual(events, ['save', 2, 0]);
  assert.equal(JSON.parse(data.get('library-v1:history:AAAAAAAAAAA')).done,true);
  assert.equal(data.get('library-v1:duration:AAAAAAAAAAA'),'500');
  context.subtitleLoadingEl.hidden = false;
  context.handlePlayerStateChange({ data: 1 });
  assert.deepEqual(events, ['save', 2, 0]);
});
