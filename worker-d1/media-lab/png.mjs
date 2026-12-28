// Canonical avatar raster envelope: no arbitrary metadata, no animation or external references.
// The decoder validates bounded DEFLATE scanlines, then re-encodes only those bytes.
export const PHOTO_SIZE=384;
export const PHOTO_MAX_BYTES=700*1024;
const MAGIC=Uint8Array.of(137,80,78,71,13,10,26,10);
const TE=new TextEncoder();
const fail=code=>{throw Object.assign(Error(code),{status:400,error:code});};
const CRC_TABLE=Uint32Array.from({length:256},(_,i)=>{let c=i;for(let j=0;j<8;j++)c=(c>>>1)^(0xedb88320&-(c&1));return c>>>0;});
const crc32=bytes=>{let c=0xffffffff;for(const n of bytes)c=(c>>>8)^CRC_TABLE[(c^n)&255];return (c^0xffffffff)>>>0;};
const cat=parts=>{const out=new Uint8Array(parts.reduce((n,a)=>n+a.length,0));let p=0;for(const a of parts){out.set(a,p);p+=a.length;}return out;};
const view=a=>new DataView(a.buffer,a.byteOffset,a.byteLength);
const u32=(a,p)=>view(a).getUint32(p);
function chunk(type,data){const body=cat([TE.encode(type),data]),out=new Uint8Array(body.length+8),v=view(out);v.setUint32(0,data.length);out.set(body,4);v.setUint32(out.length-4,crc32(body));return out;}
async function boundedStream(stream,limit,code){
 const reader=stream.getReader();let n=0,parts=[];
 try{for(;;){const next=await reader.read();if(next.done)break;const a=new Uint8Array(next.value);n+=a.length;if(n>limit){void reader.cancel();fail(code);}parts.push(a);}return cat(parts);}
 finally{reader.releaseLock();}
}
export async function canonicalAvatarPng(bytes){
 if(!(bytes instanceof Uint8Array)||bytes.length<45||bytes.length>PHOTO_MAX_BYTES||!MAGIC.every((v,i)=>bytes[i]===v))fail('invalid_photo_png');
 let p=8,header=null,data=[],closed=false,seenData=false,seenColor=false,seenDensity=false,channels;
 while(p+12<=bytes.length){
  const len=u32(bytes,p);if(len>bytes.length-p-12)fail('invalid_photo_png');
  const kind=String.fromCharCode(...bytes.subarray(p+4,p+8)),body=bytes.subarray(p+8,p+8+len);
  if(crc32(bytes.subarray(p+4,p+8+len))!==u32(bytes,p+8+len))fail('invalid_photo_crc');
  if(!header){
   if(kind!=='IHDR'||len!==13||u32(body,0)!==PHOTO_SIZE||u32(body,4)!==PHOTO_SIZE||body[8]!==8||![2,6].includes(body[9])||body[10]!==0||body[11]!==0||body[12]!==0)fail('invalid_photo_dimensions');
   header=new Uint8Array(body);channels=body[9]===2?3:4;
  }else if(kind==='IDAT'){
   if(!len||data.length>=64)fail('invalid_photo_png');
   seenData=true;data.push(body);
  }else if(kind==='sRGB'&&!seenData&&!seenColor&&len===1&&body[0]<=3){seenColor=true;}
  // Canvas encoders can emit pHYs. We discard density; source metadata is never preserved.
  else if(kind==='pHYs'&&!seenData&&!seenDensity&&len===9&&body[8]<=1){seenDensity=true;}
  else if(kind==='IEND'&&len===0&&seenData&&p+12===bytes.length){closed=true;break;}
  else fail('unsupported_photo_chunk');
  p+=len+12;
 }
 if(!closed)fail('invalid_photo_png');
 const expected=PHOTO_SIZE*(1+PHOTO_SIZE*channels);let raw;
 try{raw=await boundedStream(new Blob(data).stream().pipeThrough(new DecompressionStream('deflate')),expected,'invalid_photo_scanlines');}
 catch(e){if(e?.error)throw e;fail('invalid_photo_deflate');}
 if(raw.length!==expected)fail('invalid_photo_scanlines');
 const stride=1+PHOTO_SIZE*channels;for(let pos=0;pos<raw.length;pos+=stride)if(raw[pos]>4)fail('invalid_photo_filter');
 let compressed;
 try{compressed=await boundedStream(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate')),PHOTO_MAX_BYTES,'invalid_photo_size');}
 catch(e){if(e?.error)throw e;fail('invalid_photo_deflate');}
 const out=cat([MAGIC,chunk('IHDR',header),chunk('IDAT',compressed),chunk('IEND',new Uint8Array())]);
 if(out.length>PHOTO_MAX_BYTES)fail('invalid_photo_size');
 return out;
}
