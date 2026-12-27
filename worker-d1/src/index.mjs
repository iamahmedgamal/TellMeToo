/** Deployable production entry for the TellMeToo Worker.
 *
 * Default export ONLY: workerd rejects non-handler named exports from the
 * entry module, which is why worker.mjs (a library with named exports for
 * tests) must never be deployed directly. All wiring lives in
 * ./production.mjs; this file intentionally contains no logic and no
 * configuration values.
 */
import { createProductionHandler } from './production.mjs';

export default createProductionHandler();
