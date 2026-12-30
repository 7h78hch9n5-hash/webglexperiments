/* Corridor, the light streaks: fine lines of light running along the walls, and the end wall that plays the sound as a picture.
   Both show the same thing. The end wall is a spectrogram (low tones at the bottom, high ones at the top, a new column many times a
   second); the streaks are its newest column drawn out along the walls. CorridorStreaks.GLSL = the shader part, .sound() = the picture
   of the sound (a ring of columns in a small texture), .captions() = the small print on the end wall. */
'use strict';
const CorridorStreaks = (() => {
  const ROWS = 128, COLS = 256, RATE = 40;                 // slices of the sound; columns kept; columns a second

  const GLSL = `
    uniform sampler2D uStTex;                              // the sound: across = time (a ring), up = low to high
    uniform vec4 uStA;                                     // brightness, lines, thickness, broken up
    uniform vec4 uStB;                                     // flow (summed up), follows the sound, seconds it takes to run 60 along, accent share
    uniform vec2 uStHead;                                  // the newest column, columns a second
    uniform vec3 uStDeep, uStMain, uStHot, uStAlt;
    float sh(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
    float sn1(float x, float s){ float i = floor(x), f = fract(x); f = f*f*(3.0 - 2.0*f); return mix(sh(vec2(i, s)), sh(vec2(i + 1.0, s)), f); }
    /* how loud height n (0 bottom .. 1 top) was, so many seconds ago */
    float heard(float n, float ago){
      float c = uStHead.x - clamp(ago*uStHead.y, 1.0, ${COLS - 4}.0);
      return texture2D(uStTex, vec2((c + 0.5)/${COLS}.0, clamp(n, 0.004, 0.996))).r;
    }
    /* y: where on the wall, in the hallway's own measure; n: the same as 0..1; z: how far along; ago: how old the sound is there; px: a pixel's size in y */
    vec3 streaks(float y, float n, float z, float ago, float px){
      float L = heard(n, ago);
      float level = mix(1.0, 0.3 + 1.9*L, uStB.y);
      // the lines come in groups with dark between them, and crowd toward the low end
      float g = sn1(y*0.55 + 3.0, 5.0)*0.6 + sn1(y*1.7, 9.0)*0.4;
      float prof = (0.3 + 1.2*smoothstep(0.32, 0.66, g))*(1.0 - 0.5*smoothstep(0.6, 1.0, n)) + 1.35*exp(-n*n*60.0);
      float lit = 0.0, white = 0.0; vec3 alt = vec3(0.0);
      float f = 0.8*uStA.y;
      for (int k = 0; k < 4; k++){
        float fk = float(k);
        float c = y*f + fk*7.31, id = floor(c), q = fract(c);
        float r = sh(vec2(id, 11.0 + fk)), r2 = sh(vec2(id, 47.0 + fk)), r3 = sh(vec2(id, 83.0 + fk));
        float w0 = mix(0.05, 0.22, r2*r2)*uStA.z*(k == 0 ? 1.4 : 1.0);
        float p = px*f, w = max(w0, p*0.75);                                    // never thinner than a pixel: fainter instead
        float d = (q - mix(0.3, 0.7, r3))/w;
        float edge = smoothstep(0.0, 0.12, q)*smoothstep(1.0, 0.88, q);
        float one = exp(-d*d)*min(1.0, w0/w)*edge * r*r*r*2.4;
        // each line is brighter and fainter along its length, and that slides along at a pace of its own
        float run = sn1(z*(0.012 + 0.03*r2) + uStB.x*(0.35 + 1.3*r3) + r*91.0, 3.0 + fk);
        run = mix(1.0, smoothstep(0.25, 0.8, run)*1.7, uStA.w);
        float a = mix(one*run, 0.6*w0*1.77, smoothstep(0.35, 0.9, p));           // too fine to tell apart: their average
        a *= (k == 0 ? 0.55 : k == 1 ? 1.0 : k == 2 ? 0.95 : 0.7);
        if (sh(vec2(id, 131.0 + fk)) < uStB.w*1.5 && k > 1) alt += uStAlt*a*1.1; else { lit += a; white += a*step(0.88, r)*(k > 0 ? 1.0 : 0.3); }
        f *= 2.7;
      }
      float amp = prof*level*uStA.x, v = lit*amp;
      vec3 col = (uStDeep*0.16 + uStMain*0.30*exp(-n*n*70.0))*prof*level*uStA.x                                 // the wall itself, faintly lit
               + uStDeep*min(v, 1.0)*1.3 + uStMain*smoothstep(0.12, 1.1, v)*1.2 + uStHot*(smoothstep(1.0, 3.0, v) + smoothstep(0.25, 1.6, white*amp)*0.8)
               + alt*amp;
      return 1.0 - exp(-col*1.25);
    }`;

  /* ---- the sound ---- */
  const N = 4096, SHIFT = 12, LO = 45, HI = 13000;
  let T = null;
  function tables(){
    T = {cos:new Float32Array(N/2), sin:new Float32Array(N/2), win:new Float32Array(N), rev:new Uint16Array(N), re:new Float32Array(N), im:new Float32Array(N)};
    for (let i=0;i<N/2;i++){ T.cos[i] = Math.cos(2*Math.PI*i/N); T.sin[i] = -Math.sin(2*Math.PI*i/N); }
    for (let i=0;i<N;i++){ T.win[i] = 0.5 - 0.5*Math.cos(2*Math.PI*i/N); let r = 0; for (let b=0;b<SHIFT;b++) r |= (i>>b & 1) << (SHIFT-1-b); T.rev[i] = r; }
  }
  /* the loudness (dB) of every slice, sec seconds into the file */
  function hear(s, sec, out){
    const {cos, sin, win, rev, re, im} = T, o = Math.round(sec*s.sr) - N/2;
    for (let i=0;i<N;i++){ const q = o + i; let v = 0; if (q >= 0 && q < s.len) for (const c of s.ch) v += c[q]; const r = rev[i]; re[r] = v/s.ch.length*win[i]; im[r] = 0; }
    for (let z=2; z<=N; z<<=1){ const h = z>>1, st = N/z; for (let i=0;i<N;i+=z) for (let k=0;k<h;k++){
      const a = i+k, b = a+h, c = cos[k*st], d = sin[k*st], x = re[b]*c - im[b]*d, y = re[b]*d + im[b]*c; re[b] = re[a]-x; im[b] = im[a]-y; re[a] += x; im[a] += y; } }
    for (let b=0;b<ROWS;b++){
      const f0 = s.edge[b], f1 = s.edge[b+1]; let e = 0;
      if (f1 - f0 < 1.5){ const f = (f0+f1)/2, i = Math.floor(f), g = f-i; e = (re[i]*re[i] + im[i]*im[i])*(1-g) + (re[i+1]*re[i+1] + im[i+1]*im[i+1])*g; }
      else { let n = 0; for (let i=Math.round(f0); i<Math.max(Math.round(f1), Math.round(f0)+1); i++, n++) e = Math.max(e, re[i]*re[i] + im[i]*im[i]); }
      out[b] = 10*Math.log10(e/(N*N) + 1e-11);
    }
  }
  function open(buf){
    if (!T) tables();
    const sr = buf.sampleRate, ch = []; for (let i=0;i<Math.min(2, buf.numberOfChannels);i++) ch.push(buf.getChannelData(i));
    const s = {ch, sr, len:buf.length, dur:buf.duration, edge:Array.from({length:ROWS+1}, (_, i)=> LO*Math.pow(HI/LO, i/ROWS)*N/sr), hi:new Float32Array(ROWS)};
    // how loud each slice gets in this file, from looks all through it, evened out so that high tones show as well as low ones
    const K = 160, all = [], one = new Float32Array(ROWS);
    for (let i=0;i<K;i++){ hear(s, (i+0.5)/K*s.dur, one); all.push(one.slice()); }
    const top = new Float32Array(ROWS); let max = -200;
    for (let b=0;b<ROWS;b++){ const l = all.map(a => a[b]).sort((x,y)=> x-y); top[b] = l[Math.floor(K*0.96)]; max = Math.max(max, top[b]); }
    for (let b=0;b<ROWS;b++){ let m = 0, n = 0; for (let i=Math.max(0,b-8); i<=Math.min(ROWS-1,b+8); i++){ m += top[i]; n++; } s.hi[b] = Math.max(m/n + 3, max - 42); }
    return s;
  }
  const rnd = (a, b)=>{ const x = Math.sin(a*127.1 + b*311.7)*43758.5453; return x - Math.floor(x); };
  const soft = (x, s)=>{ const i = Math.floor(x), f = x-i, g = f*f*(3-2*f); return rnd(i, s)*(1-g) + rnd(i+1, s)*g; };
  const cur = new Float32Array(ROWS);
  /* with no sound at all: made-up calls, clicks and hum. b in beats, so it keeps the tempo */
  function madeUp(b, out){
    const calls = [];
    for (let i=0;i<4;i++){                                                       // calls: tall and streaky, one every half beat or so
      const s = Math.floor(b*2) - i, age = b*2 - s - rnd(s, 1)*0.5;
      if (age < 0 || rnd(s, 2) < 0.42) continue;
      const len = 0.25 + 0.5*rnd(s, 3), e = Math.min(1, age*9)*Math.exp(-Math.pow(age/len, 2.4)); if (e < 0.02) continue;
      calls.push({e, top:0.35 + 0.62*rnd(s, 4), comb:16 + 40*rnd(s, 5), slide:(rnd(s, 6) - 0.5)*0.25*age, ph:rnd(s, 7)*6});
    }
    const bar = Math.floor(b/8), inBar = b - bar*8, tr = rnd(bar, 21)*4;                       // a run of clicks that swells and dies away
    const u = (inBar - tr)/3, train = u > 0 && u < 1 ? Math.sin(u*Math.PI)*Math.exp(-((inBar*5) % 1)*4.5) : 0;
    const kick = Math.exp(-(b - Math.floor(b))*4.5);
    for (let r=0;r<ROWS;r++){
      const x = r/(ROWS-1);
      let v = Math.exp(-x*8)*(0.45 + 0.35*soft(b*1.7, 31) + 0.45*kick) + 0.16*Math.exp(-x*3)*soft(b*6 + r*0.6, 33);
      for (const c of calls){ const h = x + c.slide; if (h < c.top) v += c.e*(0.3 + 0.75*Math.pow(0.5 + 0.5*Math.cos(h*c.comb*6.28 + c.ph), 2))*Math.min(1, (c.top - h)*7); }
      if (train > 0.01){ const h = 0.25 + 0.5*Math.sin(u*Math.PI); v += train*Math.min(1, Math.max(0, h - x)*8)*0.85; }
      if (rnd(r, bar*3 + 40) > 0.982) v += 0.6*Math.sin(Math.min(1, inBar/8)*Math.PI);                     // a held note now and then
      out[r] = v;
    }
  }
  function sound(){
    const data = new Uint8Array(ROWS*COLS);
    const tex = new THREE.DataTexture(data, COLS, ROWS, THREE.LuminanceFormat, THREE.UnsignedByteType);
    tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.ClampToEdgeWrapping; tex.unpackAlignment = 1;
    tex.generateMipmaps = false;
    let done = null, song = null, name = null, ready = Promise.resolve();
    return {
      tex, RATE,
      /* another file in the Sound tab? then open it */
      look(snd){
        const n = snd && snd.buffer && snd.name || ''; if (n === name) return ready;
        name = n; song = null; let tries = 0;
        const read = ()=> Promise.resolve(snd.buffer()).then(b => { if (n !== name) return; if (b) song = open(b); else if (tries++ < 8) setTimeout(()=>{ if (n === name) read(); }, 400); })
          .catch(e => console.error('The sound could not be read:', e));
        if (n) ready = read();
        return ready;
      },
      /* draws the columns up to time t. o: {pos: seconds into the file | null, live: fn(share of the range 0..1) -> 0..1 | null, beat, bps} */
      step(t, o){
        const now = Math.floor(t*RATE); if (done === null || now < done) done = now - COLS;
        const head = ((t*RATE) % COLS + COLS) % COLS;                              // with its fraction, so the picture slides evenly
        if (now === done) return head;
        done = Math.max(done, now - COLS);
        while (done < now){
          done++;
          const ago = t - done/RATE;
          if (o.live) for (let r=0;r<ROWS;r++) cur[r] = o.live(LO*Math.pow(HI/LO, r/(ROWS-1)));
          else if (song && o.pos != null){ const p = o.pos - ago; if (p < 0 || p > song.dur) cur.fill(0); else { hear(song, p, cur); for (let r=0;r<ROWS;r++) cur[r] = (cur[r] - song.hi[r] + 32)/32; } }
          else madeUp(o.beat - ago*o.bps + 4096, cur);
          const c = ((done % COLS) + COLS) % COLS;
          for (let r=0;r<ROWS;r++){ const v = cur[r]; data[r*COLS + c] = v <= 0 ? 0 : v >= 1 ? 255 : v*255; }
        }
        tex.needsUpdate = true;
        return head;
      }
    };
  }

  /* ---- the small print on the end wall: two lines of text, drawn only when they change ---- */
  function captions(){
    const cv = document.createElement('canvas'); cv.width = 512; cv.height = 96;
    const g = cv.getContext('2d'), tex = new THREE.CanvasTexture(cv); tex.anisotropy = 4;
    let was = null;
    return {tex, set(a, b){
      if (was === a + '\n' + b) return; was = a + '\n' + b;
      g.fillStyle = '#000'; g.fillRect(0, 0, 512, 96);
      g.fillStyle = '#fff'; g.font = '600 34px ui-monospace, Menlo, Consolas, monospace'; g.textBaseline = 'top';
      g.fillText(a.slice(0, 24), 2, 6); g.fillText(b, 2, 50);
      tex.needsUpdate = true;
    }};
  }
  return {GLSL, COLS, sound, captions};
})();
