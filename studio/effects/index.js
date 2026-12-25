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
import { flip, rainbow } from './flip.js';
import stipple from './stipple.js';
import warp from './warp.js';
import sort from './sort.js';
import glitch from './glitch.js';
import datamosh from './datamosh.js';
import { grid, slices } from './grid.js';
import mosaic from './mosaic.js';
import tracker from './tracker.js';
import gridlines from './gridlines.js';
import tiles from './tiles.js';
import timeblocks from './timeblocks.js';

glow.group = 'Light'; displace.group = 'Distort';
export const EFFECTS = { glow, smear, rays, prism, colour, flip, rainbow, split, blur, displace, warp, sort, mirror, tear, glitch, datamosh, grid, slices, tiles, mosaic, echo, timeblocks, grain, pixelate, stipple, tracker, gridlines };
export const FX_GROUPS = ['Light', 'Colour', 'Distort', 'Glitch', 'Time', 'Texture', 'Graphics'];
