/* Every effect a layer (or the whole picture) can have; `group` sorts them in the Add effect picker */
import glow from './glow.js';
import displace from './displace.js';
import prism from './prism.js';
import { smear, rays } from './streak.js';
import grain from './grain.js';
import split from './split.js';
import blur from './blur.js';
import mirror from './mirror.js';
import echo from './echo.js';
import colour from './colour.js';
import pixelate from './pixelate.js';
import tear from './tear.js';

glow.group = 'Light'; displace.group = 'Distort';
export const EFFECTS = { glow, smear, rays, prism, colour, split, blur, displace, mirror, tear, echo, grain, pixelate };
export const FX_GROUPS = ['Light', 'Colour', 'Distort', 'Time', 'Texture'];
