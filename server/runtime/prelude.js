'use strict';
// 原样搬运自 APK com.qingsong.anime.IOOOOOOOOOOO 的内置 JS 垫片（内置 API 契约）。
// 任何修改都会让远端 JS 源行为偏离 App，故保持逐字一致。
const PRELUDE = String.raw`
function request(u, o)  { return o==null ? String(__JB.request(u)) : String(__JB.request(u, _o(o))); }
function get(u, o)      { return o==null ? String(__JB.get(u))     : String(__JB.get(u, _o(o))); }
function post(u, b, o)  { b=b||''; return o==null ? String(__JB.post(u, b)) : String(__JB.post(u, b, _o(o))); }
function md5(s)         { return String(__JB.md5(s||'')); }
function sha1(s)        { return String(__JB.sha1(s||'')); }
function sha256(s)      { return String(__JB.sha256(s||'')); }
function sha512(s)      { return String(__JB.sha512(s||'')); }
function base64Encode(s){ return String(__JB.base64Encode(s||'')); }
function base64Decode(s){ return String(__JB.base64Decode(s||'')); }
function encodeUri(s)   { return String(__JB.encodeUri(s||'')); }
function decodeUri(s)   { return String(__JB.decodeUri(s||'')); }
function match(t,r,g)   { return String(g==null ? __JB.match(t||'',r) : __JB.match(t||'',r,g)); }
function matchAll(t,r)  { return String(__JB.matchAll(t||'',r)); }
function timestamp()    { return Number(__JB.timestamp()); }
function log(s)         { __JB.log(String(s)); }
function getItem(k, d)  { return String(__JB.getItem(String(k==null?'':k), d==null?'':String(d))); }
function setItem(k, v, ttl) { __JB.setItem(String(k==null?'':k), v==null?'':String(v), ttl==null?'':String(ttl)); }
function removeItem(k)  { __JB.removeItem(String(k==null?'':k)); }
function requestInput(cfg) { return String(__JB.requestInput(_o(cfg))); }
function parseJson(s)   { try { return eval('(' + (s||'null') + ')'); } catch(e){ return null; } }
function toJson(o)      { try { return JSON.stringify(o); } catch(e){ return ''; } }
var http = {
  request: function(u, o){ return o==null ? String(__JB.request(u)) : String(__JB.request(u, _o(o))); },
  get:     function(u, o){ return o==null ? String(__JB.get(u))     : String(__JB.get(u, _o(o))); },
  post:    function(u, b, o){ b=b||''; return o==null ? String(__JB.post(u,b)) : String(__JB.post(u,b,_o(o))); },
  request2:function(u, o){
    var raw = (o==null) ? __JB.request2(u) : __JB.request2(u, _o(o));
    return parseJson(String(raw)) || { status: 0, ok: false, body: '' };
  },
  post2:   function(u, b, o){
    b = b || '';
    var raw = (o==null) ? __JB.post2(u, b) : __JB.post2(u, b, _o(o));
    return parseJson(String(raw)) || { status: 0, ok: false, body: '' };
  },
  resolveRedirect: function(u, o){ return String(__JB.resolveRedirect(u, _o(o))); },
  setCookies:   function(host, cookies){ __JB.setCookies(host, JSON.stringify(cookies||{})); },
  getCookies:   function(host){ return parseJson(String(__JB.getCookies(host))) || {}; },
  clearCookies: function(host){ __JB.clearCookies(host||''); }
};
function _o(opts){ return (typeof opts==='string')?opts:JSON.stringify(opts||{}); }
var crypto = {
  md5:    function(s){ return String(__JB.md5(s||'')); },
  sha1:   function(s){ return String(__JB.sha1(s||'')); },
  sha256: function(s){ return String(__JB.sha256(s||'')); },
  sha512: function(s){ return String(__JB.sha512(s||'')); },
  hash:   function(algo, input, opts){ return String(__JB.hash(algo, input||'', _o(opts))); },
  hmac:   function(algo, key, msg, opts){ return String(__JB.hmac(algo, key||'', msg||'', _o(opts))); },
  aes: {
    encrypt: function(p, k, o){ return String(__JB.aesEncrypt(p||'', k||'', _o(o))); },
    decrypt: function(c, k, o){ return String(__JB.aesDecrypt(c||'', k||'', _o(o))); }
  },
  des: {
    encrypt: function(p, k, o){ return String(__JB.desEncrypt(p||'', k||'', _o(o))); },
    decrypt: function(c, k, o){ return String(__JB.desDecrypt(c||'', k||'', _o(o))); }
  },
  tripleDes: {
    encrypt: function(p, k, o){ return String(__JB.tripleDesEncrypt(p||'', k||'', _o(o))); },
    decrypt: function(c, k, o){ return String(__JB.tripleDesDecrypt(c||'', k||'', _o(o))); }
  },
  rsa: {
    encrypt: function(p, k, o){ return String(__JB.rsaEncrypt(p||'', k||'', _o(o))); },
    decrypt: function(c, k, o){ return String(__JB.rsaDecrypt(c||'', k||'', _o(o))); }
  },
  pbkdf2: function(pwd, salt, iters, keyLenBits, hash, opts){
    return String(__JB.pbkdf2(pwd||'', salt||'', Math.floor(iters||1000), Math.floor(keyLenBits||256), hash||'SHA-256', _o(opts)));
  },
  base64: {
    encode: function(s, o){ return o==null ? String(__JB.base64Encode(s||'')) : String(__JB.base64Encode(s||'', _o(o))); },
    decode: function(s, o){ return o==null ? String(__JB.base64Decode(s||'')) : String(__JB.base64Decode(s||'', _o(o))); }
  },
  hex: {
    encode: function(s, o){ return o==null ? String(__JB.hexEncode(s||'')) : String(__JB.hexEncode(s||'', _o(o))); },
    decode: function(s, o){ return o==null ? String(__JB.hexDecode(s||'')) : String(__JB.hexDecode(s||'', _o(o))); }
  },
  gzip:    { decode: function(input, o){ return String(__JB.gzipDecode(input||'', _o(o))); } },
  inflate: function(input, o){ return String(__JB.inflate(input||'', _o(o))); },
  randomBytes: function(n, o){ return String(__JB.randomBytes(Math.floor(n||16), _o(o))); },
  randomHex:   function(n){ return String(__JB.randomHex(Math.floor(n||16))); },
  uuid:        function(){ return String(__JB.uuid()); }
};
var UA = {
  chrome:  String(__JB.getUaPreset('chrome')),
  edge:    String(__JB.getUaPreset('edge')),
  firefox: String(__JB.getUaPreset('firefox')),
  safari:  String(__JB.getUaPreset('safari')),
  iphone:  String(__JB.getUaPreset('iphone')),
  ipad:    String(__JB.getUaPreset('ipad')),
  android: String(__JB.getUaPreset('android')),
  mobile:  String(__JB.getUaPreset('mobile')),
  desktop: String(__JB.getUaPreset('desktop'))
};
function sniffMedia(url, opts){
  var raw = __JB.sniffMedia(url, _o(opts));
  return parseJson(String(raw)) || { ok: false, url: '', error: 'parse fail' };
}
function sniffAll(url, opts){
  var raw = __JB.sniffAllMedia(url, _o(opts));
  return parseJson(String(raw)) || { ok: false, list: [], error: 'parse fail' };
}
function fetchDom(url, opts){
  var raw = __JB.fetchDom(url, _o(opts));
  return parseJson(String(raw)) || { ok: false, html: '', error: 'parse fail' };
}
function getWebViewUa(){ return String(__JB.getWebViewUa()); }
// —— 浏览器兼容垫片：atob/btoa 走标准 Latin1 语义（每字符 1 字节），
//    与把整串当 UTF-8 的 base64Encode/Decode 不同，不能简单转发，故在此用纯 JS 实现。——
var __B64C = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
function btoa(s){
  s = String(s == null ? '' : s);
  var out = '';
  for (var i = 0; i < s.length; i += 3) {
    var b0 = s.charCodeAt(i) & 255;
    var has1 = i + 1 < s.length, has2 = i + 2 < s.length;
    var b1 = has1 ? s.charCodeAt(i + 1) & 255 : 0;
    var b2 = has2 ? s.charCodeAt(i + 2) & 255 : 0;
    out += __B64C.charAt(b0 >> 2);
    out += __B64C.charAt(((b0 & 3) << 4) | (b1 >> 4));
    out += has1 ? __B64C.charAt(((b1 & 15) << 2) | (b2 >> 6)) : '=';
    out += has2 ? __B64C.charAt(b2 & 63) : '=';
  }
  return out;
}
function atob(s){
  s = String(s == null ? '' : s).replace(/[^A-Za-z0-9+/]/g, '');
  var out = '';
  for (var i = 0; i < s.length; i += 4) {
    var e0 = __B64C.indexOf(s.charAt(i));
    var e1 = __B64C.indexOf(s.charAt(i + 1));
    var e2 = (i + 2 < s.length) ? __B64C.indexOf(s.charAt(i + 2)) : -1;
    var e3 = (i + 3 < s.length) ? __B64C.indexOf(s.charAt(i + 3)) : -1;
    if (e0 < 0 || e1 < 0) break;
    out += String.fromCharCode(((e0 << 2) | (e1 >> 4)) & 255);
    if (e2 >= 0) out += String.fromCharCode((((e1 & 15) << 4) | (e2 >> 2)) & 255);
    if (e3 >= 0) out += String.fromCharCode((((e2 & 3) << 6) | e3) & 255);
  }
  return out;
}
// console.* 映射到 log：从浏览器/Node 抄来的源常写 console.log，缺失会 ReferenceError 整源加载失败。
function __cfmt(a){ var p = []; for (var i = 0; i < a.length; i++){ var v = a[i]; try { p.push(typeof v === 'string' ? v : JSON.stringify(v)); } catch (e) { p.push(String(v)); } } return p.join(' '); }
var console = console || {};
console.log = function(){ log(__cfmt(arguments)); };
console.info = console.log;
console.debug = console.log;
console.warn = function(){ log('[warn] ' + __cfmt(arguments)); };
console.error = function(){ log('[error] ' + __cfmt(arguments)); };
var ext = ext || {};
`;

module.exports = { PRELUDE };
