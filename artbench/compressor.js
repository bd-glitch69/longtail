// Open compressor inlets. Only pixels tagged ROTOR are live. Paint, pipework
// and fasteners drawn in front of the wheel stay in front of it.
import { finish } from './kit.js';
const TAU=2*Math.PI, ROTOR=10;
const sat=x=>Math.min(1,Math.max(0,x));
const smooth=x=>sat(x)**2*(3-2*sat(x));
const mix=(a,b,f)=>a.map((v,i)=>v+(b[i]-v)*f);
const dark=[9,12,22];

// Collect fixed lighting and blade geometry once at assembly time.
export function installWheel(sheet,piece,x,y,dress){
  const geo=piece.wheel;
  if(!geo) return;
  const {cx,cy,r,blades}=geo;
  const wheel={x:x+cx,y:y+cy,r,blades,pixels:[]};
  (sheet.wheels??=[]).push(wheel);
  const alloy=finish(dress.turboWheel || dress.fit || 'steel');
  const lip=finish(dress.intake || 'steel');
  const nut=finish(dress.trim || 'brass');
  for(let v=-r-3;v<=r+3;v++)for(let u=-r-3;u<=r+3;u++){
    const d=Math.hypot(u,v), a=Math.atan2(v,u), f=d/r;
    if(d>r+3)continue;
    const X=wheel.x+u,Y=wheel.y+v;
    const light=-Math.cos(a-0.98);
    if(d>r){
      const band=d-r;
      const step=band>2.64?0:band>1.16?4.5+2.5*light:2.7-2.6*light;
      sheet.put(X,Y,step===0?dark:lip(step,(v+r+3)/(2*r+6),X,Y),9);
    }else if(d<=r*.265){
      sheet.put(X,Y,d>r*.21?dark:d<.9?[35,29,34]:nut(4+light*2.8,.4,X,Y),9);
    }else{
      // A swept leading edge, a shorter splitter and a deep channel.
      const phase=(a+0.92*f*f-.16*f)*blades/TAU;
      const intensity=.7+.24*light+.06*Math.cos(2*a);
      const base=alloy(5, f,X,Y);
      const glint=mix(alloy(7,f,X,Y),[242,249,255],.58);
      const face=mix(base,glint,.15);
      const edge=glint.map(c=>c*intensity);
      const mid=face.map(c=>c*intensity*.75);
      const shade=mix(dark,mid,.13);
      // At speed the blades smear into one disc, which keeps the colour of the finish.
      const metal=alloy(4,f,X,Y).map(c=>c*intensity*1.25);
      const blur=mix(shade,mix(metal,edge,.25),.2+.24+.16*f+.095*Math.sin(f*19)+.13*Math.cos(a*2-.8));
      wheel.pixels.push({u,v,phase,f,edge,mid,shade,blur});
      sheet.put(X,Y,dark,ROTOR);
    }
  }
  paint(sheet,wheel,0,0);
}
/** A radial's nosecone, seen from the side, with a stripe wound round it. x: where it starts, R: its radius at every pixel from there. It goes round with the crank, not with the boost. */
export function installNose(sheet,x,cy,R,main,stripe){
  const len=R.length, r=Math.ceil(Math.max(R[0],len/2)), w={x:x+Math.floor(len/2),y:cy,r,nose:true,pixels:[]}, a=finish(main), b=finish(stripe);
  (sheet.wheels??=[]).push(w);
  for(let i=0;i<len;i++){ const h=Math.round(R[i]);
    for(let v=-h;v<=h;v++){ const q=Math.max(-1,Math.min(1,v/Math.max(1,R[i]))), X=x+i, Y=cy+v;
      if(Math.abs(v)===h||i===0||i===len-1){sheet.put(X,Y,[18,16,24],9);continue}
      const s=1+(-.76*q-.30*i/len+.5*Math.sqrt(1-q*q)+.45)*3.8;
      w.pixels.push({u:X-w.x,v,phase:Math.asin(q)/TAU+1.15*i/len,a:a(s,.5,X,Y),b:b(s,.5,X,Y)}); sheet.put(X,Y,a(s,.5,X,Y),ROTOR); } }
  paintNose(sheet,w,.1,0);
}
const WOUND=.27; // how much of the way round the stripe takes up
function paintNose(sh,w,turns,speed){
  const smear=.85*smooth((speed-.35)/.5);
  for(const p of w.pixels){ const j=(w.y+p.v)*sh.w+w.x+p.u; if(sh.tag[j]!==ROTOR)continue;
    const raw=p.phase-turns, on=raw-Math.floor(raw)<WOUND?1:0, k=on+(WOUND-on)*smear;
    for(let c=0;c<3;c++)sh.d[4*j+c]=p.a[c]+(p.b[c]-p.a[c])*k; }
}
function paint(sh,w,turns,speed){
  const smear=smooth((speed-.12)/.46);
  const angle=turns*TAU;
  const offset=turns*w.blades;
  for(const p of w.pixels){
    const j=(w.y+p.v)*sh.w+w.x+p.u;
    if(sh.tag[j]!==ROTOR) continue;
    const raw=p.phase-offset;
    const t=raw-Math.floor(raw);
    const split=t>.49&&p.f>.59&&w.r>=10;
    const q=split?(t-.49)*1.43:t;
    const hi=1-smooth((q-.065)/.16), lo=1-smooth((q-.20)/.26);
    const shine=1+.13*Math.sin(angle+(p.u+p.v)*.22);
    for(let c=0;c<3;c++){
      const valley=p.shade[c], face=valley+(p.mid[c]-valley)*lo;
      const blade=face+(p.edge[c]-face)*hi;
      sh.d[4*j+c]=blade+(p.blur[c]*shine-blade)*smear;
    }
  }
}
export function newRotor(){return {speed:0,turns:0}}
// A visual time scale, not a turbine-RPM estimate. Feed this live boat
// telemetry directly in a race. It never writes back to the boat or spec.
export function stepRotor(sh,state,boat,spec,dt){
  if(!sh.wheels?.length)return;
  const spinning=boat.rpm>0&&!boat.stalled&&!boat.blown;
  const throttle=sat(boat.throttle||0);
  const pressure=sat(boat.boost/Math.max(.01,spec.boostBar));
  const flow=sat(boat.rpm/Math.max(1,spec.redline));
  const target=spinning?sat(.014+flow*(.065+.22*throttle)+pressure*.78):0;
  const tau=target>state.speed ? .09:.19+.22*spec.turboLag;
  const old=state.speed, elapsed=Math.max(0,dt);
  state.speed=target+(old-target)*Math.exp(-elapsed/tau);
  state.turns=(state.turns+5.8*(elapsed*target+(old-state.speed)*tau))%1;
  if(sh.wheels.some(w=>w.nose)){ const to=spinning?.12+.88*flow:0, was=state.nose||0, now=state.nose=to+(was-to)*Math.exp(-elapsed/(to>was?.12:.5)); state.wound=((state.wound||.1)+elapsed*7*(was+now)/2)%1; }
  sh.wheels.forEach((w,i)=>w.nose?paintNose(sh,w,state.wound,state.nose):paint(sh,w,state.turns+i*.071,state.speed));
}
