// Local-only profile-photo preparation. Neither this module nor its caller has an upload path.
// A future upload must have a real server-side moderation, storage and consent contract.
export const AVATAR_LIMITS=Object.freeze({maxBytes:8*1024*1024,maxSide:4096,maxPixels:12*1024*1024,outputSide:384,maxOutputBytes:700*1024});
const pngMagic=[137,80,78,71,13,10,26,10];
const error=code=>Object.assign(new Error(code),{code});
function checkedSize(width,height,format){
 if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1)throw error('invalid');
 if(width>AVATAR_LIMITS.maxSide||height>AVATAR_LIMITS.maxSide||width*height>AVATAR_LIMITS.maxPixels)throw error('dimensions');
 return {width,height,format};
}
export function inspectAvatar(bytes){
 if(!(bytes instanceof Uint8Array)||bytes.length<16)throw error('invalid');
 if(bytes.length>AVATAR_LIMITS.maxBytes)throw error('size');
 const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 if(pngMagic.every((b,i)=>bytes[i]===b)){
  if(bytes.length<45||v.getUint32(8)!==13||String.fromCharCode(...bytes.subarray(12,16))!=='IHDR')throw error('invalid');
  const result=checkedSize(v.getUint32(16),v.getUint32(20),'image/png');
  let pos=8,hasData=false,hasEnd=false;
  while(pos+12<=bytes.length){
   const size=v.getUint32(pos),kind=String.fromCharCode(...bytes.subarray(pos+4,pos+8));
   if(size>bytes.length-pos-12)throw error('invalid');
   if(kind==='acTL'||kind==='fcTL'||kind==='fdAT')throw error('animated');
   if(kind==='IDAT')hasData=true;
   if(kind==='IEND'){hasEnd=size===0&&pos+12===bytes.length;break;}
   pos+=size+12;
  }
  if(!hasData||!hasEnd)throw error('invalid');
  return result;
 }
 if(bytes[0]===255&&bytes[1]===216){
  let pos=2;
  // JPEG marker lengths precede the entropy-coded scan. Restrict to common SOF modes.
  while(pos+4<=bytes.length){
   if(bytes[pos++]!==255)throw error('invalid');
   while(bytes[pos]===255)pos++;
   const marker=bytes[pos++];
   if(marker===0xda||marker===0xd9||pos+2>bytes.length)throw error('invalid');
   const len=v.getUint16(pos);
   if(len<2||pos+len>bytes.length)throw error('invalid');
   if([0xc0,0xc1,0xc2].includes(marker)){
    if(len<8)throw error('invalid');
    return checkedSize(v.getUint16(pos+5),v.getUint16(pos+3),'image/jpeg');
   }
   pos+=len;
  }
  throw error('invalid');
 }
 throw error('type');
}
export async function prepareLocalAvatar(file){
 if(!file||typeof file.arrayBuffer!=='function'||!Number.isFinite(file.size)||file.size<1)throw error('invalid');
 if(file.size>AVATAR_LIMITS.maxBytes)throw error('size');
 const bytes=new Uint8Array(await file.arrayBuffer()),info=inspectAvatar(bytes);
 if(file.type&&file.type!==info.format)throw error('type');
 let bitmap;
 try{
  // Only recognized local byte formats enter the decoder. Orientation is normalized by the decoder.
  bitmap=await createImageBitmap(new Blob([bytes],{type:info.format}),{imageOrientation:'from-image'});
 }catch{throw error('invalid');}
 const canvas=document.createElement('canvas');
 try{
  checkedSize(bitmap.width,bitmap.height,info.format);
  const side=AVATAR_LIMITS.outputSide,crop=Math.min(bitmap.width,bitmap.height);
  canvas.width=canvas.height=side;
  const ctx=canvas.getContext('2d',{alpha:true});
  if(!ctx)throw error('unavailable');
  ctx.drawImage(bitmap,(bitmap.width-crop)/2,(bitmap.height-crop)/2,crop,crop,0,0,side,side);
  // Re-encoding pixels (not the source file) drops source EXIF, name and other source metadata.
  const result=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
  if(!result||result.type!=='image/png'||result.size===0||result.size>AVATAR_LIMITS.maxOutputBytes)throw error('unavailable');
  const normalized=inspectAvatar(new Uint8Array(await result.arrayBuffer()));
  if(normalized.format!=='image/png'||normalized.width!==side||normalized.height!==side)throw error('unavailable');
  return result;
 }finally{
  bitmap.close();canvas.width=canvas.height=0;
 }
}
