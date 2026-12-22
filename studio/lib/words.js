/* Copied from kit/words.js by npm run kit. Do not edit; edit that file. */
/* kit/words.js: the Word Field engine, shared (2026-12-09). Word Field (experiments/word-field) runs it on its own canvas; the
   glitch overlay's Type layer (glitch.template.js, 'ltype') runs it on a see-through canvas over any experiment.
   Confluence.words.tabs(H) = Word Field's tabs (H: what its buttons do), Confluence.words.engine(o) = one page of words:
     o.canvas, o.get(k) (a setting by Word Field's own key), o.set(k, v), o.beats(), o.inset() (css px the panel covers),
     o.onLook() (a new look was cut), o.clear() (true: no background, for a layer)
   prefixRows(groups, pre) renames every key (k, colours, when) for the layer's copy of the controls. */
(function () {
  'use strict';
  const C = window.Confluence; if (!C) return;
  // ---------------------------------------------------------------- words (single words only: the page never reads as a passage)
  const WORDS = ('box thing picture inside outside nothing always never something anything everything perhaps only same other ' +
    'place word name sign mark line edge room wall door window floor light shadow surface depth image copy form shape ' +
    'colour white black blue red grey silence noise voice sound echo mirror glass water stone paper ink letter page ' +
    'empty full open closed near far here there now then before after again still almost enough more less most ' +
    'what which whether where when why how who whose whatever whenever somewhere nowhere elsewhere ' +
    'see look show seem appear describe explain imagine suppose believe know doubt think say mean call ' +
    'find lose keep hold give take make use carry turn move stay wait return repeat change exchange divide ' +
    'own private public common shared hidden visible certain possible impossible true false real false ' +
    'question answer reason rule game move step part whole piece fragment remainder trace sample example ' +
    'case kind sort order chance pattern logic language meaning sense grammar sentence statement claim ' +
    'body pain feeling memory dream sleep morning evening night day year moment instant second minute ' +
    'map ground field grid frame cell square circle point corner centre middle side surface layer level ' +
    'one two three first last next every each either neither both several many few none ' +
    'is was were be being been has have had do does did can could might must should would ' +
    'not no yes and or but if so as like than though because unless until while ' +
    'quite rather really simply merely entirely partly nearly hardly perhaps indeed ' +
    'beetle beetles boxes pictures things names signs rooms lines words images ' +
    'contain describe divide cancel replace remove reduce fold unfold collect scatter gather return ' +
    'measure compare count check confirm deny allow refuse accept follow lead ' +
    'outline contour index archive record notice signal symbol figure ground').split(/\s+/).filter(Boolean);
  const GLYPHS = '#%&@/\\|<>*+=~^_[]{}0123456789?!▮◆✕◻◼●○△';
  const FONTS = { sans: '"Helvetica Neue", Helvetica, Arial, sans-serif', mono: 'Menlo, Monaco, "Courier New", monospace', serif: 'Georgia, "Times New Roman", serif' };
  const LOOKS = [     // id, name, what it is, key prefix, its size × the Words tab's (null: always its own size)
    ['scatter', 'Scatter', 'Single words in loose columns, most of the page left empty. Columns can travel up or down, and a network can join the words.', 'sc', 1],
    ['highlight', 'Highlight', 'Running lines of words, some on a block of colour; a few blocks keep no word.', 'hi', 1.2],
    ['big', 'Big lines', 'A few huge lines, repeated down the page and cut by its edges. Lines can travel sideways.', 'bg', null],
    ['caps', 'Spaced capitals', 'Capitals on a grid of letter cells across the width, some missing, some in boxes, some rows on a band. Letters and marks can keep changing.', 'cp', null],
    ['fill', 'Block fill', 'The column grid covered in blocks of colour, words showing through, many dimmed.', 'fl', 1],
  ];
  const PRE = Object.fromEntries(LOOKS.map((l) => [l[0], l[3]]));
  // palettes: background, ink, then three marks (the video's pairs, and a few more)
  const PALS = [
    { name: 'Red notes', colors: ['#000000', '#ffffff', '#ff2a12', '#ff5a1e', '#9a9a9a'] },
    { name: 'Blue field', colors: ['#000000', '#ffffff', '#1d2cf2', '#e0241a', '#c8c8c8'] },
    { name: 'Paper blue', colors: ['#ffffff', '#111111', '#1d2cf2', '#9ab0ff', '#000000'] },
    { name: 'Highlighter', colors: ['#ffffff', '#111111', '#f6e21a', '#ff2a12', '#1d2cf2'] },
    { name: 'Cyan proof', colors: ['#ffffff', '#111111', '#22d8f0', '#111111', '#b8b8b8'] },
    { name: 'Blue page', colors: ['#1d2cf2', '#ffffff', '#c9c9c9', '#000000', '#ff2a12'] },
    { name: 'Signal', colors: ['#000000', '#ffffff', '#ff6a00', '#1d2cf2', '#ffffff'] },
  ];

  // ---------------------------------------------------------------- controls
  const pct = (v) => Math.round(v * 100) + '%', offPct = (v) => (v ? pct(v) : 'off');
  const px = (v) => Math.round(v) + ' px';
  const pxs = (v) => (Math.round(v) ? Math.round(v) + ' px/s' : 'still');
  const onoff = (k, label, value, tip) => ({ k, label, options: [['off', 'Off'], ['on', 'On']], value, tip });
  const xf = (v) => v.toFixed(2) + '×';
  const lead = (k, value, label) => ({ k, label: label || 'Line spacing', min: .7, max: 2.4, step: .01, value, format: xf });
  const crop = (k) => ({ k, label: 'Runs off the edge', min: 0, max: 1, step: .01, value: .6, format: offPct, tip: 'How far lines start off the left edge, so the page looks cropped.' });
  const amt = (k, label, value, tip) => ({ k, label, min: 0, max: 1, step: .01, value, format: offPct, tip });
  // travel: a speed (minus = the other way), whether lanes share the way, and how much their speeds differ
  const travelRows = (pre, what, neg, pos) => [
    { k: pre + '_speed', label: 'Travel speed', min: -400, max: 400, step: 1, value: 0, format: pxs, tip: 'Screen pixels a second. Above 0: ' + pos + '; below 0: ' + neg + '. 0: still.' },
    { k: pre + '_dir', label: 'Each ' + what, options: [['same', 'Same way'], ['opp', 'Every other back'], ['rand', 'Random']], value: 'opp', seg: true, when: (v) => v[pre + '_speed'] !== 0 },
    amt(pre + '_var', 'Speed varies', .4, 'Each ' + what + ' a little faster or slower: at 100% from still to twice the speed.'),
  ];
  // a look's network: a share of its words joined to their nearest joined words (0 = nothing drawn)
  const netRows = (pre, value, across) => {
    const on = (v) => v[pre + '_net'] > 0;
    return [
      amt(pre + '_net', 'Joined words', value, 'The share of words in the network. Off: no lines at all.'),
      { k: pre + '_netk', label: 'Links per word', min: 1, max: 4, step: 1, value: 2, format: (v) => Math.round(v) + '', lfo: false, when: on, tip: 'Each joined word links to this many of its nearest joined words.' },
      { k: pre + '_netreach', label: 'Reach', min: .05, max: 1, step: .01, value: .35, format: (v) => pct(v) + ' of the width', when: on, tip: 'Words further apart than this are never joined.' },
      { k: pre + '_netacross', label: 'Joins', options: [['across', across], ['any', 'Any word']], value: 'across', seg: true, when: on, tip: across + ': lines always cross over to another one.' },
      { k: pre + '_netshape', label: 'Lines', options: [['line', 'Straight'], ['curve', 'Curved']], value: 'line', seg: true, when: on },
      { k: pre + '_netdash', label: 'Drawn', options: [['solid', 'Solid'], ['dot', 'Dotted']], value: 'solid', seg: true, when: on },
      { k: pre + '_netw', label: 'Line width', min: .5, max: 6, step: .1, value: 1, format: (v) => v.toFixed(1) + ' px', when: on },
      { k: pre + '_netcol', label: 'Line colour', options: [['ink', 'Ink'], ['dim', 'Grey'], ['mark', 'Mark 1']], value: 'ink', seg: true, when: on },
      { k: pre + '_netdots', label: 'Ends', options: [['none', 'Plain'], ['dot', 'Dots'], ['square', 'Squares']], value: 'square', seg: true, when: on, tip: 'A small mark where a line meets its word.' },
    ];
  };
  // a look's tab: its switch, how often, how words appear, its size (its own or the Words tab's), then its own groups
  function lookTab(id, groups) {
    const [, name, tip, pre, mult] = LOOKS.find((l) => l[0] === id);
    const size = mult == null ? [] : [
      { k: pre + '_sz', label: 'Type size', options: [['page', 'As Words'], ['own', 'Its own']], value: 'page', seg: true, tip: 'As Words: the Words tab’s size' + (mult !== 1 ? ' × ' + mult : '') + '.' },
      { k: pre + '_size', label: 'Its size', min: 8, max: 160, step: 1, value: Math.round(17 * mult), format: px, when: { [pre + '_sz']: 'own' } },
    ];
    return { id, name, groups: [
      { name: 'This look', open: true, rows: [
        { type: 'note', text: tip + ' Switch it on or off in the Looks tab.' },
        { type: 'buttons', buttons: [{ label: 'Show it now', onClick: () => H.show(id) }, { label: 'Show only this', onClick: (p) => H.solo1(p, id) }] },
        { k: pre + '_w', label: 'How often', min: 0, max: 1, step: .01, value: .5, format: pct, tip: 'Its chance of being picked, against the other looks that are on.' },
        { k: pre + '_ap', label: 'Words appear', options: [['page', 'As Timing'], ['cut', 'At once'], ['flicker', 'Flicker'], ['type', 'Type on']], value: 'page', seg: true },
      ].concat(size) },
    ].concat(groups) };
  }
  /* 2026-12-09 Reacts to sound: what the page does with the sound while it stands (nothing is laid out again). Each part listens
     to one band: Bass (the bass hits, the bass level), Snare (snare hits, the middle), Hi-hat (hi-hats, the highs) or Loud (loud
     moments, the overall level). The sound is the page's Sound tab file, or a project's song. */
  const BAND = [['kick', 'Bass'], ['snare', 'Snare'], ['hat', 'Hi-hat'], ['loud', 'Loud']];
  const secs = (v) => (v < 1 ? Math.round(v * 1000) + ' ms' : v.toFixed(2) + ' s');
  const plus = (v) => (v ? '+' + Math.round(v * 100) + '%' : 'off');
  const band = (k, when) => ({ k, label: 'Listens to', options: BAND, value: 'kick', seg: true, lfo: false, when });
  function soundRows() {
    return [
      { type: 'note', text: 'The page moves with the sound playing: a file in the Sound tab, or a project\u2019s song. With no sound, nothing here does anything (and highlights from sound stay hidden).' },
      { type: 'sub', text: 'Highlights' },
      amt('rs_hl', 'Highlights from sound', 0, 'Highlight blocks show only when the sound says so. On hits: this share of the words lights up on each hit (more on a stronger hit) and fades. With the level: the louder, the more are lit.'),
      band('rs_hlband', (v) => v.rs_hl > 0),
      { k: 'rs_hlhow', label: 'Lit by', options: [['hits', 'Hits'], ['level', 'The level']], value: 'hits', seg: true, lfo: false, when: (v) => v.rs_hl > 0 },
      { k: 'rs_hlwho', label: 'Which words', options: [['marked', 'Highlighted ones'], ['any', 'Any word']], value: 'marked', seg: true, lfo: false, when: (v) => v.rs_hl > 0,
        tip: 'Highlighted ones: only the words the look gives a block (its Highlighted share; Spaced capitals: filled letters and colour bands). Any word: every word can light up, on a mark colour.' },
      { k: 'rs_hlpick', label: 'Each hit', options: [['new', 'New words'], ['same', 'The same words']], value: 'new', seg: true, lfo: false, when: (v) => v.rs_hl > 0 && v.rs_hlhow === 'hits' },
      { k: 'rs_hlfade', label: 'Fades over', min: .05, max: 3, step: .01, value: .45, format: secs, when: (v) => v.rs_hl > 0 && v.rs_hlhow === 'hits' },
      { type: 'sub', text: 'Spacing' },
      { k: 'rs_lead', label: 'Line spacing', min: 0, max: 1.5, step: .01, value: 0, format: plus, tip: 'Rows spread apart from the middle of the page as the sound gets louder, and close in again. The words don\u2019t reflow.' },
      { k: 'rs_wide', label: 'Spacing across', min: 0, max: 1.5, step: .01, value: 0, format: plus, tip: 'Words (Spaced capitals: letters) spread sideways from the middle as the sound gets louder.' },
      band('rs_spband', (v) => v.rs_lead > 0 || v.rs_wide > 0),
      { k: 'rs_spset', label: 'Settles over', min: .03, max: 2, step: .01, value: .25, format: secs, when: (v) => v.rs_lead > 0 || v.rs_wide > 0, tip: 'How slowly the spacing comes back when the sound drops.' },
      { type: 'sub', text: 'Size' },
      { k: 'rs_size', label: 'Size pulse', min: 0, max: 1, step: .01, value: 0, format: plus, tip: 'On each hit words grow by up to this much (less on a softer hit), then settle back.' },
      amt('rs_szshare', 'Words that pulse', 1, 'The share of words that grow on a hit: a new set each hit.'),
      band('rs_szband', (v) => v.rs_size > 0),
      { k: 'rs_szfade', label: 'Settles over', min: .05, max: 2, step: .01, value: .3, format: secs, when: (v) => v.rs_size > 0 },
      { type: 'sub', text: 'Switches' },
      amt('rs_ol', 'Outline flips', 0, 'On each hit this share of the words flips between filled and outlined (a new set each hit), until the next hit.'),
      { k: 'rs_inv', label: 'Colours on a hit', options: [['off', 'Stay'], ['flash', 'Flash swapped'], ['toggle', 'Swap each hit']], value: 'off', seg: true, lfo: false, tip: 'Background and ink change places: for a moment on each hit, or back and forth hit by hit.' },
      band('rs_swband', (v) => v.rs_ol > 0 || v.rs_inv !== 'off'),
      { k: 'rs_invhold', label: 'Flash lasts', min: .03, max: 1, step: .01, value: .12, format: secs, when: { rs_inv: 'flash' } },
    ];
  }
  function tabs(H) {
    return [
      { id: 'words', name: 'Words', groups: [
        { name: 'Words', open: true, rows: [
          { k: 'src', label: 'Words from', options: [['built', 'Built-in'], ['mine', 'Yours'], ['both', 'Both']], value: 'built', seg: true, tip: 'Built-in: a list of plain, abstract words. Yours: the words in the box below (anything you paste is cut into single words).' },
          { k: 'mine', type: 'text', label: 'Your words', multiline: true, maxLength: 6000, value: '', placeholder: 'Paste words or any text. It is cut into single words and shuffled.', when: (v) => v.src !== 'built' },
          { k: 'frag', label: 'Fragments', min: 0, max: 1, step: .01, value: .25, format: offPct, tip: 'The chance a place gets two or three words in a row instead of one.' },
          { k: 'case', label: 'Case', options: [['as', 'As written'], ['lower', 'lower'], ['upper', 'UPPER'], ['mixed', 'Mixed']], value: 'as', seg: true, tip: 'Mixed: each look picks. Spaced capitals are always upper case.' },
        ] },
        { name: 'Type', open: true, rows: [
          { k: 'font', label: 'Font', options: [['sans', 'Sans'], ['mono', 'Mono'], ['serif', 'Serif'], ['mix', 'Mixed']], value: 'sans', seg: true, tip: 'Mixed: each look picks one. The computer’s own fonts: they look a little different on another computer.' },
          { k: 'size', label: 'Type size', min: 8, max: 72, step: 1, value: 17, format: px, tip: 'In screen pixels. Looks whose size is “As Words” use it (Highlight a little bigger).' },
          amt('outl', 'Outlined', 0, 'In every look, the share of words (or capitals) drawn as an outline instead of filled. 100%: all of them.'),
          { k: 'ol_w', label: 'Outline width', min: .3, max: 6, step: .1, value: 1, format: (v) => v.toFixed(1) + ' px', when: (v) => v.outl > 0, tip: 'In screen pixels, whatever the type size.' },
        ] },
        { name: 'Broken letters', open: true, rows: [
          amt('brk_words', 'Broken words', 0, 'In every look, the share of words that break.'),
          amt('brk_letters', 'Letters broken', .3, 'In a broken word, the share of its letters that change.'),
          { k: 'brk_how', label: 'Letters become', options: [['gap', 'Gaps'], ['sign', 'Signs'], ['case', 'Case flips'], ['mix', 'Mixed']], value: 'mix', seg: true, tip: 'Mixed: half gaps, some signs, a few flipped between upper and lower case.' },
        ] },
        { name: 'Reacts to sound', rows: soundRows() },
      ] },
      { id: 'looks', name: 'Looks', groups: [
        { name: 'Looks', open: true, flat: true, rows: [
          { type: 'note', text: 'Which looks play. Switching one on shows it at once. With every look off the page is empty. Opening a look’s tab shows that look, if it is on.' },
        ].concat(LOOKS.map(([id, name, tip]) => Object.assign(onoff('lk_' + id, name, 'on', tip), { onChange: (v) => H.switched(id, v) })), [
          { type: 'buttons', buttons: [{ label: 'All on', onClick: (p) => H.all(p, 'on') }, { label: 'All off', onClick: (p) => H.all(p, 'off') }] },
          { k: 'solo', label: 'Show only', options: [['none', 'Off']].concat(LOOKS.map((l) => [l[0], l[1]])), value: 'none', onChange: () => H.solo(),
            tip: 'While set, only this look plays, whatever is switched on: handy for dialling one look in.' },
        ]) },
      ] },
      lookTab('scatter', [
        { name: 'Layout', open: true, rows: [
          { k: 'sc_cols', label: 'Columns', min: 2, max: 14, step: 1, value: 6, format: (v) => Math.round(v) + '', lfo: false },
          lead('sc_lead', 1.12),
          amt('sc_dens', 'Words shown', .5, 'How much of the grid has a word.'),
          { k: 'sc_run', label: 'Run length', min: 1, max: 16, step: 1, value: 5, format: (v) => Math.round(v) + '', tip: 'In words: about how many words stack down a column before a gap (gaps are a little shorter).' },
          amt('sc_off', 'Off their column edge', .3, 'The share of words nudged right inside their column.'),
        ] },
        { name: 'Travel', open: true, rows: travelRows('sc', 'column', 'up', 'down') },
        { name: 'Network', open: true, rows: netRows('sc', .25, 'Other columns') },
        { name: 'Marks', open: true, rows: [
          amt('sc_hl', 'Highlighted', .22, 'The share of words on a block of colour.'),
          amt('sc_hollow', 'Empty blocks', .25, 'Of the highlighted words, the share whose word is gone and only the block stays.'),
          amt('sc_fade', 'Faded', .15, 'The share of words dimmed to grey.'),
        ] },
      ]),
      lookTab('highlight', [
        { name: 'Layout', open: true, rows: [
          lead('hi_lead', 1.12),
          { k: 'hi_wsp', label: 'Word spacing', min: .1, max: 3, step: .01, value: .4, format: xf, tip: '× the type size. Words never overlap, however long.' },
          crop('hi_crop'),
        ] },
        { name: 'Marks', open: true, rows: [
          amt('hi_hl', 'Highlighted', .22, 'The share of words on a block of colour.'),
          { k: 'hi_bh', label: 'Block height', min: .3, max: 2, step: .01, value: 1.15, format: (v) => pct(v) + ' of the type', tip: 'Against the type size, so line spacing never changes it (it stops at the line, so blocks never overlap). Low: a thin band through the word.' },
          amt('hi_hollow', 'Empty blocks', .25, 'Of the highlighted words, the share whose word is gone and only the block stays.'),
          amt('hi_fade', 'Faded', .09, 'The share of words dimmed to grey.'),
        ] },
      ]),
      lookTab('big', [
        { name: 'Layout', open: true, rows: [
          { k: 'bg_size', label: 'Size', min: 24, max: 400, step: 1, value: 71, format: px },
          { k: 'bg_weight', label: 'Weight', options: [['300', 'Light'], ['400', 'Regular'], ['500', 'Medium'], ['700', 'Bold']], value: '500', seg: true },
          { k: 'bg_n', label: 'Different lines', min: 1, max: 8, step: 1, value: 3, format: (v) => Math.round(v) + '', lfo: false, tip: 'How many lines are made; they repeat down the page.' },
          lead('bg_lead', .95),
          { k: 'bg_side', label: 'Lines start', options: [['left', 'Left'], ['right', 'Right'], ['mix', 'Mixed']], value: 'mix', seg: true, tip: 'Right: lines end at the right edge and run off the left. Mixed: each page picks.' },
          crop('bg_crop'),
        ] },
        { name: 'Travel', open: true, rows: travelRows('bg', 'line', 'left', 'right') },
        { name: 'Network', open: true, rows: netRows('bg', 0, 'Other lines') },
        { name: 'Marks', open: true, rows: [amt('bg_hl', 'Highlighted', .26, 'The share of words on a block of colour.')] },
      ]),
      lookTab('caps', [
        { name: 'Layout', open: true, rows: [
          { k: 'cp_size', label: 'Size', min: 16, max: 240, step: 1, value: 50, format: px },
          { k: 'cp_sp', label: 'Letter spacing', min: .6, max: 2.5, step: .01, value: .95, format: xf, tip: 'The width of a letter cell, × the size.' },
          { k: 'cp_rowsp', label: 'Row spacing', min: .9, max: 3, step: .01, value: 1.25, format: xf },
        ] },
        { name: 'Letters', open: true, rows: [
          amt('cp_miss', 'Missing letters', .3, 'The share of letters gone (most leave a gap, some become a sign).'),
          amt('cp_boxed', 'Letters in boxes', .15, 'The share of letters with a box round them.'),
          amt('cp_filled', 'Filled letters', .06, 'The share of letters on a solid square.'),
          amt('cp_band', 'Colour bands', .27, 'The chance a row lies on a band of colour across the width.'),
        ] },
        { name: 'Keeps changing', open: true, rows: [
          { k: 'cp_step', label: 'Every', options: [['0.25', '¼ beat'], ['0.5', '½ beat'], ['1', 'Beat'], ['2', '2 beats']], value: '0.5', tip: 'How often letters and marks change while the look is on show.' },
          amt('cp_live', 'Letters change', 0, 'Each time, the share of cells that take a new letter (or a gap, or a sign). Off: letters settle.'),
          { k: 'cp_flick', label: 'A new letter', options: [['0', 'Cuts in'], ['1', 'Flickers once'], ['2', 'Twice'], ['mix', 'Once or twice']], value: 'mix', seg: true, when: (v) => v.cp_live > 0 },
          amt('cp_mjump', 'Marks move', 0, 'Each time, the share of boxes, filled squares and bands that cut to another place.'),
        ] },
        { name: 'Network', open: true, rows: netRows('cp', 0, 'Other rows') },
      ]),
      lookTab('fill', [
        { name: 'Layout', open: true, rows: [
          { k: 'fl_cols', label: 'Columns', min: 2, max: 14, step: 1, value: 6, format: (v) => Math.round(v) + '', lfo: false },
          lead('fl_lead', 1.12, 'Row height'),
          { k: 'fl_gap', label: 'Gap between blocks', min: 0, max: 40, step: 1, value: 4, format: px, tip: 'Between rows it stops at 40% of the row, so blocks keep their height.' },
        ] },
        { name: 'Blocks', open: true, rows: [
          amt('fl_blocks', 'Blocks', .7, 'The share of the grid covered by a block.'),
          amt('fl_mix', 'Mixed colours', .2, 'Off: every block in one mark colour. Higher: more blocks in the other marks.'),
          amt('fl_words', 'Words', .5, 'The share of cells with a word.'),
          amt('fl_fade', 'Faded', .3, 'The share of words dimmed to grey.'),
        ] },
      ]),
      { id: 'timing', name: 'Timing', groups: [
        { name: 'Changes', open: true, rows: [
          { k: 'every', label: 'New look every', options: [['0', 'Only on hits'], ['0.25', '¼ beat'], ['0.5', '½ beat'], ['1', 'Beat'], ['2', '2 beats'], ['4', 'Bar'], ['8', '2 bars']], value: '1', tip: 'On the tempo. Hits (a sound, the page’s events) can bring a new look too: set them in Triggers. Only on hits: no clock.' },
          { k: 'irreg', label: 'Irregular', min: 0, max: 1, step: .01, value: .25, format: offPct, tip: 'Some changes are skipped and some come half way, so the cuts don’t tick like a clock.' },
          { k: 'same', label: 'Same look again', min: 0, max: 1, step: .01, value: .35, format: offPct, tip: 'The chance a cut keeps the look and only deals the page again.' },
        ] },
        { name: 'Between cuts', open: true, rows: [
          { k: 'appear', label: 'Words appear', options: [['cut', 'At once'], ['flicker', 'Flicker'], ['type', 'Type on']], value: 'flicker', seg: true, tip: 'For the looks set to “As Timing”.' },
          { k: 'stag', label: 'Spread over', min: 0, max: 4, step: .01, value: .4, format: (v) => (v ? v.toFixed(2) + ' beats' : 'all at once'), tip: 'Words come in one after another over this long.' },
          { k: 'tspeed', label: 'Typing speed', min: 4, max: 120, step: 1, value: 40, format: (v) => Math.round(v) + ' letters/beat' },
          { k: 'churn', label: 'Churn', min: 0, max: 1, step: .01, value: .15, format: offPct, tip: 'On each sixteenth, this share of the words changes: a block comes or goes, a word is swapped for one that fits its place.' },
        ] },
      ] },
      { id: 'colour', name: 'Colour', groups: [
        { name: 'Colours', open: true, flat: true, rows: [
          { colors: ['Background', 'Ink', 'Mark 1', 'Mark 2', 'Mark 3'].map((label, i) => ({ k: 'c' + i, label, value: PALS[0].colors[i] })), palette: { presets: PALS } },
          { k: 'palmode', label: 'Each cut', options: [['mine', 'Keeps these'], ['pick', 'Picks a palette']], value: 'mine', seg: true, tip: 'Picks a palette: each cut takes one of the palettes above at random.' },
          { k: 'base', label: 'Base', options: [['pal', 'As the colours'], ['dark', 'Dark'], ['light', 'Light']], value: 'pal', seg: true, tip: 'Dark: the darker of Background and Ink is always the background. Light: the lighter one.' },
          { k: 'invmode', label: 'Swapped pages', options: [['chance', 'By chance'], ['alt', 'Every other cut']], value: 'chance', seg: true },
          { k: 'inv', label: 'Light and dark swap', min: 0, max: 1, step: .01, value: .2, format: offPct, tip: 'The chance a cut swaps to the other page.', when: { invmode: 'chance' } },
          { k: 'swapc', label: 'A swapped page', options: [['flip', 'Flips the two'], ['own', 'Has its own colours']], value: 'flip', seg: true, tip: 'Flips the two: background and ink change places. Its own colours: the two below.' },
          { colors: [{ k: 'c5', label: 'Swapped background', value: '#1d2cf2' }, { k: 'c6', label: 'Swapped ink', value: '#ffffff' }], when: { swapc: 'own' } },
        ] },
      ] },
      { id: 'motion', name: 'Motion', groups: [] },
    ];
  }
  const only = (...ids) => Object.fromEntries(LOOKS.map((l) => ['lk_' + l[0], ids.includes(l[0]) ? 'on' : 'off']));

  function engine(o) {
    const V = new Proxy({}, { get: (_, k) => o.get(k) });
    const canvas = o.canvas, ctx = canvas.getContext('2d');
    let dpr = 1;
    // o.view() (the studio): the page is laid out in a frame of its own [w, h, scale] and drawn scaled, so it looks the same at any size
    const view = () => (o.view ? o.view() : null), VW = () => { const v = view(); return v ? v[0] : canvas.width; }, VH = () => { const v = view(); return v ? v[1] : canvas.height; };
    let nowMs = () => performance.now();
    // ---------------------------------------------------------------- the page
    // a seeded random for building a page: the same seed lays the same page out again, so a setting can change without reshuffling
    let rs = 1;
    const srand = (x) => { rs = (x >>> 0) || 1; };
    const R = () => { rs = (rs + 0x6D2B79F5) | 0; let t = rs; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const pick = (a) => a[Math.floor(R() * a.length)];
    // a hash 0..1 of (seed, i, k): draws that must not move the rest of the page when their own setting changes (breaks, lanes, network)
    function hr(s, i, k) {
      let h = (s ^ Math.imul(i + 1, 0x9E3779B1) ^ Math.imul(k + 1, 0x85EBCA77)) >>> 0;
      h = Math.imul(h ^ (h >>> 16), 0x7feb352d); h = Math.imul(h ^ (h >>> 15), 0x846ca68b); h ^= h >>> 16;
      return (h >>> 0) / 4294967296;
    }
    const mod = (a, n) => ((a % n) + n) % n;
    let mineSrc = null, mineList = [];
    function wordList() {
      if (V.src === 'built') return WORDS;
      if (V.mine !== mineSrc) { mineSrc = V.mine; mineList = String(V.mine || '').split(/[^\p{L}\p{N}'’-]+/u).filter((w) => w && w.length < 30); }
      if (!mineList.length) return WORDS;
      return V.src === 'mine' ? mineList : WORDS.concat(mineList);
    }
    let CASE = 'as', SEED = 1, WI = 0;
    function cased(w) { return CASE === 'lower' ? w.toLowerCase() : CASE === 'upper' ? w.toUpperCase() : w; }
    function word() { const L = wordList(); let w = pick(L); if (R() < V.frag * 0.6) { w += ' ' + pick(L); if (R() < 0.35) w += ' ' + pick(L); } return broken(cased(w)); }
    function oneWord() { return broken(cased(pick(wordList()))); }
    // Words › Broken letters, for every look: decided by a hash of the word's number, so changing it never deals other words
    function broken(w) {
      const n = ++WI;
      if (!V.brk_words || hr(SEED, n, 7) >= V.brk_words) return w;
      let s = '', j = 0;
      for (const ch of w) {
        j++;
        if (ch === ' ' || hr(SEED, n * 97 + j, 8) >= V.brk_letters) { s += ch; continue; }
        const r = hr(SEED, n * 97 + j, 9), m = V.brk_how === 'mix' ? (r < 0.5 ? 'gap' : r < 0.8 ? 'sign' : 'case') : V.brk_how;
        s += m === 'gap' ? ' ' : m === 'sign' ? GLYPHS[Math.floor(hr(SEED, n * 97 + j, 10) * GLYPHS.length)] : (ch === ch.toUpperCase() ? ch.toLowerCase() : ch.toUpperCase());
      }
      return s;
    }

    let page = null, lastLook = '', beatAt = null, slotAt = null, cuts = 0;
    const lum = (h) => { const p = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) || 0); return p[0] * 0.3 + p[1] * 0.59 + p[2] * 0.11; };
    function palette(n) {
      let c = [V.c0, V.c1, V.c2, V.c3, V.c4];
      const pk = R(), sw = R();
      if (V.palmode === 'pick') c = PALS[Math.floor(pk * PALS.length)].colors.slice();
      if ((V.base === 'dark' && lum(c[0]) > lum(c[1])) || (V.base === 'light' && lum(c[0]) < lum(c[1]))) c = [c[1], c[0]].concat(c.slice(2));
      const swap = V.invmode === 'alt' ? n % 2 === 1 : sw < V.inv;
      if (swap) c = V.swapc === 'own' ? [V.c5, V.c6].concat(c.slice(2)) : [c[1], c[0]].concat(c.slice(2));
      return { bg: c[0], ink: c[1], m: c.slice(2), dim: mixHex(c[1], c[0], 0.6) };
    }
    function mixHex(a, b, t) {
      const p = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) || 0), A = p(a), B = p(b);
      return 'rgb(' + A.map((x, i) => Math.round(x + (B[i] - x) * t)).join(',') + ')';
    }
    // an item: x, y (top), w, h, t (text), fs (font px), ink, fill (block), fpx (block height px, else from h), box, d (delay, beats),
    // lane (travel: which column or line it rides), slot (the widest word that fits its place, for churn)
    function item(o) { return Object.assign({ fill: null, box: null, d: 0 }, o); }
    function setFont(fs, fam, weight) { ctx.font = (weight || '') + ' ' + Math.round(fs) + 'px ' + fam; }

    // a look's type size, in canvas px: its own, or the Words tab's × its scale
    function lookFs(id) { const l = LOOKS.find((x) => x[0] === id), pre = l[3]; return (V[pre + '_sz'] === 'own' ? V[pre + '_size'] : V.size * l[4]) * dpr; }
    // running lines of words, from off the left edge, to the bottom; each word has room for itself only (slot), so nothing overlaps
    function runLines(fs, fam, ld, wsp, cr, deco) {
      const W = VW(), H = VH(), lh = fs * ld, sp = fs * wsp, its = [];
      setFont(fs, fam);
      for (let y = -fs * 0.2 * R(); y < H; y += lh) {
        let x = -R() * cr * fs * 10;
        while (x < W) {
          const t = oneWord(), w = ctx.measureText(t).width;
          const it = item({ x, y, w, h: lh, t, fs, fam, slot: w, pad: Math.min(fs * 0.12, sp * 0.45) });   // a block never reaches the next word
          deco(it); its.push(it);
          x += w + sp;
        }
      }
      return its;
    }
    const BUILD = {
      scatter(P, fam) {          // single words in columns, in runs down each column; each column a lane that can travel up or down
        const fs = lookFs('scatter'), W = VW() - o.inset() * dpr, H = VH(), C = Math.round(V.sc_cols), cw = W / C, lh = fs * V.sc_lead, rows = Math.ceil(H / lh) + 1, its = [], ra = Math.max(1, V.sc_run);
        setFont(fs, fam);
        for (let c = 0; c < C; c++) {
          let on = false, run = 0;
          for (let r = 0; r < rows; r++) {
            if (run-- <= 0) { on = R() < V.sc_dens; run = Math.floor(R() * (on ? 2 * ra - 1 : 1.4 * ra)); }
            if (!on) continue;
            let t = word(), w = ctx.measureText(t).width;
            if (w > cw * 0.92) { t = oneWord(); w = ctx.measureText(t).width; }         // a word keeps to its column
            const x = c * cw + (R() < V.sc_off ? R() * Math.max(0, cw * 0.92 - w) * 0.8 : 0);
            const it = item({ x, y: r * lh, w, h: lh, t, fs, fam, ink: P.ink, lane: c, slot: c * cw + cw * 0.92 - x, fpx: fs * 1.15 });
            if (R() < V.sc_hl) { it.fill = pick(P.m); it.ink = R() < 0.5 ? P.bg : P.ink; if (R() < V.sc_hollow) it.t = ''; }
            else if (R() < V.sc_fade) it.ink = P.dim;
            its.push(it);
          }
        }
        its.lanes = { axis: 'y', n: C, span: Array(C).fill(rows * lh), pad: Array(C).fill(lh), pre: 'sc' };
        return its;
      },
      highlight(P, fam) {
        const fs = lookFs('highlight');
        return runLines(fs, fam, V.hi_lead, V.hi_wsp, V.hi_crop, (it) => {
          it.ink = P.ink; it.fpx = fs * V.hi_bh;
          if (R() < V.hi_hl) { it.fill = pick(P.m); it.ink = R() < 0.6 ? P.ink : P.bg; if (R() < V.hi_hollow) it.t = ''; }
          else if (R() < V.hi_fade) it.ink = P.dim;
        });
      },
      big(P, fam) {              // a few big lines, repeated down the page; each row a loop of words that can travel sideways
        const W = VW(), H = VH(), bfs = V.bg_size * dpr, wt = V.bg_weight, lh = bfs * V.bg_lead, n = Math.max(1, Math.round(V.bg_n)), its = [];
        setFont(bfs, fam, wt);
        const lines = [], sp = bfs * 0.28, side = V.bg_side;
        for (let i = 0; i < n; i++) {     // each line runs past the width, cut by its edges, and is long enough to loop unseen
          const ws = [], widths = [], want = W * (1 + R() * 0.6); let tw = 0, mx = 0;
          while ((tw < want || tw < W + 2 * (mx + sp)) && ws.length < 60) { const w = oneWord(), ww = ctx.measureText(w).width; ws.push(w); widths.push(ww); mx = Math.max(mx, ww); tw += ww + sp; }
          lines.push({ ws, widths, tot: tw - sp, pad: mx + sp, right: side === 'right' || (side === 'mix' && R() < 0.5), shift: R() * V.bg_crop * bfs * 3 });
        }
        if (side === 'mix' && R() < 0.5) { const r = R() < 0.5; lines.forEach((l) => { l.right = r; }); }   // some pages all one way
        let li = Math.floor(R() * n), row = 0;
        const span = [], pad = [], start = [];
        for (let y = -lh * R() * 0.5; y < H; y += lh, li = (li + 1) % n, row++) {
          const L = lines[li];
          span.push(L.tot + sp); pad.push(L.pad); start.push(L.right ? W - L.tot + L.shift : -L.shift);
          let x = 0;
          L.ws.forEach((t, k) => {
            const it = item({ x, y, w: L.widths[k], h: lh, t, fs: bfs, fam, ink: P.ink, weight: wt, lane: row });
            if (R() < V.bg_hl) { it.fill = pick(P.m); if (R() < 0.5) it.ink = P.bg; }
            its.push(it); x += L.widths[k] + sp;
          });
        }
        its.lanes = { axis: 'x', n: row, span, pad, start, pre: 'bg' };
        return its;
      },
      caps(P, fam) {             // capitals on a grid of letter cells (every cell is an item, so letters can come and go)
        const W = VW() - o.inset() * dpr, H = VH(), cfs = V.cp_size * dpr, cw = cfs * V.cp_sp, ch = cfs * V.cp_rowsp, C = Math.max(2, Math.floor(W / cw)), rows = Math.ceil(H / ch), its = [];
        const cx = (W - C * cw) / 2;
        let stream = '';
        while (stream.length < C * rows * 1.1) stream += oneWord().toUpperCase() + ' ';
        let k = 0;
        const bands = [];
        for (let r = 0; r < rows; r++) {
          bands.push(R() < V.cp_band ? pick(P.m) : null);
          for (let c = 0; c < C; c++, k++) {
            let t = stream[k] || ' ';
            if (t !== ' ' && R() < V.cp_miss) t = R() < 0.75 ? ' ' : pick(GLYPHS);
            const it = item({ x: cx + c * cw, y: r * ch, w: cw, h: ch, t: t === ' ' ? '' : t, fs: cfs, fam, center: true, cap: true, r, binv: R() < 0.5 });
            it.box = R() < V.cp_boxed;
            if (R() < V.cp_filled) it.fill = R() < 0.5 ? P.ink : pick(P.m);
            its.push(it);
          }
        }
        its.bands = bands; its.capH = cfs * 1.12; its.ch = ch;
        return its;
      },
      fill(P, fam) {             // the column grid covered in blocks
        const fs = lookFs('fill'), W = VW() - o.inset() * dpr, H = VH(), C = Math.round(V.fl_cols), cw = W / C, lh = fs * V.fl_lead, rows = Math.ceil(H / lh), gap = V.fl_gap * dpr, vg = Math.min(gap, lh * 0.4), its = [];   // rows keep most of their height
        setFont(fs, fam);
        const bg = pick(P.m);
        for (let c = 0; c < C; c++) for (let r = 0; r < rows; r++) {
          const it = item({ x: c * cw, y: r * lh, w: Math.max(1, cw - gap), h: lh, t: '', fs, fam, ink: P.ink, fr: [c * cw, r * lh + vg / 2, Math.max(1, cw - gap), lh - vg] });
          if (R() < V.fl_blocks) it.fill = R() < V.fl_mix ? pick(P.m) : bg;
          if (R() < V.fl_words) { it.t = word(); it.ink = R() < V.fl_fade ? P.dim : P.ink; it.wfit = true; }
          if (it.fill || it.t) its.push(it);
        }
        its.flc = bg;
        return its;
      },
    };
    function weighted(list) {    // a look by its How often
      const ws = list.map((id) => Math.max(0, +V[PRE[id] + '_w'] || 0)), tot = ws.reduce((a, b) => a + b, 0);
      if (!tot) return pick(list);
      let r = R() * tot;
      for (let i = 0; i < list.length; i++) { r -= ws[i]; if (r < 0) return list[i]; }
      return list[list.length - 1];
    }
    function fontOf() { return FONTS[V.font === 'mix' ? pick(['sans', 'sans', 'mono', 'serif']) : V.font] || FONTS.sans; }
    function playing() {            // the looks that may be picked: the solo one, else those switched on
      if (V.solo && V.solo !== 'none' && PRE[V.solo]) return [V.solo];
      return LOOKS.map((l) => l[0]).filter((id) => V['lk_' + id] === 'on');
    }
    function cut(sameLook, force) {
      const list = playing();
      if (!force && !list.length) { page = null; lastLook = ''; return; }   // nothing on: an empty page
      let id = force || lastLook;
      if (!force) {
        if (!sameLook && !(list.includes(id) && R() < V.same)) { const others = list.length > 1 ? list.filter((x) => x !== lastLook) : list; id = weighted(others); }
        if (!list.includes(id)) id = weighted(list);
      }
      cuts++;
      build(id, Math.floor(Math.random() * 4294967296), beatsNow(), cuts);
      lastLook = id;
      if (!sameLook && o.onLook) o.onLook();
    }
    function build(id, seed, t0, n) {  // lay the page out (again) from its seed
      const prev = page;
      srand(seed); SEED = seed; WI = 0;
      CASE = V.case === 'mixed' ? pick(['as', 'lower', 'upper', 'as']) : V.case;
      const P = palette(n), fam = fontOf(), ap = V[PRE[id] + '_ap'];
      const its = BUILD[id](P, fam);
      its.forEach((it) => { it.d = R() * V.stag; it.seed = R(); });
      const L = its.lanes || null;
      if (L) {    // where each lane has travelled to: kept when the same page is laid out again
        L.off = prev && prev.seed === seed && prev.lanes && prev.lanes.n === L.n ? prev.lanes.off : (L.start || []).concat(Array(L.n).fill(0)).slice(0, L.n);
      }
      page = { id, P, its, t0, fam, seed, n, lanes: L, bands: its.bands, appear: !ap || ap === 'page' ? V.appear : ap };
    }
    function showLook(id) { cut(false, id); }
    function lookSwitched(id, v) {
      if (!api.ready) return;
      if (v === 'on') showLook(id);
      else if (!page || page.id === id) cut(false);
    }
    function allLooks(v) { LOOKS.forEach((l) => o.set('lk_' + l[0], v)); o.set('solo', 'none'); cut(false); }
    function soloChanged() { if (api.ready) cut(false); }
    // a setting changed: the page on show is laid out again from its seed (same words, same places), so the change is all you see.
    // How words appear / Spread over / Typing speed play the page's way in again. Travel and network settings work live.
    const WORDKEYS = ['src', 'mine', 'frag', 'case', 'font', 'size', 'brk_words', 'brk_letters', 'brk_how', 'c0', 'c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'palmode', 'inv', 'invmode', 'base', 'swapc'], REPLAY = ['appear', 'stag', 'tspeed'];
    const LIVE = /^(rs_.*|sc_speed|sc_dir|sc_var|bg_speed|bg_dir|bg_var|(sc|bg|cp)_net.*|outl|ol_w|cp_step|cp_live|cp_flick|cp_mjump)$/;
    let redo = 0;
    function changed(k) {
      if (!api.ready || !page || LIVE.test(k)) return;
      const pre = PRE[page.id] + '_';
      if (k === pre + 'w' || !(k.startsWith(pre) || WORDKEYS.includes(k) || REPLAY.includes(k))) return;
      redo = Math.max(redo, k === pre + 'ap' || REPLAY.includes(k) ? 2 : 1);
    }
    const beatsNow = () => o.beats();
    // ---------------------------------------------------------------- between cuts
    // the look's own shares, so churn keeps them (0 highlighted: a block never comes; 0 faded: no word turns grey)
    const MARKS = { scatter: ['sc_hl', 'sc_hollow', 'sc_fade', 0.5], highlight: ['hi_hl', 'hi_hollow', 'hi_fade', 0.4], fill: ['fl_blocks', null, 'fl_fade', 0] };
    function churn(P) {          // a share of the words change: a block comes or goes, a word is swapped for one that fits its place
      if (!page || !V.churn) return;
      const m = MARKS[page.id];
      page.its.forEach((it) => {
        if (R() >= V.churn * 0.5 || it.center || it.weight) return;
        const r = R();
        if (r < 0.4) {                                   // the block: drawn again at the look's share
          if (!m) return;
          const on = R() < V[m[0]];
          if (on && !it.fill) {
            it.fill = page.id === 'fill' && page.its.flc && R() >= V.fl_mix ? page.its.flc : pick(P.m);
            if (page.id !== 'fill') { it.ink = R() < m[3] ? P.bg : P.ink; if (m[1] && R() < V[m[1]]) it.t = ''; }
          } else if (!on && it.fill) {
            it.fill = null;
            if (page.id !== 'fill') { it.ink = P.ink; if (!it.t) it.t = fitWord(it) || ''; }
          }
        }
        else if (r < 0.8 && it.t && !it.wfit) { const t = fitWord(it); if (t) { it.t = t; it.w = ctx.measureText(t).width; } }
        else if (m && !it.fill) it.ink = R() < V[m[2]] ? P.dim : P.ink;   // grey again at the look's share
      });
    }
    function fitWord(it) {       // a new word no wider than its place (a few tries, else none)
      setFont(it.fs, it.fam, it.weight);
      for (let i = 0; i < 8; i++) { const t = oneWord(); if (!it.slot || ctx.measureText(t).width <= it.slot) return t; }
      return null;
    }
    // Spaced capitals › Keeps changing: on each step some cells take a new letter (flickering in), and some marks cut elsewhere
    function capsStep() {
      const its = page.its, P = page.P, now = nowMs();
      if (V.cp_live > 0) for (const it of its) {
        if (R() >= V.cp_live) continue;
        let t = pick(oneWord().toUpperCase().replace(/ /g, '') || 'A');
        if (R() < V.cp_miss) t = R() < 0.75 ? '' : pick(GLYPHS);
        if (t === it.t) continue;
        it.t = t;
        const f = V.cp_flick; it.fln = f === 'mix' ? (R() < 0.5 ? 1 : 2) : +f; it.fl = now;
      }
      if (V.cp_mjump > 0) {
        for (const it of its) {
          if (it.box && R() < V.cp_mjump) { const o = pick(its); if (!o.box) { o.box = true; it.box = false; } }
          if (it.fill && R() < V.cp_mjump) { const o = pick(its); if (!o.fill) { o.fill = it.fill; it.fill = null; } }
        }
        const B = page.bands;
        for (let r = 0; r < B.length; r++) if (B[r] && R() < V.cp_mjump) { const to = Math.floor(R() * B.length); if (!B[to]) { B[to] = B[r]; B[r] = null; } }
      }
    }
    // a lane's speed now (canvas px/s): live from the panel, its way and its own variation from the page's seed
    function laneSpeed(L, i) {
      const pre = L.pre, d = V[pre + '_dir'];
      const way = d === 'same' ? 1 : d === 'opp' ? (i % 2 ? -1 : 1) : (hr(page.seed, i, 3) < 0.5 ? -1 : 1);
      return V[pre + '_speed'] * dpr * way * (1 + V[pre + '_var'] * (2 * hr(page.seed, i, 4) - 1));
    }
    function travel(dt) {
      const L = page && page.lanes;
      if (!L || !V[L.pre + '_speed']) return;
      for (let i = 0; i < L.n; i++) L.off[i] = mod(L.off[i] + laneSpeed(L, i) * dt, L.span[i] * 1e3);
    }
    // where an item is drawn: its lane's travel, looping round the lane (it leaves one edge and comes back in at the other)
    function posOf(it) {
      const L = page.lanes;
      if (!L || it.lane == null) return [it.x, it.y];
      const i = it.lane, s = L.span[i], p = L.pad[i];
      if (L.axis === 'y') return [it.x, mod(it.y + L.off[i] + p, s) - p];
      return [mod(it.x + L.off[i] + p, s) - p, it.y];
    }

    // ---------------------------------------------------------------- drawing
    function shown(it, age, mode, flickT) {   // its way in: not yet, flickering, or typed so far (returns the text to draw, or null)
      const a = age - it.d;
      if (a < 0) return null;
      if (mode === 'flicker' && a < 0.35 && ((it.seed * 997 + flickT) % 3) < 1.4) return null;
      if (mode === 'type' && it.t) { const n = Math.floor(a * V.tspeed); if (n <= 0 && !it.fill) return null; return it.t.slice(0, Math.max(0, n)); }
      return it.t;
    }
    // a look's Network: joined words linked to their nearest joined words (Scatter: other columns, Big lines: other lines, Spaced capitals: other rows)
    const NET = { scatter: 'sc', big: 'bg', caps: 'cp' };
    function drawNet(age, mode, flickT, P, xf) {
      const pre = NET[page.id], amt = pre && V[pre + '_net'];
      if (!(amt > 0)) return;
      const pts = [], g = (k) => V[pre + '_net' + k];
      for (const it of page.its) {
        if ((it.cap && !it.t) || hr(page.seed, Math.floor(it.seed * 1e6), 11) >= amt || shown(it, age, mode, flickT) == null) continue;
        let [x, y] = posOf(it);
        if (xf) [x, y] = xf(x, y, it.w, it.h);
        if (y < -it.h || y > VH() || x > VW() + it.w || x + it.w < -it.w) continue;
        if (it.cap) pts.push([x + it.w / 2, y + it.h / 2, it.r]);          // a letter: its cell's middle (lines run under the letters)
        else pts.push([x - it.fs * (it.weight ? 0.14 : 0.3), y + it.h / 2, it.lane]);   // a word: just before it
      }
      const across = g('across') !== 'any', reach = g('reach') * VW(), K = Math.round(g('k')), seen = new Set(), lw = g('w') * dpr;
      ctx.strokeStyle = ctx.fillStyle = g('col') === 'dim' ? P.dim : g('col') === 'mark' ? P.m[0] : P.ink;
      ctx.lineWidth = lw;
      ctx.lineCap = 'round';
      ctx.setLineDash(g('dash') === 'dot' ? [0.01, lw * 2 + 4 * dpr] : []);
      ctx.beginPath();
      for (let i = 0; i < pts.length; i++) {
        const near = [];
        for (let j = 0; j < pts.length; j++) {
          if (j === i || (across && pts[j][2] === pts[i][2])) continue;
          const d = Math.hypot(pts[j][0] - pts[i][0], pts[j][1] - pts[i][1]);
          if (d <= reach && d > 0) near.push([d, j]);
        }
        near.sort((a, b) => a[0] - b[0]);
        for (const [d, j] of near.slice(0, K)) {
          const key = i < j ? i + ',' + j : j + ',' + i;
          if (seen.has(key)) continue;
          seen.add(key);
          const [x1, y1] = pts[i], [x2, y2] = pts[j];
          ctx.moveTo(x1, y1);
          if (g('shape') === 'curve') {
            const s = (i + j) % 2 ? 0.3 : -0.3;
            ctx.quadraticCurveTo((x1 + x2) / 2 - (y2 - y1) * s, (y1 + y2) / 2 + (x2 - x1) * s, x2, y2);
          } else ctx.lineTo(x2, y2);
        }
      }
      ctx.stroke();
      ctx.setLineDash([]);
      if (g('dots') !== 'none' && seen.size) {
        const r = Math.max(1.5 * dpr, lw * 1.6);
        for (const [x, y] of pts) {
          if (g('dots') === 'dot') { ctx.beginPath(); ctx.arc(x, y, r, 0, 6.2832); ctx.fill(); }
          else ctx.fillRect(x - r, y - r, r * 2, r * 2);
        }
      }
    }
    function draw(b) {
      const W = VW(), H = VH(), P0 = page.P, age = b - page.t0, mode = page.appear, now = nowMs();
      // Reacts to sound, for this frame: colours swapped, spacing spread, the size pulse, outline flips, highlights lit
      const inv = V.rs_inv === 'toggle' ? SND.inv : V.rs_inv === 'flash' && SND.t - SND.invT < V.rs_invhold;
      const sw = (c) => (c === P0.bg ? P0.ink : c === P0.ink ? P0.bg : c);
      const P = inv ? Object.assign({}, P0, { bg: P0.ink, ink: P0.bg }) : P0;
      const ky = V.rs_lead * SND.env[V.rs_spband], kx = V.rs_wide * SND.env[V.rs_spband], cx = (W - o.inset() * (view() ? 1 : dpr)) / 2, cy = H / 2;
      const spread = ky > 1e-3 || kx > 1e-3;
      const at = (x, y, w, h) => [cx + (x + w / 2 - cx) * (1 + kx) - w / 2, cy + (y + h / 2 - cy) * (1 + ky) - h / 2];
      const pulse = V.rs_size > 0 && SND.pz > 0.004 ? V.rs_size * SND.pz : 0;
      const HL = V.rs_hl > 0;
      const mk = (i) => P.m[Math.floor(hr(page.seed, i, 21) * P.m.length)];
      if (o.clear && o.clear()) ctx.clearRect(0, 0, W, H); else { ctx.fillStyle = P.bg; ctx.fillRect(0, 0, W, H); }   // a layer over a picture: no background
      ctx.textBaseline = 'middle';
      const flickT = Math.floor(now / 45);
      if (page.bands) {          // Spaced capitals' colour bands, under the letters
        const ch = page.its.ch, bh = Math.min(ch, page.its.capH);
        page.bands.forEach((c, r) => {
          const a = HL ? litA(page.blt && page.blt[r], r, 18) : 1;
          if (c && a > 0) { ctx.globalAlpha = a; ctx.fillStyle = inv ? sw(c) : c; const yy = spread ? at(0, r * ch, W, ch)[1] : r * ch; ctx.fillRect(0, yy + (ch - bh) / 2, W, bh); ctx.globalAlpha = 1; }
        });
      }
      drawNet(age, mode, flickT, P, spread ? at : null);
      let font = '';
      for (let i = 0; i < page.its.length; i++) {
        const it = page.its[i];
        let t = shown(it, age, mode, flickT);
        if (t == null) continue;
        if (it.fl != null) {     // a new capital flickering in: off, on (, off, on)
          const k = Math.floor((now - it.fl) / 55);
          if (k >= it.fln * 2) it.fl = null; else if (k % 2 === 0) t = '';
        }
        let [x, y] = posOf(it);
        if (spread) [x, y] = at(x, y, it.w, it.h);
        if (y > H || y + it.h < 0 || x > W || x + it.w < -it.fs) continue;
        // highlights from sound: its block only while lit (fading); a word whose ink was the block's turns plain ink when unlit
        let fill = it.fill, ia = 1;
        if (HL) {
          ia = hlCand(it) ? litA(it.lt, i, 17) : 0;
          if (!fill && ia > 0) fill = mk(i);
          if (ia <= 0) fill = null;
          if (!fill && !t && !it.cap) continue;
        }
        const sc = pulse && hr(page.seed, i, 31 + SND.pzN % 64) < V.rs_szshare ? 1 + pulse : 1;
        if (sc !== 1) { ctx.save(); const mx = x + it.w / 2, my = y + it.h / 2; ctx.translate(mx, my); ctx.scale(sc, sc); ctx.translate(-mx, -my); }
        const f = (it.weight || '') + ' ' + Math.round(it.fs) + 'px ' + it.fam;
        if (f !== font) { ctx.font = f; font = f; }
        const pad = it.pad != null ? it.pad : it.fs * 0.12;
        let ink = inv ? sw(it.ink) : it.ink, box = it.box;
        if (HL && it.fill && ia < 0.5 && it.ink === P0.bg) ink = P.ink;      // its block is gone: plain ink
        if (it.cap) {            // capitals take their colours from their row's band
          const bc = page.bands[it.r] && (!HL || litA(page.blt && page.blt[it.r], it.r, 18) > 0.5);
          ink = fill && ia >= 0.5 ? P.bg : bc && it.binv ? P.bg : P.ink;
          box = it.box ? (bc ? P.bg : P.ink) : null;
        }
        if (fill) {
          ctx.fillStyle = inv ? sw(fill) : fill;
          if (ia < 1) ctx.globalAlpha = ia;
          if (it.fr) { const fx = spread ? at(it.fr[0], it.fr[1], it.fr[2], it.fr[3]) : it.fr; ctx.fillRect(fx[0], fx[1], it.fr[2], it.fr[3]); }
          else if (it.cap) ctx.fillRect(x, y + it.h * 0.06, it.w, it.h * 0.88);
          else { const fh = Math.min(it.fpx || it.h * 0.9, it.h);   // never taller than its line, so blocks don't overlap the next one
            ctx.fillRect(x - pad, y + (it.h - fh) / 2, it.w + pad * 2, fh); }
          ctx.globalAlpha = 1;
        }
        if (box) { ctx.strokeStyle = box; ctx.lineWidth = Math.max(1, it.fs * 0.05); ctx.strokeRect(x + 1, y + it.h * 0.08, it.w - 2, it.h * 0.84); }
        if (t) {
          let ol = V.outl > 0 && hr(page.seed, Math.floor(it.seed * 1e6), 13) < V.outl;   // Words › Outlined: the same words stay outlined
          if (V.rs_ol > 0 && SND.olN && hr(page.seed, i, 40 + SND.olN % 64) < V.rs_ol * SND.olS) ol = !ol;   // flipped by the last hit
          const put = ol ? (s, a, b2) => ctx.strokeText(s, a, b2) : (s, a, b2) => ctx.fillText(s, a, b2);
          if (ol) { ctx.strokeStyle = ink; ctx.lineWidth = V.ol_w * dpr; ctx.lineJoin = 'round'; } else ctx.fillStyle = ink;
          if (it.center) { ctx.textAlign = 'center'; put(t, x + it.w / 2, y + it.h / 2); ctx.textAlign = 'left'; }
          else if (it.wfit) { ctx.save(); ctx.beginPath(); ctx.rect(x, y, it.w, it.h); ctx.clip(); put(t, x + pad, y + it.h / 2); ctx.restore(); }
          else put(t, x, y + it.h / 2);
        }
        if (sc !== 1) { ctx.restore(); font = ''; }      // (restore puts the old font back too)
      }
    }

    // ---------------------------------------------------------------- Reacts to sound
    const LV = { kick: 'bass', snare: 'mid', hat: 'high', loud: 'level' }, EVB = { 'snd-kick': 'kick', 'snd-snare': 'snare', 'snd-hat': 'hat', 'snd-loud': 'loud' };
    const SND = { q: [], n: {}, env: { kick: 0, snare: 0, hat: 0, loud: 0 }, pz: 0, pzN: 0, olN: 0, olS: 0, inv: false, invT: -9, t: 0 };
    const level = (b) => { const s = o.sound ? o.sound() : C.sound; try { return s && s.level ? +s.level(LV[b]) || 0 : 0; } catch (e) { return 0; } };
    function hit(ev, sg) { const b = EVB[ev]; if (b && SND.q.length < 64) SND.q.push([b, sg == null ? 1 : +sg]); }   // (a layer not drawn for a while keeps only a few)
    function soundStep(dt) {
      SND.t += dt;
      for (const b in SND.env) {           // each band's level, rising at once and settling over Settles over
        const L = level(b), e = SND.env[b];
        SND.env[b] = L > e ? e + (L - e) * (1 - Math.exp(-dt / 0.03)) : e + (L - e) * (1 - Math.exp(-dt / Math.max(0.03, V.rs_spset)));
      }
      SND.pz *= Math.exp(-dt / Math.max(0.03, V.rs_szfade) * 2.3);
      const q = SND.q.splice(0);
      if (!page) return;
      for (const [b, sg] of q) {
        if (V.rs_hl > 0 && V.rs_hlhow === 'hits' && b === V.rs_hlband) lightUp(sg);
        if (V.rs_size > 0 && b === V.rs_szband) { SND.pz = Math.max(SND.pz, sg); SND.pzN++; }
        if (b === V.rs_swband) {
          if (V.rs_ol > 0) { SND.olN++; SND.olS = sg; }
          if (V.rs_inv === 'toggle') SND.inv = !SND.inv; else if (V.rs_inv === 'flash') SND.invT = SND.t;
        }
      }
    }
    const hlCand = (it) => !!(it.fill || (V.rs_hlwho === 'any' && (it.t || it.fr)));
    function lightUp(sg) {                 // a hit: a share of the candidates lights (and the rows of Spaced capitals' bands)
      const share = V.rs_hl * sg, same = V.rs_hlpick === 'same';
      page.its.forEach((it, i) => { if (hlCand(it) && (same ? hr(page.seed, i, 17) : R()) < share) it.lt = SND.t; });
      if (page.bands) { page.blt = page.blt || []; page.bands.forEach((c, r) => { if ((same ? hr(page.seed, r, 18) : R()) < share) page.blt[r] = SND.t; }); }
    }
    function litA(lt, i, k) {              // how lit (0..1): by its last hit, or by the level
      if (V.rs_hlhow === 'level') { const sh = V.rs_hl * Math.min(1, SND.env[V.rs_hlband] * 1.15); return Math.max(0, Math.min(1, (sh - hr(page.seed, i, k)) * 25)); }
      if (lt == null) return 0;
      const a = SND.t - lt, f = Math.max(0.05, V.rs_hlfade);
      return a < f * 0.25 ? 1 : Math.max(0, 1 - (a - f * 0.25) / (f * 0.75));
    }

    // one frame: the clock (a new look every N beats, some skipped, some half way), churn, Spaced capitals' changes, travel, then draw
    let capAt = null;
    function step(b, dt, paused, frozen) {
      if (!paused) {
        const ev = +V.every;
        if (ev > 0 && !frozen) {
          const half = ev / 2, slot = Math.floor(b / half);
          if (slotAt == null) slotAt = slot;
          if (slot !== slotAt) {
            const onBeat = slot % 2 === 0;
            if (onBeat ? R() >= V.irreg * 0.5 : R() < V.irreg * 0.3) cut(false);
            slotAt = slot;
          }
        }
        const st = Math.floor(b * 4);
        if (beatAt != null && st !== beatAt && page) churn(page.P);
        beatAt = st;
        const cs = Math.floor(b / (+V.cp_step || 0.5));
        if (capAt != null && cs !== capAt && page && page.id === 'caps') capsStep();
        capAt = cs;
        travel(dt);
      }
      soundStep(paused ? 0 : dt);
      if (redo && page) { build(page.id, page.seed, redo === 2 ? b : page.t0, page.n); redo = 0; }
      if (page) draw(paused ? page.t0 + 99 : b);
      else if (o.clear && o.clear()) ctx.clearRect(0, 0, VW(), VH());
      else { ctx.fillStyle = V.c0; ctx.fillRect(0, 0, VW(), VH()); }
    }
    /* the page as it is at a moment, worked out from the beat alone (the studio: a scrub, a loop and a render all show the same).
       m = { b beats, t seconds, bps beats a second, jumped, seed (which variation), key (all settings but the live ones, as one text) }.
       Every half slot of New look every decides by its own number whether it cuts, to which look and with which words; churn and
       Spaced capitals' changes are drawn from the number of their sixteenth. A look asked for by hand holds until the next cut. */
    const EX = { key: null, chain: '', upto: -1, n: 0, id: '', slot: 0, page: '', q: 0, hand: null };
    const int = (s, i, k) => Math.floor(hr(s, i, k) * 4294967295) + 1;
    function slotLook(i, seed) {           // which look slot i cuts to (the same rules as cut)
      const list = playing(); srand(int(seed, i, 21));
      if (!list.length) return '';
      let id = EX.id;
      if (!(list.includes(id) && R() < V.same)) id = weighted(list.length > 1 ? list.filter((x) => x !== id) : list);
      return list.includes(id) ? id : weighted(list);
    }
    function at(m) {
      const ev = +V.every, half = ev / 2, seed = Math.round(m.seed || 1), slot = ev > 0 ? Math.max(0, Math.floor(m.b / half + 1e-6)) : 0;
      const ck = [seed, ev, V.irreg, V.same, V.solo].concat(LOOKS.map((l) => V['lk_' + l[0]] + ':' + V[l[3] + '_w'])).join();
      if (m.jumped) EX.hand = null;
      if (EX.chain !== ck || slot < EX.upto) { EX.chain = ck; EX.upto = -1; EX.n = 0; EX.id = ''; EX.slot = 0; if (EX.hand && EX.hand.b > m.b) EX.hand = null; }
      for (let i = EX.upto + 1; i <= slot; i++) {
        const r = hr(seed, i, 20);
        if (i && !(i % 2 === 0 ? r >= V.irreg * 0.5 : r < V.irreg * 0.3)) continue;
        EX.n++; EX.id = slotLook(i, seed); EX.slot = i;
      }
      EX.upto = slot;
      let id = EX.id, t0 = ev > 0 ? EX.slot * half : 0, sd = int(seed, EX.slot, 22), n = EX.n;
      if (EX.hand && EX.hand.b >= t0) { id = EX.hand.id || id; t0 = EX.hand.b; sd = int(seed, Math.round(t0 * 96), 23); n += EX.hand.n; } else EX.hand = null;
      const q = Math.floor(m.b * 4 + 1e-6), pk = id + sd, ms = (b) => (m.t - (m.b - b) / m.bps) * 1000;
      const caps = Math.max(1, Math.round((+V.cp_step || 0.5) * 4));
      nowMs = () => m.t * 1000;
      if (!id) page = null;
      else if (m.jumped || pk !== EX.page || m.key !== EX.key || !page) {
        const same = !m.jumped && pk === EX.page && page;
        if (!same) page = null;
        build(id, sd, t0, n);
        EX.q = Math.max(Math.floor(t0 * 4 + 1e-6), q - 64);       // what changed since the cut, played again (four bars at most)
        if (!same) travel(Math.max(0, (m.b - t0) / m.bps));
      } else travel(m.dt);
      EX.page = id ? pk : ''; EX.key = m.key; lastLook = id;
      if (page) while (EX.q < q) {
        EX.q++;
        nowMs = () => ms(EX.q / 4);
        srand(int(sd, EX.q, 24)); churn(page.P);
        if (id === 'caps' && EX.q % caps === 0) { srand(int(sd, EX.q, 25)); capsStep(); }
      }
      nowMs = () => m.t * 1000;
      soundAt(m, sd, m.t - (m.b - t0) / m.bps);
      const v = view(); ctx.setTransform(v ? v[2] : 1, 0, 0, v ? v[2] : 1, 0, 0);
      if (page) draw(m.b);
      else if (o.clear && o.clear()) ctx.clearRect(0, 0, VW(), VH());
      else { ctx.fillStyle = V.c0; ctx.fillRect(0, 0, VW(), VH()); }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    }
    /* Reacts to sound, for at(). m.sound = { all(band): every hit of the file, [[seconds, strength], …], or null when the sound is live;
       now(): the hits since the last frame, [[band, strength], …]; level(band, seconds) }. With a file everything is worked out from
       its hits, each by its number, so a moment always looks the same; what came before a jump is played again first. */
    const SA = { t: 0, page: null };
    function soundAt(m, sd, from) {
      const s = m.sound, bands = Object.keys(SND.env); if (!s) return;
      const lists = {}; bands.forEach((b) => { lists[b] = s.all(b); });
      const jump = m.jumped || m.again || m.t < SA.t || m.t - SA.t > 0.5, fresh = page !== SA.page, S0 = SA.t;
      const settle = (dt, t) => bands.forEach((b) => { const L = s.level(b, t), e = SND.env[b];
        SND.env[b] = e + (L - e) * (1 - Math.exp(-dt / (L > e ? 0.03 : Math.max(0.03, V.rs_spset)))); });
      if (jump) {
        bands.forEach((b) => { SND.env[b] = 0; }); SND.pz = 0; SND.olN = 0; SND.inv = false; SND.invT = -9;
        if (V.rs_lead > 0 || V.rs_wide > 0 || (V.rs_hl > 0 && V.rs_hlhow === 'level')) for (let i = 240; i > 0; i--) settle(1 / 60, m.t - (i - 1) / 60);
      } else if (m.dt > 0) settle(m.dt, m.t);
      if (!jump) SND.pz *= Math.exp(-(m.t - S0) / Math.max(0.03, V.rs_szfade) * 2.3);
      SND.t = m.t; SA.t = m.t; SA.page = page;
      const one = (b, t, sg, n) => {        // the n-th hit of its band, at t
        if (V.rs_hl > 0 && V.rs_hlhow === 'hits' && b === V.rs_hlband && page && t >= from && (jump || fresh || t > S0)) { SND.t = t; srand(int(sd, n, 26)); lightUp(sg); SND.t = m.t; }
        if (!jump && t <= S0) return;
        if (V.rs_size > 0 && b === V.rs_szband) { SND.pz = Math.max(SND.pz, sg * Math.exp(-(m.t - t) / Math.max(0.03, V.rs_szfade) * 2.3)); SND.pzN = n; }
        if (b === V.rs_swband) { SND.olN = n; SND.olS = sg; SND.inv = V.rs_inv === 'toggle' && n % 2 === 1; SND.invT = t; }
      };
      const live = [];
      for (const b of bands) {
        const L = lists[b]; if (!L) continue;
        let i = L.length; while (i > 0 && L[i - 1][0] > m.t) i--;
        let j = i; const since = jump || fresh ? Math.min(m.t - 8, jump ? m.t : S0) : S0;
        while (j > 0 && L[j - 1][0] > since) j--;
        if (jump && j === i && i) j = i - 1;                          // the last hit still counts for what it switched
        for (; j < i; j++) live.push([L[j][0], b, L[j][1], j + 1]);
      }
      if (!lists.kick) for (const [b, sg] of s.now()) live.push([m.t, b, sg, (SND.n[b] = (SND.n[b] || 0) + 1)]);
      live.sort((x, y) => x[0] - y[0]).forEach((h) => one(h[1], h[0], h[2], h[3]));
    }
    /* a look by hand, for at(): id, or none = the look on show, dealt again */
    const byHand = (b, id) => { EX.hand = { b, id: id || '', n: ((EX.hand && EX.hand.n) || 0) + 1 }; };
    const other = () => { const list = playing().filter((x) => x !== lastLook); return list.length ? weighted(list) : lastLook; };
    const api = {
      at, byHand, other, hit,
      ready: false, step, cut, changed, playing, showLook, lookSwitched, allLooks, soloChanged,
      get page() { return page; },
      dpr(d) { if (d !== dpr) { dpr = d; if (page) redo = Math.max(redo, 1); } },
      resized() { if (page) redo = Math.max(redo, 1); },
      newLook() { cut(false); }, deal() { cut(true); },
    };
    return api;
  }

  // the controls again, every key renamed (the Type layer keeps its settings apart from the page's own)
  function prefixRows(groups, pre) {
    const un = (v) => new Proxy({}, { get: (_, k) => v[pre + String(k)] });
    const row = (r) => {
      const n = Object.assign({}, r);
      if (r.k) n.k = pre + r.k;
      if (r.colors) n.colors = r.colors.map((c) => Object.assign({}, c, { k: pre + c.k }));
      if (r.when && typeof r.when === 'function') { const f = r.when; n.when = (v) => f(un(v)); }
      else if (r.when) { n.when = {}; Object.keys(r.when).forEach((k) => { n.when[pre + k] = r.when[k]; }); }
      return n;
    };
    return groups.map((g) => Object.assign({}, g, { rows: g.rows.map(row) }));
  }
  C.words = { WORDS, GLYPHS, FONTS, LOOKS, PRE, PALS, tabs, engine, only, prefixRows };
})();
