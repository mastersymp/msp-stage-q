import test from 'node:test';
import assert from 'node:assert';
import { parseRemoteQr } from '../renderer/qrscan.js';

test('reads the StageQ remote QR link', () => {
  assert.deepStrictEqual(parseRemoteQr('http://192.168.100.218:8640/?pin=4481'), { addr: '192.168.100.218:8640', pin: '4481' });
  assert.deepStrictEqual(parseRemoteQr(' http://10.0.0.5:9000/ '), { addr: '10.0.0.5:9000', pin: '' });
  assert.strictEqual(parseRemoteQr('hello'), null);
  assert.strictEqual(parseRemoteQr('mailto:x@y.z'), null);
  assert.strictEqual(parseRemoteQr('http://1.2.3.4:8640/?pin=abc'), null);
});
