import React from 'react';
import {BRAND_NAME} from './brand.mjs';
export function BrandMark({size=42,tile=false}){
 return <img className={tile?'brand-tile':'brand-mark'} aria-hidden="true" alt="" src={tile?'/mark.svg':'/brand-mark-light.svg'} width={size} height={size}/>;
}
export function BrandWordmark(){return <img className="brand-wordmark" alt={BRAND_NAME} src="/wordmark-light.svg"/>}
export function BrandLockup({caption,size=42}){
 return <div className="brand brand-exact-lockup"><div className="brand-name"><strong dir="ltr"><img className="brand-wordmark brand-full-lockup" alt={BRAND_NAME} src="/brand-lockup-light.svg"/></strong>{caption&&<small>{caption}</small>}</div></div>;
}
