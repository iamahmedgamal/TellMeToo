// Render exact canonical asset files through browser, not independent logo geometry.
import fs from 'node:fs/promises';
import {createRequire} from 'node:module';
import path from 'node:path';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const root=path.resolve(import.meta.dirname);
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
try{
for(const [name,width] of [['lockup-light',1200],['lockup-dark',1200],['mark-light',512],['mark-dark',512],['wordmark-light',1024],['wordmark-dark',1024],['app-icon',192],['app-icon',512],['adaptive-foreground',512],['lockup-dark-color',1200],['mark-dark-color',512]]){
 const svg=await fs.readFile(path.join(root,name+'.svg'),'utf8');
 const [, , , w,h]=svg.match(/viewBox="([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)"/);
 const height=Math.round(width*Number(h)/Number(w));
 const p=await browser.newPage({viewport:{width,height},deviceScaleFactor:1});
 await p.setContent('<body style="margin:0">'+svg.replace('<svg ','<svg style="display:block;width:100%;height:100%" ')+'</body>');
 await p.screenshot({path:path.join(root,name+'-'+width+'.png'),omitBackground:true});await p.close();
}
}finally{await browser.close()}
