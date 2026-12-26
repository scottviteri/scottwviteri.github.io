(() => {
  'use strict';
  const {n,xyz,index,inside}=Shadows;
  const normals=[[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]];
  const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  const add=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]];
  const unit=(i,v)=>[i===0?v:0,i===1?v:0,i===2?v:0];
  const quad=[[0,0],[1,0],[1,1],[0,1]];

  // For each corner sample the three cells just above the face for local ambient occlusion.
  // Only exposed faces enter either renderer or the OBJ export.
  function mesh(volume){
    const faces=[];
    const solid=p=>inside(...p)?volume[index(...p)]:0;
    for(let i=0;i<volume.length;i++) {
      if (!volume[i]) continue;
      const cell=xyz(i);
      for (let side=0;side<6;side++) {
        const normal=normals[side], axis=side>>1, above=add(cell,normal);
        if (solid(above)) continue;
        const center=cell.map((v,a)=>v-(n-1)/2+.5*normal[a]);
        const u=(axis+1+(side%2))%3, v=3-axis-u;
        const verts=[];
        for(const [s,t] of quad){
          const du=unit(u,s*2-1),dv=unit(v,t*2-1),p=add(above,du),q=add(above,dv);
          const first=solid(p),second=solid(q);
          const ao=(first && second)?3:first+second+solid(add(p,dv));
          verts.push([center[0]+.5*(du[0]+dv[0]),center[1]+.5*(du[1]+dv[1]),center[2]+.5*(du[2]+dv[2]),1-.135*ao,s,t]);
        }
        faces.push({normal,center,verts});
      }
    }
    return faces;
  }
  function obj(faces){
    const lines=['# Three Shadows. One unit per block. Y up.','o Sculpture'];
    const ids = new Map(),polys=[];
    for(const f of faces) {
      const face=f.verts.map(v=>{
        const key=v.slice(0,3).join(' ');
        if(!ids.has(key)){ids.set(key,ids.size+1);lines.push('v '+key);}
        return ids.get(key);
      });
      polys.push('f '+face.join(' '));
    }
    return lines.concat(polys).join('\n')+'\n';
  }

  const vertex = `#version 300 es
  layout(location=0) in vec3 position;
  layout(location=1) in float ao;
  layout(location=2) in vec2 uv;
  layout(location=3) in vec3 normal;
  uniform mat3 camera;
  uniform vec2 scale;
  out float ambient;
  out vec2 local;
  out vec3 norm;
  out vec3 eye;
  void main(){
    eye = camera * position;
    gl_Position=vec4(eye.xy*scale, -eye.z/35.0, 1.);
    ambient=ao;
    local=uv;
    norm=camera * normal;
  }`;
  const fragment = `#version 300 es
  precision highp float;
  in float ambient;
  in vec2 local;
  in vec3 norm;
  in vec3 eye;
  out vec4 color;
  uniform vec3 glaze;
  void main(){
    vec3 L=normalize(vec3(-0.75,1.15,0.60));
    float diffuse=max(0.,dot(norm,L));
    float shine=pow(max(0.,dot(norm,normalize(L+vec3(0.,0.,1.)))),14.);
    vec2 st=min(local,1.-local);
    vec2 d=st/max(fwidth(local),vec2(.001));
    float joint=1.-smoothstep(0.,1.,min(d.x,d.y));
    float rim=1.-smoothstep(0.,.055,min(st.x,st.y));
    vec3 base=glaze*(.53+.65*diffuse+.14*norm.y);
    base+=vec3(.035,.014,.014)+vec3(.18,.185,.19)*shine;
    base+=vec3(.09,.09,.072)*max(0.,norm.y);
    base*=ambient*(.98+.004*eye.y+.003*eye.z);
    base+=.077*rim*(.5+diffuse);
    base*=1.-joint*.23;
    color=vec4(base,1.);
  }`;
  function gpuRenderer(canvas,gl) {
    const program=gl.createProgram();
    function compile(type,src){
      const s=gl.createShader(type);
      gl.shaderSource(s,src); gl.compileShader(s);
      if(!gl.getShaderParameter(s,gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(program,s);
      gl.deleteShader(s);
    }
    compile(gl.VERTEX_SHADER,vertex);compile(gl.FRAGMENT_SHADER,fragment);
    gl.linkProgram(program);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    const buffer=gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
    const lens=gl.getUniformLocation(program,'camera'), scale=gl.getUniformLocation(program,'scale'), glaze=gl.getUniformLocation(program,'glaze');
    gl.enable(gl.DEPTH_TEST);gl.enable(gl.CULL_FACE);
    gl.clearColor(0,0,0,0);
    for(const [i,size,start] of [[0,3,0],[1,1,3],[2,2,4],[3,3,6]]){
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i,size,gl.FLOAT,false,36,start*4);
    }
    let length=0;
    return {
      set(faces){
        length=faces.length*6;
        const data=new Float32Array(length*9);
        let start=0;
        for(const {normal,verts} of faces) {
          const diag=verts[0][3]+verts[2][3]>verts[1][3]+verts[3][3];
          for(const i of diag?[0,1,3,1,2,3]:[0,1,2,0,2,3]){
            data.set(verts[i],start); data.set(normal,start+6); start+=9;
          }
        }
        gl.bufferData(gl.ARRAY_BUFFER,data,gl.DYNAMIC_DRAW);
      },
      draw([x,y,z],unit,color) {
        const {width:w,height:h}=canvas;
        gl.viewport(0,0,w,h);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
        gl.uniformMatrix3fv(lens,false,[x[0],y[0],z[0],x[1],y[1],z[1],x[2],y[2],z[2]]);
        gl.uniform2f(scale,2*unit/w,2*unit/h);
        gl.uniform3fv(glaze,color);
        gl.drawArrays(gl.TRIANGLES,0,length);
      }
    };
  }
  // Same exposed surfaces for users without a GPU. Orthographic grid order lets us
  // paint far-to-near using the signed face depth.
  function cpuRenderer(canvas) {
    const c=canvas.getContext('2d');
    let faces=[];
    return {
      set(f) {faces=f;},
      draw([x,y,z],unit,color){
        const w=canvas.width,h=canvas.height;
        c.clearRect(0,0,w,h);
        const visible=faces.filter(f=>dot(z,f.normal)>.00001);
        visible.sort((a,b)=>dot(a.center,z)-dot(b.center,z));
        c.lineWidth=.86;c.lineJoin='round';
        for(const f of visible){
          const up=dot(y,f.normal),light=Math.max(0,-.48*dot(x,f.normal)+.74*up+.4*dot(z,f.normal));
          const ao=f.verts.reduce((s,v)=>s+v[3],0)*.25;
          const rgb=color.map((a,i)=>Math.round(255*ao*(a*(.52+.61*light+.16*up)+.02+.1*Math.max(0,up))));
          c.fillStyle='rgb('+rgb.join(',')+')';
          c.beginPath();
          f.verts.forEach((p,i)=>{
            const u=w/2+dot(p,x)*unit,v=h/2-dot(p,y)*unit;
            if(i) c.lineTo(u,v); else c.moveTo(u,v);
          });
          c.closePath();
          c.fill(); c.strokeStyle='rgb('+rgb.map(n=>Math.floor(n*.88)).join(',')+')';c.stroke();
        }
      }
    };
  }
  function gallery(canvas) {
    let backend,faces=[],x=.64,y=.43,color=[.115,.25,.91],zoom=1;
    const gl=canvas.getContext('webgl2',{alpha:true,antialias:true,premultipliedAlpha:true});
    const configure=()=>{backend=gl?gpuRenderer(canvas,gl):cpuRenderer(canvas);backend.set(faces);};
    configure();
    function draw(){
      const a=Math.sin(x),b=Math.cos(x),d=Math.sin(y),e=Math.cos(y);
      const u=[b,0,-a],v=[-a*d,e,-b*d],z=[a*e,d,b*e];
      const size=Math.min(canvas.width,canvas.height)*zoom/32.3;
      backend.draw([u,v,z],size,color);
      canvas.parentElement.style.setProperty('--opacity',faces.length?String(.85*Math.max(0,1-Math.abs(d)**5)):'0');
    }
    function resize(){
      const dpr=Math.min(2,window.devicePixelRatio||1);
      canvas.width=Math.round(canvas.clientWidth*dpr);
      canvas.height=Math.round(canvas.clientHeight*dpr);
      draw();
    }
    new ResizeObserver(resize).observe(canvas);
    canvas.addEventListener('webglcontextlost',event=>event.preventDefault());
    canvas.addEventListener('webglcontextrestored',()=>{configure();draw();});
    return {
      set(volume){faces=mesh(volume);backend.set(faces);draw();},
      point(yaw,pitch){x=yaw;y=pitch;draw();},
      tint(c){color=c;draw();},
      zoom(z){zoom=z;draw();},
      obj:()=>obj(faces),
      get slow(){return !gl;}
    };
  }
  window.gallery=gallery;
})();
