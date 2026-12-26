import {defineConfig} from 'vite';
// Local fixture proxy only. Never deploy this config or expose to other interfaces.
const proxy={'/v1':{target:'http://127.0.0.1:8182',changeOrigin:false}};
export default defineConfig({server:{host:'127.0.0.1',proxy},preview:{host:'127.0.0.1',proxy}});
