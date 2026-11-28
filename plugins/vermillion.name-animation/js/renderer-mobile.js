// Pure JS, bounded offline renderer. No DOM, native modules or network access.
// Arabic joining is approximate: no bidi algorithm, ligatures, or mark placement.
import { glyphs, arabicForms } from './renderer-mobile-font.js';
import { GIFEncoder } from './renderer-mobile-gifenc.js';

const THEMES = {
  gold: { dark:[5,6,12], glow:[38,29,42], ink:[150,88,37], light:[255,213,141] },
  chrome: { dark:[5,5,19], glow:[31,24,89], ink:[92,112,177], light:[222,236,255] },
  ember: { dark:[10,4,8], glow:[80,14,18], ink:[181,28,27], light:[255,110,67] },
  terminal: { dark:[2,10,7], glow:[12,84,45], ink:[35,159,82], light:[166,255,188], accent:[62,255,121] },
  synthwave: { dark:[12,5,32], glow:[106,23,119], ink:[236,95,145], light:[255,222,177], accent:[255,133,69] },
  glitch: { dark:[6,7,22], glow:[30,55,78], ink:[48,183,211], light:[213,252,255], accent:[245,45,131] },
};
const WIDTH=320, HEIGHT=106, FRAMES=24, DELAY=80;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const mix = (a,b,t) => a.map((v,i)=>Math.round(v+(b[i]-v)*t));

function shape(text) {
  return text.replace(/[\u0621-\u064a\u066e-\u06d3]+/g, word => {
    const chars=Array.from(word, c=>c.codePointAt(0));
    return chars.map((cp,i)=>{
      const f=arabicForms[cp], p=arabicForms[chars[i-1]], n=arabicForms[chars[i+1]];
      if (!f) throw new Error('Unsupported Arabic character');
      const before=!!(p && (p.initial || p.medial) && (f.final || f.medial));
      const after=!!(n && (f.initial || f.medial) && (n.final || n.medial));
      return String.fromCodePoint(f[before && after ? 'medial' : before ? 'final' : after ? 'initial' : 'isolated'] || f.isolated);
    }).reverse().join('');
  });
}

// 64px antialiased glyphs are sampled directly: no text-width-sized bitmap.
// The 48-codepoint input limit bounds layout and CPU even for tiny output text.
function textMask(text) {
  const entries=Array.from(shape(text), c=>{
    const g=glyphs[c.codePointAt(0)];
    if (!g) throw new Error('Unsupported character: '+c);
    return g;
  });
  const width=entries.reduce((sum,g)=>sum+g[0],0);
  if (!width) throw new Error('Text has no width');
  const scale=Math.min(1.075,296/width), w=Math.max(1,Math.floor(width*scale)), h=Math.max(1,Math.floor(64*scale));
  const mask=new Uint8Array(w*h);
  let offset=0;
  for(const [gw,hex] of entries) {
    // Decode just one glyph at a time, with no Buffer or platform APIs.
    const data=new Uint8Array(hex.length);
    for(let i=0;i<hex.length;i++) data[i]=parseInt(hex[i],16);
    const left=Math.max(0,Math.floor(offset*scale)), right=Math.min(w,Math.ceil((offset+gw)*scale));
    for(let y=0;y<h;y++) for(let x=left;x<right;x++) {
      // Four subpixel samples preserve coverage when fitting long strings.
      let sum=0;
      for(let sy=0;sy<2;sy++) for(let sx=0;sx<2;sx++) {
        const xx=Math.floor((x+(sx+.5)/2)/scale-offset), yy=Math.min(63,Math.floor((y+(sy+.5)/2)/scale));
        if(xx>=0 && xx<gw) sum+=data[yy*gw+xx];
      }
      mask[y*w+x]=Math.min(255,mask[y*w+x]+Math.round(sum*255/60));
    }
    offset+=gw;
  }
  return {mask,w,h};
}

function base64(bytes) {
  const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const chunks=[]; let s='';
  for(let i=0;i<bytes.length;i+=3) {
    const n=(bytes[i]<<16)|((bytes[i+1]||0)<<8)|(bytes[i+2]||0);
    s+=alphabet[n>>>18]+alphabet[(n>>>12)&63]+(i+1<bytes.length?alphabet[(n>>>6)&63]:'=')+(i+2<bytes.length?alphabet[n&63]:'=');
    if(s.length>=8192){chunks.push(s);s='';}
  }
  chunks.push(s); return chunks.join('');
}

/** renderMobileGif({text, style:'gold'|'chrome'|'ember', speed:'slow'|'normal'|'fast', includeBase64?:boolean})
 * Returns {bytes:Uint8Array,width,height,frames,durationMs[,base64]}; synchronous and offline.
 * Fixed 320x106, 24 frames; reject unsupported codepoints instead of silently dropping them.
 */
export function renderMobileGif(options={}) {
  let {text,style='gold',speed='normal',includeBase64=false}=options;
  if(typeof text!=='string') throw new Error('Text is required');
  text=text.trim().replace(/\s+/g,' ');
  if(!text || Array.from(text).length>48) throw new Error('Use 1 to 48 characters');
  if(!Object.prototype.hasOwnProperty.call(THEMES,style)) throw new Error('Unsupported style');
  const delays={fast:50,normal:DELAY,slow:120};
  if(!Object.prototype.hasOwnProperty.call(delays,speed)) throw new Error('Unsupported speed');
  const theme=THEMES[style], t=textMask(text), x0=Math.floor((WIDTH-t.w)/2), y0=Math.floor((HEIGHT-t.h)/2)-4;
  const palette=[];
  // 64 background colors and eight antialiased coverage ramps.
  for(let i=0;i<64;i++) palette.push(theme.accent && i>=48 ? mix(theme.dark,theme.accent,(i-47)/16) : mix(theme.dark,theme.glow,i/(theme.accent?47:63)));
  for(let coverage=1;coverage<=8;coverage++) for(let i=0;i<24;i++) {
    const color=mix(theme.ink,theme.light,i/23);
    palette.push(mix(theme.dark,color,coverage/8));
  }
  const gif=GIFEncoder();
  const pixels=new Uint8Array(WIDTH*HEIGHT);
  for(let frame=0;frame<FRAMES;frame++) {
    const phase=frame*Math.PI*2/FRAMES;
    for(let y=0;y<HEIGHT;y++) for(let x=0;x<WIDTH;x++) {
      const nx=(x-WIDTH/2)/(WIDTH/2), ny=(y-HEIGHT/2)/(HEIGHT/2);
      if(style==='terminal') {
        // CRT scan lines, a moving scan beam, and a framed command window.
        let level=2+(y%3===0?3:0)+((y-frame*4+HEIGHT)%HEIGHT<3?9:0);
        if((x===9||x===310)&&y>9&&y<96 || (y===9||y===96)&&x>=9&&x<=310) level=19;
        if(y===17&&x>18&&x<94) level=15;
        pixels[y*WIDTH+x]=level; continue;
      }
      if(style==='synthwave') {
        // A striped sunset and animated perspective grid, not a palette swap.
        const dx=x-160,dy=y-42, disk=dx*dx+dy*dy<32*32 && y<73;
        let level=3+Math.round(8*(1-y/HEIGHT));
        if(disk && (y<42 || (y+frame/3)%8<5)) level=48+clamp(Math.floor((72-y)/4),0,15);
        if(y>=73) {
          const depth=y-72, offset=(frame*1.6)%12;
          const horizontal=(depth*depth/55+offset)%13<1.6;
          const vertical=Math.abs(((x-160)*38/(depth+25)+2000)%32-16)<1.2;
          level=horizontal||vertical ? 32 : 5;
        }
        pixels[y*WIDTH+x]=level; continue;
      }
      if(style==='glitch') {
        // Offset scan bands and drifting blocks create a digital breakup.
        let level=2+(y%4===0?3:0);
        if((y+frame*7)%HEIGHT<3) level=14;
        if(((x+frame*17)%137)<22 && ((y+frame*11)%71)<2) level=60;
        if((x===13||x===306)&&y>15&&y<91) level=13;
        pixels[y*WIDTH+x]=level; continue;
      }
      const radial=Math.max(0,1-Math.sqrt(nx*nx+ny*ny*2));
      const ribbon=Math.exp(-Math.pow((ny-.10*Math.sin(nx*3+phase))/.40,2));
      const wave=Math.exp(-Math.pow((ny-.20*Math.sin(nx*4+phase))/.10,2));
      let glow=radial*.12+ribbon*.19+wave*.12;
      if(style==='chrome') {
        const ring=Math.abs(Math.sqrt((nx*.94)*(nx*.94)+(ny*1.65)*(ny*1.65))-.84);
        glow+=Math.exp(-ring*55)*(.65+.1*Math.cos(phase));
      }
      if(style==='ember') glow=glow*1.65+Math.exp(-Math.pow((ny+.08*Math.sin(nx*5-phase))/.26,2))*.1;
      // Fine horizon accents echo the reference's framed title.
      if(style!=='chrome' && Math.abs(y-75)<1 && Math.abs(nx)<.78) glow+=.18*(1-Math.abs(nx));
      // Deterministic small stars; no random or persistent frame buffers.
      const star=((x*37+y*73)%4093===0) ? .38*(.65+.35*Math.cos(phase+x)) : 0;
      pixels[y*WIDTH+x]=clamp(Math.round((glow+star)*63),0,63);
    }
    for(let y=0;y<t.h;y++) for(let x=0;x<t.w;x++) {
      const cov=t.mask[y*t.w+x]; if(!cov) continue;
      if(style==='terminal' && frame<16 && x>=t.w*(frame+1)/16) continue;
      const shift=style==='glitch' && ((y+frame*5)%29<5) ? (frame%2?5:-5) : 0;
      const xx=x+x0+shift, yy=y+y0;
      if(xx<0||xx>=WIDTH||yy<0||yy>=HEIGHT) continue;
      if(style==='glitch' && shift && xx+3<WIDTH && cov>100) pixels[yy*WIDTH+xx+3]=61;
      const band=.5+.5*Math.cos((x/t.w*1.5-y/t.h*.25)*Math.PI*2-phase);
      const grad=clamp(Math.round(3+10*(1-y/t.h)+10*band),0,23);
      pixels[yy*WIDTH+xx]=64+(Math.min(8,Math.max(1,Math.round(cov*8/255)))-1)*24+grad;
    }
    if(style==='terminal' && frame<22 && frame%6<3) {
      const cursor=Math.min(WIDTH-12,x0+Math.floor(t.w*Math.min(1,(frame+1)/16))+2);
      for(let y=Math.max(11,y0+Math.floor(t.h*.20));y<Math.min(95,y0+Math.floor(t.h*.85));y++) for(let x=cursor;x<Math.min(WIDTH-10,cursor+3);x++) pixels[y*WIDTH+x]=63;
    }
    gif.writeFrame(pixels,WIDTH,HEIGHT,{palette,delay:delays[speed],repeat:0});
  }
  gif.finish();
  const bytes=gif.bytes();
  const result={bytes,width:WIDTH,height:HEIGHT,frames:FRAMES,durationMs:FRAMES*delays[speed]};
  if(includeBase64) result.base64=base64(bytes);
  return result;
}
