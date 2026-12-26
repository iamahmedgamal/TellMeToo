import React from 'react';
import {BRAND_NAME} from './brand.mjs';
export function BrandMark({size=42,tile=false}){
 return <img className={tile?'brand-tile':'brand-mark'} aria-hidden="true" alt="" src={tile?'/mark.svg':'/brand-mark-light.svg'} width={size} height={size}/>;
}
export function BrandWordmark(){return <img className="brand-wordmark" alt={BRAND_NAME} src="/wordmark-light.svg"/>}
export function BrandLockup({caption,size=42}){
 return <div className="brand"><BrandMark size={size}/><div className="brand-name"><strong dir="ltr"><BrandWordmark/></strong>{caption&&<small>{caption}</small>}</div></div>;
}
