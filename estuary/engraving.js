/* The living plate. The cap is a ribbed surface of revolution with a
   scalloped lip. The arms are ribbons swept down cubic paths. Each vane,
   fleck of ink and ocellus is drawn once into the plate's own canvas. */
(() => {
  'use strict';
  const { sin, cos, PI, abs, sqrt, hypot, min, max } = Math;
  const tau = 2 * PI;
  const dark = '#102f36', blue = '#124e54', mint = '#a8ceaf', cream = '#fff2ce',
        rust = '#a13c24', coral = '#df713c';

  function random(seed) {
    let s = seed >>> 0;
    return () => {
      s = (Math.imul(1664525, s) + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  function paper() {
    const tile = document.createElement('canvas');
    tile.width = tile.height = 360;
    const c = tile.getContext('2d'), r = random(917);
    const img = c.createImageData(360,360);
    for (let i=0; i<img.data.length; i+=4) {
      const v = (r()+r()+r()-1.5);
      img.data[i] = v>0 ? 44 : 255;
      img.data[i+1] = v>0 ? 23 : 255;
      img.data[i+2] = v>0 ? 5 : 249;
      img.data[i+3] = abs(v)*(v>0 ? 17 : 32);
    }
    c.putImageData(img,0,0);
    for(let i=0;i<980;i++) {
      c.globalAlpha=.018+r()*.055;
      c.fillStyle = i%7 ? '#553815' : '#fff';
      c.beginPath();
      c.ellipse(360*r(),360*r(),r()*2+.2,r()*.48+.17,r()*tau,0,tau);
      c.fill();
    }
    return tile;
  }

  // The same specimen under ice and on paper. Cool fluorophores replace
  // the ink washes under water, while the orange organs stay warm.
  const glow={
    '#102f36':'#032433','#124e54':'#067788','#a8ceaf':'#6bffe4','#fff2ce':'#dafff9',
    '#a13c24':'#bd4128','#df713c':'#ff8e43','#0b343c':'#031c37','#0b4850':'#023853',
    '#0d4646':'#03496a','#163e44':'#042936','#193d41':'#052134','#1e5c59':'#037183',
    '#276864':'#08888d','#2c625f':'#037b87','#2c7977':'#158aa0','#30807b':'#25a8ad',
    '#32736f':'#0d91a6','#38837b':'#169fa6','#3c847f':'#1799a5','#408d82':'#24a99b',
    '#508a82':'#35b0b3','#68a18e':'#3ccabb','#70b5a0':'#31dabb','#7aaf9f':'#30c4bb',
    '#88baa4':'#3dd6c7','#8b3426':'#b53d23','#8dbba4':'#44f1db','#993e2c':'#d0441e',
    '#b4502b':'#f36534','#b64b25':'#ff6f39','#c86137':'#fa7736','#cad6ac':'#78ffe8',
    '#cae1b7':'#83f9d5','#d8dfae':'#a4fbdf','#dce0ac':'#bcffe5','#e58842':'#ffad52',
    '#f3c271':'#ffcb78','#f6be7b':'#ffcb79','#f8d696':'#ffda97','#fec980':'#ffb974'
  };
  function plate(size=1480,seed=273,deep=false) {
    const tone=x=>deep?(typeof x==='string'&&glow[x]||x):x;
    const tile=document.createElement('canvas');
    tile.width=tile.height=size;tile.arms=[];
    const c=tile.getContext('2d'), rand=random(seed);
    c.scale(size/1000,size/1000);
    c.lineJoin='round'; c.lineCap='round';

    function line(pts, ink, width=1, alpha=1, fill=null) {
      c.beginPath();
      c.moveTo(pts[0][0],pts[0][1]);
      for (let i=1; i<pts.length; i++) c.lineTo(pts[i][0],pts[i][1]);
      c.globalAlpha=alpha;
      if (fill) { c.closePath(); c.fillStyle=tone(fill); c.fill(); }
      if (ink) { c.lineWidth=width; c.strokeStyle=tone(ink); c.stroke(); }
    }
    function oval(x,y,rx,ry,rot,fill,stroke,width=1,a=1) {
      c.globalAlpha=a;
      c.beginPath();
      c.ellipse(x,y,rx,ry,rot,0,tau);
      if(fill){c.fillStyle=tone(fill); c.fill()}
      if(stroke){c.strokeStyle=tone(stroke);c.lineWidth=width;c.stroke()}
    }
    function dot(x,y,r,color,a=1) {
      c.globalAlpha=a;c.beginPath();c.arc(x,y,r,0,tau);
      c.fillStyle=tone(color);c.fill();
    }
    function ramp(x,y,xx,yy,colors) {
      const g=c.createLinearGradient(x,y,xx,yy);
      colors.forEach((color,i)=>g.addColorStop(i/(colors.length-1),tone(color)));
      return g;
    }
    function curve(n,fn) {
      const p=[];
      for(let i=0;i<=n;i++)p.push(fn(i/n,i));
      return p;
    }
    function cubic(path,t) {
      const n=(path.length-2)/6, k=min(n-1,Math.floor(t*n)), i=k*6;
      t=t*n-k;
      const r=1-t, a=r*r*r,b=3*t*r*r,d=3*t*t*r,e=t*t*t;
      return [a*path[i]+b*path[i+2]+d*path[i+4]+e*path[i+6],
              a*path[i+1]+b*path[i+3]+d*path[i+5]+e*path[i+7]];
    }
    function bulb(x,y,w,h,angle,hot=true) {
      c.save(); c.translate(x,y); c.rotate(angle);
      const ic=hot?rust:blue;
      oval(0,0,w,h,0,ramp(-w,0,w,0,hot?[rust,coral,'#f3c271',coral,rust]:
        [dark,blue,mint,'#508a82',blue]),dark,1.2);
      for (let k=-3;k<=3;k++) line(curve(14,t=>[.256*k*w*sin(t*PI),-h*cos(PI*t)]),ic,.7,.77);
      oval(-.25*w,-.3*h,.17*w,.41*h,.08,cream,null,0,.85);
      oval(0,-.62*h,w*.81,w*.23,0,null,dark,1.15);
      c.restore();
    }

    // Silken cirri behind the central crown.
    function filament(path, ink, width, mode) {
      const filamentInk=deep?(ink===rust?'#ffb376':ink===blue?'#70fff1':'#51d2d6'):ink;
      line(curve(130,t=>cubic(path,t)),filamentInk,width,deep&&width<1?.68:.93);
      if(!mode)return;
      let prev=cubic(path,0),gap=0;
      for(let i=1; i<240; i++) {
        const t=i/239,p=cubic(path,t),dx=p[0]-prev[0],dy=p[1]-prev[1];
        gap+=hypot(dx,dy);
        prev=p;
        if(gap<9+rand()*5)continue;
        gap=0;
        const f=sin(t*PI)*1.4+1.4;
        if (mode===1) {
          oval(...p,f,f*1.2,0,mint,dark,.75,.87);
          dot(p[0]+.4,p[1]-.5,f*.46,cream,.89);
        } else if(mode===2) {
          const a=Math.atan2(dy,dx);
          for(let j=-1;j<=1;j+=2) {
            const l=(rand()*.6+.5)*f;
            oval(p[0]+j*sin(a)*l,p[1]-j*cos(a)*l,l*.6,l*2.4,a+j*1.05,coral,rust,.7,.9);
          }
        }
      }
      if(mode!==3)bulb(...prev,4.2,6,0,mode===1);
    }
    const cords=[
      [306,379, 330,590, 74,471, 104,623, 141,721, 265,646, 186,610, 121,574, 116,753, 216,787],
      [278,405, 292,555, 64,509, 112,699, 146,795, 192,777, 165,847],
      [317,429, 291,662, 36,532, 66,722],
      [325,427, 299,630, 184,599, 235,750, 271,849, 375,818, 332,770],
      [397,435, 399,530, 237,557, 299,713, 346,838, 173,794, 103,703],
      [438,430, 412,605, 456,625, 382,747, 310,876, 327,943, 427,914],
      [487,435, 396,715, 514,661, 396,880, 327,1001, 205,850, 254,830],
      [479,420, 410,683, 609,736, 470,844, 393,908, 516,986, 574,899],
      [574,451, 549,599, 504,676, 611,727, 707,773, 600,886, 533,882],
      [572,425, 577,617, 703,699, 588,817, 510,901, 715,930, 774,779],
      [625,417, 621,492, 829,602, 701,750, 652,803, 684,843, 726,861],
      [660,421, 685,635, 868,574, 799,757, 764,850, 616,777, 712,702],
      [695,435, 734,525, 943,542, 888,669, 825,783, 723,632, 850,636],
      [710,422, 824,547, 946,611, 877,740],
      [759,421, 725,523, 946,551, 927,455, 911,383, 844,484, 961,485]
    ];
    cords.forEach((p,i)=>{
      filament(p,i%4===3?rust:blue,1+rand(),i%4);
      for(let j=0; j<3; j++){
        const q=p.map((v,k)=>v+(rand()-.5)*(k>2?45:21));
        filament(q,j===1?rust:dark,.55+.48*rand());
      }
    });

    // Cascades of paired pinnae, fins and folds on the feeding arms.
    function ribbon(path,w,hot,phase,flounce=1) {
      const n=156;
      const centers=curve(n,t=>cubic(path,t));
      tile.arms.push(centers);
      const swatches=hot?[rust,'#c86137','#fec980','#f8d696',coral,'#8b3426']:
                    [dark,blue,'#3c847f','#8dbba4','#cad6ac','#38837b',blue];
      const normal=[], breadth=[];
      for(let i=0;i<=n;i++){
        const t=i/n,p=centers[min(n,i+1)],q=centers[max(i-1,0)];
        const a=Math.atan2(p[1]-q[1],p[0]-q[0]);
        normal.push([-sin(a),cos(a)]);
        breadth.push(w*(1-.85*t)*(.26+.74*abs(sin(phase+t*8.5))));
      }
      function pt(i,v) {
        const d=breadth[i]*v*(1+.19*sin(v*5+i*.7)+.09*cos(1.4*i));
        return [centers[i][0]+d*normal[i][0],centers[i][1]+d*normal[i][1]];
      }
      function flow(f) {return centers.map((_,i)=>pt(i,f))}
      for(let j=0;j<swatches.length;j++) {
        const u=j/swatches.length*2-1;
        line([...flow(u),...flow(u+2/swatches.length+.04).reverse()],null,0,.97,swatches[j]);
      }
      for(let j=0;j<=24;j++){
        line(flow(-1+j/12),j%5===2?cream:dark,j%12===0?1.7:.74,j%12===0?.98:.49);
      }
      for(let i=0;i<n;i++) {
        if(i%2===0)line([pt(i,-1),pt(min(i+2,n),.11),pt(i,1)],dark,.68,.65);
        if(i%3===0) {
          dot(...pt(i,-.68),1.8,cream,.88);
          dot(...pt(i,.8),1.4,cream,.87);
        }
        if(!flounce||i%2)continue;
        const a=Math.atan2(normal[i][1],normal[i][0]);
        for(let j=-1;j<=1;j+=2){
          const p=pt(i,j*.9),len=(.7+rand()*.6)*breadth[i]*flounce*.74+2;
          const dir=a+(j<0?PI:0)+j*.62;
          c.save();c.translate(...p);c.rotate(dir);
          const x=-len*.23;
          const k=i%6===0;
          const leaf=k?(hot?'#f6be7b':'#68a18e'):(hot?'#b4502b':'#276864');
          line([[0,0],[len*.63,x*.98],[len,x*.2],[len*1.18,-x*.38],[len*.84,-x],[len*.52,-x],[0,0]],dark,.97,.96,leaf);
          line([[0,0],[len*.73,0],[len, -x*.34]],cream,.94,.77);
          dot(len*.87,-x*.46,1.4,k?cream:coral,.83);
          c.restore();
        }
      }
      bulb(...centers[n],3.8,5.7,.2,!hot);
    }
    ribbon([357,403,392,633,139,515,202,692,237,780,336,665,248,671],19,false,1);
    ribbon([650,388,660,569,884,535,785,660,708,754,703,798,789,793],18,true,3);
    ribbon([466,434,375,609,254,498,276,639,296,770,451,735,325,874],23,true,.4,.65);
    ribbon([602,425,501,579,769,569,655,714,593,777,522,787,570,859],25,false,1.2);
    ribbon([497,442,429,551,643,656,490,733,430,772,491,857,413,933],20,false,2.4,.85);
    ribbon([427,419,529,586,242,571,360,681,485,783,228,802,311,872],26,false,1.3,.87);
    ribbon([544,431,465,607,690,617,541,760,484,821,645,903,683,776],15,true,.8,.6);
    ribbon([514,424,554,543,313,627,442,708,607,813,336,811,409,880],29,false,.2);

    // Inner corona.
    oval(511,421,291,75,.018,'#193d41',dark,2);
    for(let i=0;i<37;i++){
      const a=PI*(i/36-.5);
      const x=512+279*sin(a), y=442+42*cos(a);
      const l=14+13*(1+cos(a*12))+18*rand(),xx=sin(-a)*-l*.71;
      line([[x,y-32],[x+xx*.84,y+l*.59],[x+xx,y+l+8]],dark,4);
      line([[x,y-32],[x+xx*.84,y+l*.59],[x+xx,y+l+8]],mint,1.4);
      bulb(x+xx,y+l,4+4*rand(),8+11*rand(),-a*.42,i%4!==3);
    }

    // Curved, fluted shell. The optical axis is pitched forward a little
    // to show both the near surface and the scalloping of the skirt.
    const lobes=11, bottom=1.48;
    function cap(u,t) {
      const v=(u-.5)*PI,a=t*bottom,b=t**4;
      const frill=(1-cos(u*lobes*tau))*.5;
      const r=sin(a)**.86*(1+.03*t*frill);
      const x=516+307*r*sin(v)+14*(1-t)*sin(PI*t);
      const y=91+355*(1-cos(a))+r*53*cos(v)
          +b*(22*frill+3.5*cos(u*lobes*tau*3)+12*sin(v));
      return [x,y];
    }
    const cross=t=>curve(280,u=>cap(u,t));
    const rib=(u,a=0,b=1)=>curve(64,t=>cap(u,t*(b-a)+a));
    const gradient=ramp(222,165,812,412,[blue,'#32736f','#88baa4','#cae1b7','#7aaf9f','#2c7977',blue,dark]);
    const body=[...rib(0).reverse(),...rib(1),...cross(1).reverse()];
    line(body,dark,3,1,gradient);
    c.save(); c.clip();
    const shade=ramp(0,90,0,501,['#0d4646','#70b5a0','#d8dfae','#30807b','#0b4850','#0b343c']);
    c.globalAlpha=.45; c.fillStyle=shade; c.fillRect(0,0,1000,1000);

    for(let k=0;k<lobes;k++){
      const band=(v,w,a,b,color,op)=>{
        line([...rib((k+v)/lobes,a,b),...rib((k+w)/lobes,a,b).reverse()],null,0,op,color);
      };
      band(.005,.22,.02,1,dark,.27);
      band(.29,.55,.02,1,cream,.22);
      band(.68,.91,.04,1,dark,.23);
      for(let i=0;i<44;i++){
        const f=i/44;
        const u=(k+f)/lobes;
        const frequency=18+rand()*12;
        const a=.01+.08*rand(),b=1-.035*rand();
        const pts=curve(56,t=>cap(u+sin(t*frequency+k)*.00053,t*(b-a)+a));
        line(pts,f<.25||f>.66?dark:(i%3?blue:cream),.54+rand()*.61,.17+.51*abs(cos(tau*f)));
      }
    }
    for(let i=0;i<95;i++)line(cross(.11+i*.00926),i%6===1?cream:dark,.64,i%6===1?.48:.25);

    // Semitransparent amber medallions with paired arterial loops.
    for(let k=0;k<lobes;k++) {
      const v=(k+.5)/lobes, w=.29/lobes, n=k%2;
      const center=.61-.058*n+.033*cos(k*6);
      function cell(t,s) {
        const r=sin(t*tau)*w*(1+.37*cos(t*tau))*s;
        return cap(v+r,center+.306*s*cos(t*tau));
      }
      line(curve(90,t=>cell(t,1.21)),cream,1.6,.57,'#dce0ac');
      line(curve(90,t=>cell(t,1.03)),blue,1.6,.7,'#1e5c59');
      line(curve(90,t=>cell(t,.92)),dark,1.1,.9,n?'#408d82':'#b64b25');
      line(curve(90,t=>cell(t,.64)),cream,1.1,.93,n?'#2c625f':'#e58842');
      for(let i=0;i<47;i++){
        const t=i/47;
        const s=.72+.23*rand();
        line([cell(t,s),cell(t+.01,.45),cell(t+.014,.24)],n?dark:rust,.94,.81);
        dot(...cell(t,1.09),.9+rand(),i%3?cream:dark,.94);
      }
      line(curve(90,t=>cell(t,.35)),dark,1.1,.93,n?'#163e44':'#993e2c');
      const [x,y]=cap(v,center+.046);
      oval(x,y,7.9*sin(v*PI)+.9,16,(v-.5)*-1.1,cream,dark,1.1);
      oval(x+1,y+2,5*sin(v*PI)+.3,12,(v-.5)*-1.1,n?coral:blue,dark,1.2);
      dot(x-1,y-3,2,cream,.9);
    }
    for(let i=0;i<10520;i++){
      const u=rand(),t=.17+rand()*.82;
      const [x,y]=cap(u,t);
      dot(x,y,.25+rand()**2*1.6,i%4===2?cream:dark,.13+rand()*.48);
    }
    for(let k=0;k<=lobes;k++){
      const u=k/lobes;
      // Nerve trunks and lateral veins branching across the lobes.
      const width=12*sin(PI*u)+5;
      for (const [ink,w] of [[dark,1],[blue,.83],[mint,.59],[cream,.29]])line(rib(u,.035,1),ink,width*w,.99);
      for(let i=2;i<=34;i++){
        const t=.048+i*.0268;
        for(let j=-1;j<=1;j+=2){
          const h=.013+.008*rand();
          const path=curve(9,f=>cap(u+j*(.003+f*h),t+.071*f*f));
          line(path,i%4===0?cream:blue,.86,.71);
        }
        const [x,y]=cap(u,t);
        dot(x,y,1.3+1.1*rand(),i%5===1?coral:blue,.89);
        dot(x-.54,y-.4,.88,cream);
      }
    }
    for(let i=0;i<33;i++){
      const t=.881+i*.0037;
      line(cross(t),i===4||i%12===0?cream:i>22?dark:blue,1+rand()*.8,.88);
    }
    for(let i=0;i<185;i++){
      const u=i/184;
      const [x,y]=cap(u,.952);
      const d=(1.4+sin(PI*u)*2.2)*(1+rand()*.28);
      dot(x,y,d+1,dark);
      dot(x,y,d,i%4?cream:coral);
      dot(x+.3,y+.2,d*.36,rust);
    }
    c.restore();
    line(cross(1),dark,2.75);

    // Crown of vesicles and upper lashes.
    for(let i=0;i<22;i++){
      const a=PI*(i/21-.5),u=i/21;
      const r=35+42*rand();
      const [x,y]=cap(u,.15), ex=x+sin(a)*r,ey=y-cos(a)*r*.77;
      line(curve(23,t=>[x+(ex-x)*t+sin(PI*t)*4,y+(ey-y)*t]),deep?mint:blue,1,.9);
      dot(ex,ey,1.3+2.2*rand(),i%3===0?(deep?coral:rust):(deep?cream:blue));
    }
    for(let i=0;i<5;i++){
      oval(516,93-i*5,65-i*9,13-i,0,i%2?blue:mint,dark,1.4);
      for(let k=0;k<18;k++){
        const a=k*PI/17;
        dot(516+(62-i*9)*cos(a),93-i*5+(10-i)*sin(a),1.7,i%2?cream:rust,.9);
      }
    }
    bulb(516,58,9,17,.08,true);
    // Marginal sockets and necklaces.
    for(let i=0;i<=lobes;i++){
      const p=cap(i/lobes,1);
      bulb(p[0],p[1]+4,7.5,12,-.42*sin((i/lobes-.5)*PI),true);
      for(let j=0;j<6;j++)dot(p[0]-4+j*1.5,p[1]+17+4*rand(),1.2,dark);
    }
    for(let i=0;i<265;i++) {
      const u=rand(),t=.24+rand()*.71;
      const p=cap(u,t),r=.7+rand()**3*2.9;
      dot(...p,r+.34,dark,.62);dot(p[0]-.36,p[1]-.52,r,cream,.88);
    }
    return tile;
  }
  window.Engraving={plate,paper,random};
})();
