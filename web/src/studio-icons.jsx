import React from 'react';
// Actual local SVG asset, not emoji; visible button text supplies accessible names.
const names=new Set(['link','invite','question','private','named','anonymous','story','portrait','square','share','download','check','preview','hide']);
export function StudioIcon({name,size=20}){
 if(!names.has(name))return null;
 return <svg className={'studio-icon studio-icon-'+name} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" focusable="false" aria-hidden="true"><use href={'/icons/studio-actions.svg#'+name}/></svg>;
}
