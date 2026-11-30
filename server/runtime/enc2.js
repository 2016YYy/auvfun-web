'use strict';
// 加密源脚本解密：部分 codeUrl 返回的不是明文 JS，而是 "ENC2:<base64>"
// App 侧由 nativeDecryptEnc2（libanimeguard.so）用 AES-256-CBC 解，密钥在 .rodata 里
// 由两张 32 字节表 + 置换表异或拼出（见 docs/REVERSE-NOTES.md 第 6 节）。
// 明文前 16 字节是校验块，真正的 JS 从第 17 字节开始。
const crypto = require('node:crypto');

const SCRIPT_KEY = Buffer.from('3197f193c6d88e820c07e5c8d3f0bca9f3baec3aa378e90d8e04398eb7f121a6', 'hex');
const ZERO_IV = Buffer.alloc(16);

/** @returns {{code:string, enc:0|1|2}} */
function decodeScript(text) {
  const body = String(text == null ? '' : text).trim();
  const m = /^ENC([12]):([\s\S]*)$/.exec(body);
  if (!m) return { code: body, enc: 0 };
  const b64 = m[2].replace(/\s+/g, '');
  let raw;
  try {
    raw = Buffer.from(b64, 'base64');
  } catch (e) {
    throw new Error('加密源脚本 base64 解码失败: ' + e.message);
  }
  if (raw.length <= 16) throw new Error('加密源脚本体太短');
  let plain;
  try {
    const d = crypto.createDecipheriv('aes-256-cbc', SCRIPT_KEY, ZERO_IV);
    plain = Buffer.concat([d.update(raw), d.final()]);
  } catch (e) {
    throw new Error(`加密源脚本解密失败（ENC${m[1]}）: ${e.message}`);
  }
  const code = plain.subarray(16).toString('utf8').replace(/^\uFEFF/, '');
  if (!code.trim()) throw new Error(`加密源脚本解密后为空（ENC${m[1]}）`);
  return { code, enc: Number(m[1]) };
}

function isEncrypted(text) {
  return /^ENC[12]:/.test(String(text == null ? '' : text).trim());
}

module.exports = { decodeScript, isEncrypted, SCRIPT_KEY };
