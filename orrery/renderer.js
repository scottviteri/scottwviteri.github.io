/* Stereographic observatory. The GPU traces each pixel's great circle in
   S³ against a geodesic sphere and its ring plane. Canvas uses the same
   directions and disk radii, with a painted approximation for the light. */
(() => {
  'use strict';
  const M = window.Fold;
  const vertex = `#version 300 es
    void main(){
      vec2 p = vec2(gl_VertexID==1?3.0:-1.0,gl_VertexID==2?3.0:-1.0);
      gl_Position=vec4(p,0.,1.);
    }`;
  const shared = `#version 300 es
    precision highp float;
    uniform vec3 lens;
    uniform vec4 eye;
    uniform sampler2D pigment;
    out vec4 ink;
    vec3 turn(vec4 q,vec3 v){
      return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v);
    }
    vec3 sight(){
      vec2 p=(gl_FragCoord.xy-lens.xy)*lens.z;
      float m=.25*dot(p,p);
      return turn(eye,vec3(p,1.-m)/(1.+m));
    }
    vec2 uv(vec3 v){
      return vec2(.5+atan(v.x,v.z)*.159154943,.5-asin(clamp(v.y,-1.,1.))*.318309886);
    }
    float grain(){
      return fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005838))))-.5;
    }
  `;
  const sky = shared + `
    uniform vec4 north;
    uniform float light;
    void main(){
      vec3 d=turn(north,sight());
      float lod=max(0.,log2(lens.z*651.90));
      vec3 haze=textureLod(pigment,uv(d),lod).rgb;
      // Reflected light from a faint band of dust, also our compass.
      ink=vec4(haze*vec3(.91,.97,1.)*light+.012*grain(),1.);
    }`;

  const star = shared + `
    uniform vec4 c;               // q^-1 g
    uniform vec3 northPole;
    uniform vec2 spin;
    uniform vec4 radiance;        // distance tint, flash, 1/pixel radius, wave age
    const float sr=${Math.sin(M.radius).toFixed(10)};
    const vec3 red=vec3(1.,.196,.045);
    const vec3 amber=vec3(1.,.536,.158);
    const vec3 ivory=vec3(1.,.87,.589);
    const vec3 blue=vec3(.44,.84,1.);
    float textureSun(vec3 p,float level) {
      vec3 n=northPole;
      vec3 v=spin.x*p+spin.y*cross(n,p)+(1.-spin.x)*dot(n,p)*n;
      return textureLod(pigment,uv(v),level).r;
    }
    float glow(float x,float k){ return exp(-abs(x)*k); }
    float line(float x,float w){ return 1.-smoothstep(0.,w,abs(x)); }
    vec3 atSun(vec4 p){ return c.w*p.xyz-p.w*c.xyz-cross(c.xyz,p.xyz); }
    void main(){
      vec3 u=sight();
      float h=dot(c.xyz,u);
      float b=length(cross(c.xyz,u))/sr;
      if(h<=0. || b>3.4) discard;
      float dim=radiance.x, pulse=radiance.y, px=radiance.z, age=radiance.w;
      float gd=grain();
      float level=max(.0,log2(px*102.));
      // The closest point of the ray to the center is (sin(t)u,cos(t)),
      // with (sin(t),cos(t)) proportional to (h,c.w). For a surface hit
      // rotate this point backwards by the half chord's angular extent.
      float m2=h*h+c.w*c.w;
      vec2 nearest=vec2(h,c.w)*inversesqrt(m2);
      float edge=max(.0,b-1.);
      float delta=sqrt(max(.0,1.-b*b))*sr*inversesqrt(m2);
      vec2 entry=nearest*sqrt(1.-delta*delta)+vec2(-nearest.y,nearest.x)*delta;
      vec3 n=normalize(atSun(vec4(u*entry.x,entry.y)));
      float cells=textureSun(n,level);
      vec3 color=vec3(0.);
      float alpha=0.;
      float cut=max(.006,px*.96);
      float disk=1.-smoothstep(1.-cut,1.+cut,b);
      if(b<1.+cut){
        float soot=.14+cells*cells;
        float glowIn=pow(b,7.)*.82+pow(b,29.)*.88;
        vec3 body=vec3(.038,.012,.019)+vec3(.20,.047,.012)*soot;
        body+=red*glowIn*(.20+.70*cells)+amber*pow(b,18.)*(.23+.58*soot);
        body+=ivory*smoothstep(.965,1.,b)*(.47+.5*cells);
        body+=vec3(.38,.096,.015)*smoothstep(.74,.99,cells)*(.18+.82*b*b);
        body=mix(body,vec3(1.2,1.11,.94)*(.87+cells*.34),pulse);
        color+=body*disk*mix(.85*dim+.15,1.,pulse);
        alpha=disk;
      }
      if(b>1.-cut){
        float flare=textureSun(normalize(n+vec3(.11, .51, .22)*edge),level+.5);
        float rays=pow(.63*cells+.37*flare,2.);
        float prominence=.035+.24*rays;
        float streamer=glow(edge,1./prominence)*(.24+1.22*rays);
        float haze=glow(edge,2.48)*(.19+.19*cells);
        vec3 corona=red*(streamer+haze)+amber*(glow(edge,13.)*(.51+rays)+.30*streamer);
        corona+=ivory*(.38+cells)*glow(edge,42.);
        corona+=blue*pulse*glow(edge,3.8)*1.7;
        color+=corona*(1.-disk)*mix(dim,1.,pulse);
      }
      color+=ivory*glow(b-1.,38.)*(.49+.22*cells)*dim;
      // The ring plane is orthogonal to c*(northPole,0). Its exact
      // great-circle intersection has angle atan2(abs(n.w),-sign(n.w)*n·u).
      vec4 N=vec4(c.w*northPole+cross(c.xyz,northPole),-dot(c.xyz,northPole));
      float a=dot(N.xyz,u);
      vec2 t=vec2(abs(N.w),-sign(N.w)*a)*inversesqrt(max(.0000000001,N.w*N.w+a*a));
      vec4 point=vec4(t.x*u,t.y);
      float cosR=dot(c,point);
      if(cosR>.992 && (b>1. || t.y>=entry.y)){
        float rad=length(atSun(point))/sr;
        float x=(rad-1.32)/1.11;
        float tilt=abs(N.w)/max(length(c.xyz),.001);
        float f=min(.13,.52*px/max(.04,tilt));
        float shine=pow(abs(dot(normalize(atSun(point)),normalize(vec3(.92,.36,.01)))),7.);
        // Broad ice bands, thin hard rims, the dark cut between bands.
        float field=smoothstep(-f,f,x)*(1.-smoothstep(.91-f,.91+f,x));
        float gap=smoothstep(.51-f,.52+f,x)*(1.-smoothstep(.587-f,.60+f,x));
        float grooves=.48+.21*sin(x*61.)+.27*sin(x*187.+.29)+.12*sin(x*336.);
        float frost=mix(grooves,.5,smoothstep(.005,.05,f));
        float fine=line(x-.03,max(f,.014))+.71*line(x-.492,max(f,.011))
          +.79*line(x-.62,max(f,.015))+.53*line(x-.866,max(f,.014))
          +.68*line(x-1.08,max(f,.009))+.49*line(x+.096,max(f,.007));
        float limb=field*(1.-.89*gap)*(.36+.62*frost);
        float brightness=(.27+.82*shine+.19*gd)*(.68+.32*dim);
        float strength=smoothstep(.002,.065,tilt);
        float opacity=clamp(limb*.92+fine*.43,0.,.92)*strength;
        vec3 band=mix(vec3(.77,.39,.20),vec3(1.,.86,.64),clamp(.96*x+.30*shine,0.,1.));
        vec3 reflection=band*limb*brightness+ivory*fine*(.4+.46*shine);
        reflection=mix(reflection,blue*(limb+fine)*1.4,pulse*.68);
        color=color*(1.-opacity)+reflection*strength*dim;
        alpha=alpha+(1.-alpha)*opacity;
      }
      float sweep=age<0.?0.:line(b-1.-age*2.39,.021+px)*max(0.,1.-age);
      color+=blue*(.72*sweep+.37*pulse*glow(b-1.,2.3));
      color+=gd*.028*(disk+.33*glow(b-1.,2.));
      // Delay is also the pigment legend. The oldest paths are silver blue.
      float elapsed=acos(clamp(c.w,-1.,1.))*.318309886;
      float cool=smoothstep(.20,.74,elapsed)*(1.-pulse*.94);
      vec3 oldLight=vec3(.28,.61,.88)*color.r+vec3(.15,.28,.55)*color.g+vec3(.35,.21,.17)*color.b;
      color=mix(color,oldLight,cool);
      ink=vec4(color*(1.-smoothstep(3.08,3.4,b)),alpha);
    }`;

  function program(gl, source) {
    const p=gl.createProgram();
    for (const [kind,src] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,source]]) {
      const s=gl.createShader(kind);
      gl.shaderSource(s,src); gl.compileShader(s);
      if (!gl.getShaderParameter(s,gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(p,s); gl.deleteShader(s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p,gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u={};
    for (let i=0; i<gl.getProgramParameter(p,gl.ACTIVE_UNIFORMS); i++) {
      const name=gl.getActiveUniform(p,i).name;
      u[name]=gl.getUniformLocation(p,name);
    }
    return {p,u};
  }
  function loadTexture(gl, img) {
    const t=gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D,t);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB,gl.RGB,gl.UNSIGNED_BYTE,img);
    gl.generateMipmap(gl.TEXTURE_2D);
    return t;
  }
  const lightOf = (p,flash,reduced) => {
    const age = flash < 0 ? -1 : flash-p.delay;
    const pulse = age<0 ? 0 : reduced ? .31 : (1-Math.exp(-age*61))*Math.exp(-age*4.5)*1.32;
    return {age,pulse,dim:.22+.78*Math.exp(-1.11*Math.max(0,p.d-.16))};
  };
  function GPU(canvas, gl, field, plasma) {
    const plume=program(gl,star), voids=program(gl,sky);
    const paint=loadTexture(gl,plasma), dust=loadTexture(gl,field);
    function draw(frame, paths, time, flash) {
      const {w,h,cx,cy,f,look,phase}=frame;
      const dpr=canvas.width/w;
      const set = (shader, texture) => {
        gl.useProgram(shader.p);
        gl.uniform3f(shader.u.lens,cx*dpr,(h-cy)*dpr,1/(f*dpr));
        gl.uniform4fv(shader.u.eye,look);
        gl.bindTexture(gl.TEXTURE_2D,texture);
      };
      gl.viewport(0,0,canvas.width,canvas.height);
      gl.disable(gl.BLEND); gl.disable(gl.SCISSOR_TEST);
      set(voids,dust);
      gl.uniform4fv(voids.u.north,M.axisAngle([0,1,0],phase*Math.PI*2));
      gl.uniform1f(voids.u.light,flash<0?.91:.74);
      gl.drawArrays(gl.TRIANGLES,0,3);

      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
      gl.enable(gl.SCISSOR_TEST);
      set(plume,paint);
      const u=plume.u;
      gl.uniform3fv(u.northPole,M.ringAxis);
      for (const p of paths) {
        // Bound the apparent sphere including its corona by a projected circle.
        const sinA=3.4*Math.sin(p.angular);
        const z=p.view[2]+Math.sqrt(Math.max(0,1-sinA*sinA));
        const farCorner=Math.hypot(Math.max(cx,w-cx),Math.max(cy,h-cy));
        if (sinA<1 && Math.acos(M.clamp(p.view[2]))-Math.asin(sinA)>2*Math.atan(farCorner/(2*f))) continue;
        if (z>.00001 && sinA<1) {
          const x=cx+2*f*p.view[0]/z, y=cy-2*f*p.view[1]/z, r=2*f*sinA/z+2;
          if (x+r<0 || x-r>w || y+r<0 || y-r>h) continue;
          const x0=Math.floor(Math.max(0,x-r)*dpr), x1=Math.ceil(Math.min(w,x+r)*dpr);
          const y0=Math.floor(Math.max(0,h-y-r)*dpr), y1=Math.ceil(Math.min(h,h-y+r)*dpr);
          gl.scissor(x0,y0,x1-x0,y1-y0);
        } else {

          gl.scissor(0,0,canvas.width,canvas.height);
        }
        const {age,pulse,dim}=lightOf(p,flash,frame.reduced);
        gl.uniform4fv(u.c,p.c);
        gl.uniform4f(u.radiance,dim,pulse,1/(p.r*dpr),frame.reduced?-1:age);
        const t=.057*(time-p.delay);
        gl.uniform2f(u.spin,Math.cos(t),Math.sin(t));
        gl.drawArrays(gl.TRIANGLES,0,3);
      }
    }
    return {draw,gpu:true};
  }

  // Flat paint for older devices and for local files whose images cannot
  // be uploaded to a GPU. The flash schedule and sky chart are identical.
  function paintSprite(plasma, cold=false) {
    const c=document.createElement('canvas');
    c.width=c.height=768;
    const g=c.getContext('2d');
    g.translate(384,384);
    let gradient=g.createRadialGradient(0,0,185,0,0,384);
    const halo=cold?['#e2faff','#79cdff','#3378db90','#3069c72e','#3666cc00']:['#ffe9bf','#ff913c','#dd461690','#c740122e','#cc361000'];
    [0,.055,.16,.38,1].forEach((t,i)=>gradient.addColorStop(t,halo[i]));
    g.fillStyle=gradient; g.fillRect(-384,-384,768,768);
    for (let i=0;i<2300;i++) {
      g.rotate(.22051);
      const len=9+Math.sin(437.35*i)**22*67;
      g.fillStyle=cold?'rgba(107,183,255,.055)':'rgba(255,159,80,.045)'; g.fillRect(190,0,len,1.8);
    }
    gradient=g.createRadialGradient(-4,-4,0,0,0,192);
    const disk=cold?['#0a1420','#102a3c','#17445f','#4685cf','#78ddff','#ddfaff']:['#190e13','#371317','#67200e','#d55414','#fdab45','#fff0bc'];
    [0,.48,.78,.91,.975,1].forEach((t,i)=>gradient.addColorStop(t,disk[i]));
    g.fillStyle=gradient;
    g.beginPath(); g.arc(0,0,192,0,2*Math.PI); g.fill(); g.clip();
    if (plasma) {
      g.globalCompositeOperation='overlay';
      g.drawImage(plasma,-384,-192,768,384);
    }
    return c;
  }
  function Canvas(canvas, field, plasma) {
    const ctx=canvas.getContext('2d'), sprite=paintSprite(plasma), coldSprite=paintSprite(plasma,true);
    function draw(frame, paths, time, flash) {
      const {w,h,cx,cy,look,f,phase}=frame;
      const dpr=canvas.width/w;
      const far=2*Math.atan(Math.hypot(Math.max(cx,w-cx),Math.max(cy,h-cy))/(2*f));
      ctx.setTransform(dpr,0,0,dpr,0,0);
      ctx.fillStyle='#07101e'; ctx.fillRect(0,0,w,h);
      if (field) {
        const n=M.rot(look,[0,0,1]);
        const wide=Math.max(w*1.12,2*Math.PI*f,h*2);
        const dx=(Math.atan2(n[0],n[2])/(2*Math.PI)+phase)%1;
        const x=w/2-wide*(.5+dx);
        const top=M.clamp((h-wide/2)/2+Math.asin(M.clamp(n[1]))*wide/(2*Math.PI),h-wide/2,0);
        ctx.globalAlpha=flash<0?.9:.74;
        for(let i=-2;i<=2;i++)ctx.drawImage(field,x+i*wide,top,wide,wide/2);
        ctx.globalAlpha=1;
      }
      for (const p of paths) {
        // Behind the viewer the flat rings and glow would cover the whole sky.
        const reach=Math.asin(Math.min(1,2.6*Math.sin(p.angular)));
        if (!p.on || Math.acos(M.clamp(p.view[2]))-reach>far) continue;
        const {x,y,r}=p;
        const cool=M.clamp((p.delay-1.2)/3.2,0,1);
        const {age,pulse,dim}=lightOf(p,flash,frame.reduced);
        const N=M.mul(p.c,[...M.ringAxis,0]);
        const a=N[3]/(1+p.c[3]);
        const v=M.rot(M.inv(look),N.slice(0,3).map((s,j)=>s-a*p.c[j]));
        const axis=M.rot(M.arc(p.view,[0,0,1]),v);
        ctx.save(); ctx.translate(x,y);
        ctx.rotate(Math.atan2(axis[0],axis[1]));
        const ring=top=>{
          for (let i=0;i<28;i++){
            if (i===13 || i===14 || i===25 || i===26) continue;
            const u=(1.28+i*.046)*r, bright=i%7===0||i===27;
            ctx.strokeStyle=cool>.5?(bright?'#e2f5ff':'#71b7f4'):(bright?'#ffebbe':'#f2ad66');
            ctx.globalAlpha=(dim*.75+pulse*.25)*(bright?.93:.32+.17*Math.sin(17.7*i));
            ctx.lineWidth=Math.max(.44,r*(bright?.012:.018));
            const start=(top===(axis[2]>0) ? Math.PI : 0);
            ctx.beginPath(); ctx.ellipse(0,0,u,u*Math.abs(axis[2]),0,start,start+Math.PI); ctx.stroke();
          }
        };
        ring(false);
        ctx.globalAlpha=1;
        ctx.fillStyle='#0d0c13';
        ctx.beginPath(); ctx.arc(0,0,r,0,2*Math.PI); ctx.fill();
        ctx.globalAlpha=dim*(1-cool);
        if (cool<1) ctx.drawImage(sprite,-2*r,-2*r,4*r,4*r);
        ctx.globalAlpha=dim*cool;
        if (cool>0) ctx.drawImage(coldSprite,-2*r,-2*r,4*r,4*r);
        ring(true);
        if (age>=0&&(age<1||frame.reduced)) {
          ctx.globalAlpha=M.clamp(pulse,0,1);
          ctx.fillStyle='#fff2cc'; ctx.shadowColor='#a5ddff'; ctx.shadowBlur=r*.6;
          ctx.beginPath(); ctx.arc(0,0,r,0,2*Math.PI); ctx.fill();
          ctx.shadowBlur=0; ctx.globalAlpha=frame.reduced?0:1-age;
          ctx.strokeStyle='#b7eeff'; ctx.lineWidth=1.5;
          ctx.beginPath(); ctx.arc(0,0,r*(1+age*2.39),0,2*Math.PI); ctx.stroke();
        }
        ctx.restore();
      }
    }
    return {draw,gpu:false};
  }
  async function init(canvas, onFallback) {
    const read = src => new Promise(resolve => {
      const img=new Image();
      img.onload=()=>resolve(img); img.onerror=()=>resolve(null); img.src=src;
    });
    const [field,plasma]=await Promise.all([read('firmament.webp'),read('plasma.webp')]);
    const gl=field && plasma && location.protocol!=='file:' && canvas.getContext('webgl2',{
      antialias:false,alpha:false,depth:false,stencil:false,powerPreference:'low-power'
    });
    const fallback = () => {
      const fresh=canvas.cloneNode(false);
      canvas.replaceWith(fresh);
      const r=Canvas(fresh,field,plasma);
      onFallback(fresh,r);
      return r;
    };
    if (gl) {
      try {
        const r=GPU(canvas,gl,field,plasma);
        canvas.addEventListener('webglcontextlost',fallback,{once:true});
        return r;
      } catch(e) {
        console.warn('Using the painted sky.',e);
        return fallback();
      }
    }
    return Canvas(canvas,field,plasma);
  }
  window.SolarRenderer={init};
})();
