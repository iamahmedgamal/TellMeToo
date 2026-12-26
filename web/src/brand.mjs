export const BRAND_NAME='TellMeToo';
export const BRAND_PALETTE=Object.freeze({cobalt:'#2748CF',ink:'#12151C',warm:'#F7F7F2',grey:'#E4E8F0'});
export const BRAND_MOTIF=Object.freeze({
 rear:'M52 24C62 10 80 6 94 8 114 11 127 28 127 49 127 66 119 78 108 86L116 108 92 95C86 97 79 97 73 95Z',
 front:'M12 56C12 34 30 17 55 17S98 34 98 57 80 98 55 98C47 98 39 96 33 93L10 110 20 85C15 77 12 67 12 56Z',
 question:'M43 43C43 32 55 28 64 34 74 41 71 51 63 56 57 60 55 63 55 69',
});
export function drawBrandMark(ctx,x,y,size){
 const scale=size/128;ctx.save();ctx.translate(x,y);ctx.scale(scale,scale);
 ctx.fillStyle=BRAND_PALETTE.ink;ctx.fill(new Path2D(BRAND_MOTIF.rear));
 const front=new Path2D(BRAND_MOTIF.front);ctx.fillStyle=BRAND_PALETTE.cobalt;ctx.fill(front);
 ctx.strokeStyle=BRAND_PALETTE.warm;ctx.lineJoin='round';ctx.lineWidth=5;ctx.stroke(front);
 ctx.lineWidth=9;ctx.lineCap='round';ctx.stroke(new Path2D(BRAND_MOTIF.question));
 ctx.beginPath();ctx.arc(55,82,5.6,0,Math.PI*2);ctx.fillStyle=BRAND_PALETTE.warm;ctx.fill();ctx.restore();
}
