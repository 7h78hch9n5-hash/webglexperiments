/* Every kind of layer the studio can add, in the order the Add buttons show them */
import text from './text.js';
import shape from './shape.js';
import light from './light.js';
import threshold from './threshold.js';
import plasma from './plasma.js';
import ribbon from './ribbon.js';
import leaks from './leaks.js';
import adjust from './adjust.js';

export const LAYERS = { threshold, plasma, ribbon, leaks, text, shape, light, adjust };
