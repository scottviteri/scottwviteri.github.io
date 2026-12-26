/* Each echo sounds in its own place on the stereo stage. The first signal carries
 * a high partial shared with the waltz. The lantern adds its lower register. */
(() => {
  let context, master, delay, enabled=false;
  const Audio=window.AudioContext||window.webkitAudioContext;
  const sound=document.getElementById('sound');
  if(!Audio)sound.hidden=true;
  function tone(at,pitch,volume,length,attack=.005,pan=0,detune=0){
    if(!enabled || document.hidden)return;
    const osc=context.createOscillator(), g=context.createGain();
    const t=context.currentTime+at;
    osc.frequency.value=pitch;osc.detune.value=detune;
    g.gain.setValueAtTime(.00001,t);
    g.gain.linearRampToValueAtTime(volume,t+attack);
    g.gain.exponentialRampToValueAtTime(.00001,t+length);
    osc.connect(g);
    if(context.createStereoPanner){
      const p=context.createStereoPanner();p.pan.value=pan;
      g.connect(p).connect(master);
      osc.onended=()=>{p.disconnect();g.disconnect();};
    }else g.connect(master);
    osc.start(t);osc.stop(t+length+.02);
  }
  function strike(what,echo=false,at=0){
    if(!enabled)return;
    if(what==='bell') {
      for(const [i,f] of [880,1762,2409,3445,516].entries())tone(at,f,(echo?.052:.11)/((i+1)**1.4),3.6-i*.43,.004,-.55);
    } else if(what==='waltz'){
      [146.83,349.23,440,293.66,329.63,261.63].forEach((hz,i)=>{
        const t=at+i*.235;
        tone(t,hz,echo?.052:.083,1.83,.06,.1);
        tone(t,hz*2,.018,1.25,.023,.18,-5);
        if(i%3>0)tone(t,hz*1.5,.014,.88,.042,.15,7);
      });
    } else if(what==='light'){
      for(const [i,f] of [73.416,110,146.832,147.3,220,293.66].entries())tone(at+.018*i,f,(echo?.061:.1)/(1+i*.24),4.6,.52,.57);
    } else if(what==='boat'){
      [146.83,220,293.66,349.23,440,523.25,587.33].forEach((f,i)=>tone(at+i*.28,f,.075,5.4,.21,(i-3)/5));
    } else if(what==='midnight'){
      [220,164.81,146.83,110].forEach((f,i)=>tone(at+i*.45,f,.062,2.7,.12,.25));
    }else{
      tone(at,132,.08,.21,.004);tone(at+.045,82,.055,.17,.01);
    }
  }
  sound.addEventListener('click',async()=>{
    try{
      if(!context){
        context=new Audio();
        master=context.createGain();master.gain.value=0;
        const compressor=context.createDynamicsCompressor();
        compressor.threshold.value=-19; compressor.ratio.value=6;
        master.connect(compressor).connect(context.destination);
        delay=context.createDelay(.7);delay.delayTime.value=.252;
        const mix=context.createGain();mix.gain.value=.21;
        master.connect(delay).connect(mix).connect(delay);mix.connect(compressor);
      }
      await context.resume();
      enabled=!enabled;
      master.gain.setTargetAtTime(enabled?.77:0,context.currentTime,.03);
      sound.setAttribute('aria-pressed',enabled);
      sound.querySelector('span').textContent=enabled?'Sound on':'Sound off';
      sound.setAttribute('aria-label',enabled?'Silence sound':'Enable sound');
      if(enabled)strike('bell',true,.1);
    }catch{sound.hidden=true;}
  });
  document.addEventListener('visibilitychange',()=>{
    if(!context)return;
    if(document.hidden)context.suspend();
    else if(enabled)context.resume().catch(()=>{});
  });
  window.strike=strike;
})();
