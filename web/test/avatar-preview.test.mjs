import test from 'node:test';
import assert from 'node:assert/strict';
import {AVATAR_LIMITS,inspectAvatar,prepareLocalAvatar} from '../src/avatar-preview.mjs';
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aIE0AAAAASUVORK5CYII=','base64');
const fails=code=>e=>e.code===code;
test('recognizes static PNG by bytes and validates bounded dimensions',()=>{
 assert.deepEqual(inspectAvatar(png),{width:1,height:1,format:'image/png'});
 const giant=Buffer.from(png);giant.writeUInt32BE(AVATAR_LIMITS.maxSide+1,16);
 assert.throws(()=>inspectAvatar(giant),fails('dimensions'));
 const pixelLimit=Buffer.from(png);pixelLimit.writeUInt32BE(4096,16);pixelLimit.writeUInt32BE(4096,20);
 assert.throws(()=>inspectAvatar(pixelLimit),fails('dimensions'));
});
test('rejects truncated and animation chunks, SVG, and spoofed bytes',()=>{
 const acTL=Buffer.alloc(12);acTL.write('acTL',4);
 assert.throws(()=>inspectAvatar(Buffer.concat([png.subarray(0,33),acTL,png.subarray(33)])),fails('animated'));
 assert.throws(()=>inspectAvatar(png.subarray(0,-5)),fails('invalid'));
 assert.throws(()=>inspectAvatar(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>')),fails('type'));
});
test('recognizes JPEG frame dimensions without decoding or trusting a name',()=>{
 const jpeg=Buffer.from([255,216,255,192,0,17,8,0,60,0,120,3,1,17,0,2,17,0,3,17,0,255,217]);
 assert.deepEqual(inspectAvatar(jpeg),{width:120,height:60,format:'image/jpeg'});
 jpeg.writeUInt16BE(5000,9);
 assert.throws(()=>inspectAvatar(jpeg),fails('dimensions'));
});
test('size and MIME mismatch reject before browser decoder',async()=>{
 await assert.rejects(prepareLocalAvatar({size:AVATAR_LIMITS.maxBytes+1,arrayBuffer(){throw Error('must not read oversized file');}}),fails('size'));
 const file=new Blob([png],{type:'image/jpeg'});
 await assert.rejects(prepareLocalAvatar(file),fails('type'));
});
