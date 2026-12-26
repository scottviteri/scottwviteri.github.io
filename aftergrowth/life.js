/* One frontier of a six-neighbour lattice. q + r/2, √3 r/2 are display coordinates. */
((root) => {
  'use strict';
  const size = 421, start=(size*size-1)/2, height=Math.sqrt(3)/2;
  const neighbours=[1,size,size-1,-1,-size,-size+1];
  const index = (q,r) => start+q+r*size;
  const coords = i => {
    const r=Math.floor(i/size)-210;
    return [i%size-210+r/2,r*height];
  };
  const get=(x,y)=>{
    const rr=y/height, qq=x-rr/2;
    let r=Math.round(rr), q=Math.round(qq), s=Math.round(-qq-rr);
    const qr=Math.abs(q-qq), rrerr=Math.abs(r-rr);
    if(qr>rrerr && qr>Math.abs(s+qq+rr)) q=-s-r;
    else if(rrerr>Math.abs(s+qq+rr)) r=-s-q;
    return index(q,r);
  };
  const popcount = a=>a?a%2+popcount(a>>1):0;
  const classes = new Uint8Array(64);
  for(let b=0;b<64;b++) {
    const count=popcount(b);
    let code=count;
    if(count===2)code=b&((b<<1)|(b>>5))?1:b&((b<<2)|(b>>4))?2:3;
    else if(count===3)code=(b&((b<<1)|(b>>5)))?4:5;
    else if(count>3)code=6;
    else code=0;
    classes[b]=code;
  }
  const hex = s=>s.toString(16).padStart(2,'0');
  const geneString = rule=>rule.map(hex).join('');
  const read = text=>text.match(/.{2}/g).map(s=>parseInt(s,16));
  const valid = s=>/^(?:[a-f0-9]{2}){12}$/.test(s);
  function random(seed) {
    let z=seed|0;
    return () => {
      z=Math.imul(z^z>>>15,1|z);z^=z+Math.imul(z^z>>>7,61|z);
      return ((z^z>>>14)>>>0)/4294967296;
    };
  }
  function derive(seed) {
    const f=random(seed);
    const odds=f()*.22+.08,film=f()*.2;
    return Array.from({length:12},()=>1+
      (f()<odds?2:0)+(f()<odds?4:0)+(f()<film?8:0)+(f()<film?16:0)+
      (f()<.37?32:0)+(f()<film?64:0)+(f()<.13?128:0));
  }
  class Crystal {
    constructor() {
      this.when = new Int16Array(size*size);
      this.energy = new Uint16Array(size*size);
      this.mode = new Uint8Array(size*size);
      this.queue = new Int32Array(size*size);
      this.mark = new Uint16Array(size*size);
      this.order = new Int32Array(size*size);
    }
    grow(rule,limit=169,seeds=[start]) {
      const {when,mode,mark,order,queue,energy}=this;
      when.fill(-1);mark.fill(0);
      let count=0, first=0;
      for(const i of seeds) {
        if (when[i]!==-1) continue;
        when[i]=0;mode[i]=0;energy[i]=limit;order[count++]=i;
      }
      const steps=[count];
      for(let t=1;t<=limit;t++) {
        const end=count;
        if(end===first) break;
        let length=0;
        for(let j=first;j<end;j++){
          const cell=order[j];
          for(let d=0;d<6;d++){
            const p=cell+neighbours[d];
            if(when[p]!==-1 || mark[p]===t) continue;
            mark[p]=t;
            queue[length++]=p;
          }
        }
        const instruction=rule[(t-1)%rule.length];
        first=end;
        for(let j=0;j<length;j++) {
          const p=queue[j];
          const r=Math.floor(p/size)-210,q=p%size-210;
          if(q*q+q*r+r*r>limit*limit) continue;
          let pattern=0, youngest=0,dir=0, fuel=0, straight=0;
          for(let d=0;d<6;d++){
            const born=when[p+neighbours[d]];
            if(born>=0 && born<t) {
              pattern|=1<<d;
              if(born===t-1){
                const e=energy[p+neighbours[d]];
                youngest++;dir=d;fuel=Math.max(e,fuel);
                if(t===1||when[p+2*neighbours[d]]===t-2) straight=Math.max(straight,e);
              }
            }
          }
          const code=classes[pattern];
          let kind;
          if(code===0) {
            // A single transmitting neighbour with a straight stem or a seed.
            const stem=p+neighbours[dir];
            if(t===1||when[stem+neighbours[dir]]===t-2) kind=0;
            else if(when[stem+neighbours[(dir+1)%6]]===t-2) kind=1;
            else if(when[stem+neighbours[(dir+5)%6]]===t-2) kind=2;
            else kind=6;
          } else if(code===1) kind=youngest===2?7:3;
          else if(code<=3) kind=4;
          else if(code===4)kind=5;
          else kind=6;
          if((instruction>>kind&1) && fuel>0) {
            const split= .42+.58*((rule[(t+3)%12]>>1)%16)/15;
            energy[p]=Math.max(0,Math.floor((straight||fuel*split)-1));
            order[count++]=p;when[p]=t;mode[p]=kind;
          }
        }
        steps.push(count);
      }
      this.total=count;this.steps=steps;this.max=steps.length-1;
      return this;
    }
  }
  const methods={Crystal,size,start,coords,get,neighbours,index,derive,valid,geneString,read,random};
  if(typeof module!=='undefined'&&module.exports) module.exports=methods;else root.Garden=methods;
})(globalThis);
