'use strict';
// __JB 的密码学部分（等价于 APK 内 JsBuiltinFunctions + OlIllIOOOOO）
const crypto = require('node:crypto');
const zlib = require('node:zlib');

const DIGEST = {
  md5: 'md5', sha1: 'sha1', sha256: 'sha256', sha512: 'sha512',
  'sha-1': 'sha1', 'sha-256': 'sha256', 'sha-384': 'sha384', 'sha-512': 'sha512',
};

function normDigest(name) {
  const k = String(name || 'md5').toLowerCase().replace(/_/g, '-');
  return DIGEST[k] || k.replace(/-/g, '');
}

function bufFrom(text, fmt) {
  const s = String(text == null ? '' : text);
  const f = String(fmt || 'utf8').toLowerCase();
  if (f === 'hex') return Buffer.from(s.replace(/[^0-9a-fA-F]/g, ''), 'hex');
  if (f === 'base64') return Buffer.from(s, 'base64');
  if (f === 'latin1' || f === 'iso-8859-1' || f === 'binary') return Buffer.from(s, 'latin1');
  return Buffer.from(s, 'utf8');
}

function outFrom(buf, fmt, urlSafe) {
  const f = String(fmt || 'hex').toLowerCase();
  if (f === 'hex') return buf.toString('hex');
  if (f === 'base64') {
    const b = buf.toString('base64');
    return urlSafe ? b.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') : b;
  }
  return buf.toString('utf8');
}

function hash(algo, input, opts) {
  const o = parseOpts(opts);
  const data = bufFrom(input, o.input);
  const h = crypto.createHash(normDigest(algo || o.hash || 'md5'));
  h.update(data);
  const out = h.digest();
  return outFrom(o.output === '' ? out : out, o.output || 'hex', o.urlSafe);
}

function hmac(algo, key, msg, opts) {
  const o = parseOpts(opts);
  const h = crypto.createHmac(normDigest(algo || o.hash || 'sha256'), bufFrom(key, o.keyFormat || 'utf8'));
  h.update(bufFrom(msg, o.input || 'utf8'));
  return outFrom(h.digest(), o.output || 'hex', o.urlSafe);
}

function cipherAlgo(kind, mode, keyLen, hasIv) {
  const m = String(mode || (hasIv ? 'CBC' : 'ECB')).toUpperCase();
  if (kind === 'des') return 'des-' + (m === 'ECB' ? 'ecb' : m.toLowerCase());
  if (kind === '3des') return 'des-ede3-' + (m === 'ECB' ? 'ecb' : m.toLowerCase());
  return 'aes-' + keyLen * 8 + '-' + (m === 'ECB' ? 'ecb' : m.toLowerCase());
}

function asCipherKey(buf, kind) {
  if (kind === 'des') return buf.subarray(0, 8);
  if (kind === '3des') {
    if (buf.length >= 24) return buf.subarray(0, 24);
    // 16 字节两段密钥 → 三段（K1K2K1）
    return Buffer.concat([buf.subarray(0, 16), buf.subarray(0, 8)]);
  }
  // AES：8/16/24/32 归一
  if (buf.length === 16 || buf.length === 24 || buf.length === 32) return buf;
  if (buf.length > 32) return buf.subarray(0, 32);
  if (buf.length > 24) return buf.subarray(0, 32);
  if (buf.length > 16) return buf.subarray(0, 24);
  const out = Buffer.alloc(16);
  buf.copy(out, 0, 0, Math.min(16, buf.length));
  return out;
}

function doCrypt(enabled, kind, text, key, opts) {
  const o = parseOpts(opts);
  const mode = String(o.mode || 'CBC').toUpperCase();
  const padding = String(o.padding || 'PKCS5');
  const keyBuf = asCipherKey(bufFrom(key, o.keyFormat), kind);
  const algo = cipherAlgo(kind, mode, keyBuf.length, !!o.iv);
  const iv = o.iv ? bufFrom(o.iv, o.ivFormat) : null;
  const input = bufFrom(text, o.input || 'utf8');
  const autoPad = !/^no(padding)?$/i.test(padding);
  try {
    if (mode === 'GCM') {
      const tagLen = (o.tagLen || 128) / 8;
      if (enabled) {
        const c = crypto.createCipheriv(algo, keyBuf, iv || Buffer.alloc(12), { authTagLength: tagLen });
        if (o.aad) c.setAAD(bufFrom(o.aad, o.aadFormat));
        const body = Buffer.concat([c.update(input), c.final()]);
        return outFrom(Buffer.concat([body, c.getAuthTag()]), o.output || 'base64', o.urlSafe);
      }
      const tag = input.subarray(input.length - tagLen);
      const body = input.subarray(0, input.length - tagLen);
      const d = crypto.createDecipheriv(algo, keyBuf, iv || Buffer.alloc(12), { authTagLength: tagLen });
      if (o.aad) d.setAAD(bufFrom(o.aad, o.aadFormat));
      d.setAuthTag(tag);
      return outFrom(Buffer.concat([d.update(body), d.final()]), o.output || 'base64', o.urlSafe);
    }
    if (enabled) {
      const c = crypto.createCipheriv(algo, keyBuf, iv);
      c.setAutoPadding(autoPad);
      const out = Buffer.concat([c.update(input), c.final()]);
      return outFrom(out, o.output || 'base64', o.urlSafe);
    }
    const d = crypto.createDecipheriv(algo, keyBuf, iv);
    d.setAutoPadding(autoPad);
    const out = Buffer.concat([d.update(input), d.final()]);
    return outFrom(out, o.output || 'utf8', o.urlSafe);
  } catch (e) {
    throw new Error('crypto fail: ' + e.message);
  }
}

function rsa(enabled, text, keyPem, opts) {
  const o = parseOpts(opts);
  const padding = String(o.padding || 'PKCS1').toUpperCase();
  const pad = padding.indexOf('OAEP') !== -1 ? crypto.constants.RSA_PKCS1_OAEP_PADDING : crypto.constants.RSA_PKCS1_PADDING;
  const input = bufFrom(text, o.input || 'base64');
  const raw = String(keyPem || '');
  let key = null;
  const isPem = raw.indexOf('-----BEGIN') !== -1;
  const tries = enabled
    ? [['spki', 'pkcs1'], ['pkcs1', 'spki']]
    : [['pkcs1', 'pkcs8'], ['pkcs8', 'pkcs1']];
  for (const [t1, t2] of tries) {
    try {
      key = enabled
        ? crypto.createPublicKey(isPem ? raw : { key: Buffer.from(raw, 'base64'), format: 'der', type: t1 })
        : crypto.createPrivateKey(isPem ? raw : { key: Buffer.from(raw, 'base64'), format: 'der', type: t1 });
      break;
    } catch {
      try {
        key = enabled
          ? crypto.createPublicKey(isPem ? raw : { key: Buffer.from(raw, 'base64'), format: 'der', type: t2 })
          : crypto.createPrivateKey(isPem ? raw : { key: Buffer.from(raw, 'base64'), format: 'der', type: t2 });
        break;
      } catch {}
    }
  }
  if (!key) throw new Error('rsa key invalid');
  try {
    const out = enabled ? crypto.publicEncrypt({ key, padding: pad }, input) : crypto.privateDecrypt({ key, padding: pad }, input);
    return outFrom(out, o.output || 'base64', o.urlSafe);
  } catch (e) {
    throw new Error('rsa fail: ' + e.message);
  }
}

function parseOpts(opts) {
  if (!opts) return {};
  if (typeof opts === 'object') return opts;
  try {
    return JSON.parse(String(opts)) || {};
  } catch {
    return {};
  }
}

function gunzip(input, opts) {
  const o = parseOpts(opts);
  const buf = typeof input === 'string' ? bufFrom(input, o.input || 'base64') : Buffer.from(input);
  const out = o.raw ? zlib.inflateRawSync(buf) : zlib.gunzipSync(buf);
  return outFrom(out, o.output || 'utf8');
}

function inflate(input, opts) {
  const o = parseOpts(opts);
  const buf = typeof input === 'string' ? bufFrom(input, o.input || 'base64') : Buffer.from(input);
  let out;
  try {
    out = zlib.inflateSync(buf);
  } catch {
    out = zlib.inflateRawSync(buf);
  }
  return outFrom(out, o.output || 'utf8');
}

module.exports = {
  hash, hmac, doCrypt, rsa, gunzip, inflate, bufFrom, outFrom, parseOpts,
  randomHex: (n) => crypto.randomBytes(Math.max(1, Math.min(4096, n || 16))).toString('hex'),
  randomBytes: (n, opts) => {
    const o = parseOpts(opts);
    const buf = crypto.randomBytes(Math.max(1, Math.min(4096, n || 16)));
    return outFrom(buf, o.output || 'base64', o.urlSafe);
  },
  uuid: () => crypto.randomUUID(),
  b64encode: (s, fmt) => bufFrom(s, fmt || 'utf8').toString('base64'),
  b64decode: (s, fmt) => {
    const f = String(fmt || 'utf8').toLowerCase();
    const buf = Buffer.from(String(s || ''), 'base64');
    return f === 'utf8' ? buf.toString('utf8') : f === 'hex' ? buf.toString('hex') : buf.toString('latin1');
  },
  hexEncode: (s, fmt) => bufFrom(s, fmt || 'utf8').toString('hex'),
  hexDecode: (s, fmt) => {
    const buf = Buffer.from(String(s || '').replace(/[^0-9a-fA-F]/g, ''), 'hex');
    const f = String(fmt || 'utf8').toLowerCase();
    return f === 'base64' ? buf.toString('base64') : f === 'hex' ? buf.toString('hex') : buf.toString('utf8');
  },
  pbkdf2: (pwd, salt, iters, bits, hashName, opts) => {
    const o = parseOpts(opts);
    const out = crypto.pbkdf2Sync(String(pwd || ''), String(salt || ''), Math.max(1, iters || 1000), Math.ceil((bits || 256) / 8), normDigest(hashName || 'sha256'));
    return outFrom(out, o.output || 'hex', o.urlSafe);
  },
};
