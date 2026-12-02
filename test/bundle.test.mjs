import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import plugin from '../lib/index.js';

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const routes = new Map();
const table = [];
plugin.apply({
  on(name, run) { assert.equal(name, 'webserver/index-inject'); run(table); },
  inject(needs, run) {
    assert.deepEqual(needs, ['webServer']);
    run({ webServer: { register(route) { routes.set(route.path, route); } } });
  },
});
function request(path, url = path, headers = {host:'localhost:3000'}) {
  const res = { headers: {}, setHeader(k,v) { this.headers[k] = v; }, end(body) { this.body = body; } };
  routes.get(path).handler({url, headers}, res);
  return res;
}
test('injects the three boot resources', () => {
  assert.deepEqual(table.map(({kind, placement}) => [kind, placement]), [['style','head'], ['html','body'], ['script','body']]);
  assert.ok(table.every(row => row.text.length > 0));
});
test('ships the scene, theme and font without DOM probes', () => {
  assert.equal(routes.has('/dsh-rhine/probe'), false);
  assert.equal(request('/dsh-rhine/stage.html').statusCode, 200);
  assert.equal(request('/dsh-rhine/theme.css').statusCode, 200);
  const js = request('/dsh-rhine/theme.js').body.toString();
  assert.equal(js, ['assets/scene.js','assets/theme.core.js'].map(path => read(path).trimEnd()).join('\n\n') + '\n');
  assert.doesNotMatch(js, /\/dsh-rhine\/probe/);
  assert.equal(request('/dsh-rhine/fonts','/dsh-rhine/fonts/Montserrat-400.woff2').headers['content-type'],'font/woff2');
});
