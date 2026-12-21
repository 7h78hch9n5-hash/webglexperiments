/* Every kind of layer the studio can add, in the order the Add buttons show them */
import text from './text.js';
import shape from './shape.js';
import light from './light.js';
import threshold from './threshold.js';

export const LAYERS = { threshold, text, shape, light };
