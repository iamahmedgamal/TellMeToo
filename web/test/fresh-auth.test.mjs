import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {FRESH_AUTH_ERROR,isFreshAuthError,freshAuthCopy,actionErrorCopy} from '../src/fresh-auth.mjs';

const ar=(a,b)=>a, en=(a,b)=>b;

test('fresh-auth error is recognised by code or message, nothing else',()=>{
 assert.equal(FRESH_AUTH_ERROR,'fresh_auth_required');
 assert.equal(isFreshAuthError({code:'fresh_auth_required'}),true);
 assert.equal(isFreshAuthError(new Error('fresh_auth_required')),true);
 for(const other of [null,undefined,{},new Error('sign_in_required'),{code:'fresh_auth'}])
  assert.equal(isFreshAuthError(other),false);
});

test('fresh-auth copy asks for sign-in again in Arabic and English',()=>{
 assert.match(freshAuthCopy(ar),/سجّل دخولك من جديد/);
 assert.match(freshAuthCopy(en),/sign in again/);
 assert.equal(actionErrorCopy({code:'fresh_auth_required'},en,'fallback'),freshAuthCopy(en));
 assert.equal(actionErrorCopy(new Error('request_failed'),en,'fallback'),'fallback');
});

test('sensitive-action surfaces route fresh-auth errors to that copy',()=>{
 const main=readFileSync(new URL('../src/main.jsx',import.meta.url),'utf8');
 const safety=readFileSync(new URL('../src/safety.jsx',import.meta.url),'utf8');
 // change() covers delete/profile/settings/admin; exportAccount is separate.
 assert.equal(main.match(/actionErrorCopy\(e,phrase,t\.error\)/g)?.length,2);
 assert.match(safety,/\[FRESH_AUTH_ERROR\]:freshAuthCopy\(phrase\)/);
});
