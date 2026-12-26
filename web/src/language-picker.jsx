import React from 'react';
import {LOCALES} from './i18n.mjs';

// Extensible language picker: options come straight from the locale
// registry, so a new language appears here as soon as it is registered and
// its catalog is complete. Each option is that language's native name with
// its own lang/dir — the one sanctioned exception to the no-mixed-screens
// rule, because people find their language by its own name.
// `value` is the requested locale id; `label` is "Language" in the locale
// the current screen is actually rendered in.
export default function LanguagePicker({value, onChange, label}) {
 return <label className="language-picker">
  <span className="sr-only">{label}</span>
  <select aria-label={label} value={value} onChange={e => onChange(e.target.value)}>
   {LOCALES.map(l => <option key={l.id} value={l.id} lang={l.id} dir={l.dir}>{l.nativeName}</option>)}
  </select>
 </label>;
}
