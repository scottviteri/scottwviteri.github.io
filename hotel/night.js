(() => {
  'use strict';
  const {length,actions,places,labels,fresh,time,room,chorus,move,again,end,load}=Ledger;
  const $=id=>document.getElementById(id);
  const key='last-hotel/guest-register-1';
  const photos=['desk','ballroom','tower','quay'];
  const alias={bell:'bell',waltz:'waltz',light:'lantern'};
  const nouns=['the desk bell','the waltz','the lantern'];
  const floors=['G','I','IX'];
  const rooms=[
    ['Front desk','The lobby','The clock over the keys stopped at ten past eleven. The watch in your pocket is still running.','You step behind the counter. The brass bell is warm, as though someone had been cupping it in both hands.'],
    ['First floor','The ballroom','The parquet lies under an inch of seawater. On the gramophone a record turns, the needle poised just above the first groove.','Your shoes find their way around the wet floor in a dance you never learned. The record is back at the start.'],
    ['Ninth floor','The lantern room','A lens the size of a carriage turns behind an iron shutter. On the glass, in the salt, someone has drawn a little boat.','The beam sweeps the ceiling. A flock of white birds keeps pace with it beyond the glass.']
  ];
  const signals=[
    ['You strike the bell. Somewhere in the walls a lift begins its long descent.','Before the sound has died away, a second bell answers from the bottom of the sea.','A key falls off its hook. The number stamped on it is the minute you just spent.'],
    ['The needle drops. A waltz fills the room. Two sets of footprints turn together in the water.','The music lasts a minute. This time you know which way the dancers will turn.','You hear a cough before the first note. It is there, in the recording, every time.'],
    ['You pull the lever. For one minute the sea has a bright seam all the way to the horizon.','The light catches something low on the water, then all the windows of a second hotel beneath it.','Your shadow runs across the waves. When you close the shutter, it keeps going.']
  ];
  const waits=[
    'You let a minute pass. The keys swing in a draught you cannot feel.',
    'The water slips an inch up your shoes. A turn of the record, and it subsides.',
    'The sea goes still. For a minute the horizon is as sharp as the edge of a coin.'
  ];
  const endings={
    alone:['One passenger','You step aboard. In each window of the hotel a figure raises a hand just a little too early.','Out at sea, you check your watch. It is one minute past midnight. You have never seen that minute before.'],
    aboard:['All hands','The last guest climbs aboard. As the boat pulls away, everyone finds a different place to sit. Nobody has to share a memory.','By morning, one of you has learned to whistle. The rest of you listen, astonished.'],
    keeper:['The night porter','You hold the door until the last set of wet shoes has gone. Then you hang up your coat and go behind the counter.','At five to twelve a guest comes in, smelling of salt. You put the telephone to your ear and ask her to send the boat.']
  };
  function roman(number) {
    if(number>39)return String(number);
    let s='';
    for(const [value,letter] of [[10,'X'],[9,'IX'],[5,'V'],[4,'IV'],[1,'I']]){
      while(number>=value){s+=letter;number-=value;}
    }
    return s;
  }
  let game=fresh();
  try{game=load(sessionStorage.getItem(key));}catch{$('storage').textContent='This register lasts until the page closes.';}
  const icon=id=>'<svg aria-hidden="true"><use href="#'+id+'"/></svg>';
  function save(){
    try{sessionStorage.setItem(key,JSON.stringify(game));}catch{$('storage').textContent='This register lasts until the page closes.';}
  }
  function write(text,style=''){
    const p=document.createElement('p');
    p.textContent=text;p.className=style;
    $('prose').appendChild(p);
  }
  function choice(cls,id,label,before,after,click) {
    const b=document.createElement('button');
    b.type='button';b.className=cls;
    b.dataset.act=id;
    if(before)b.insertAdjacentHTML('afterbegin',before);
    b.append(document.createTextNode(label));
    if(after)b.insertAdjacentHTML('beforeend',after);
    b.onclick=click;
    return b;
  }
  function act(id){
    const t=game.moves.length;
    const next=move(game,id);
    if(next===game)return;
    game=next;
    const sounds=chorus(game,t);
    if(!actions.includes(id))strike(id);
    for(const sig of sounds)strike(sig,sig!==id);
    if(game.phase==='midnight')strike('midnight',false,.55);
    if(['boat','together'].includes(game.phase))strike('boat',false,.55);
    enter();
  }
  function enter(){
    save();show();
    if(window.matchMedia('(max-width:860px)').matches && scrollY>0)window.scrollTo({top:0,behavior:'instant'});
    if($('room').getBoundingClientRect().top<0||$('prose').getBoundingClientRect().bottom>innerHeight)$('location').scrollIntoView({block:'start',behavior:'instant'});
    $('room').focus({preventScroll:true});
    $('prose').classList.remove('turn');
    void $('prose').offsetWidth;
    $('prose').classList.add('turn');
  }
  function restart(){
    game=again(game,$('note')?.value||'');
    strike('midnight');
    enter();
  }
  function close(choice){
    game=end(game,choice);
    strike('boat');enter();
  }
  function join(signals){
    if(!signals.length)return '';
    const names=signals.map(a=>'the '+alias[a]);
    return names.length===1?names[0]:names.slice(0,-1).join(', ')+' and '+names.at(-1);
  }
  // Walking back to the lobby door takes a minute too.
  function missed(){
    return game.moves.length+(room(game.moves)?1:0)>game.tide;
  }
  function timetable(){
    const t=game.moves.length;
    const active=game.phase==='playing';
    const grid=$('score');grid.replaceChildren();
    $('when').textContent=game.nights.length||game.moves.length?'The register':'Five minutes to midnight';
    for(let i=0;i<length;i++){
      const column=document.createElement('div'),here=active&&i===t;
      const notes=chorus(game,i);
      column.className='beat'+(here?' now':i<t?' past':'')+(notes.length===3?' arrival':'');
      const caption=time(i)+(here?' · now':'')+' · '+(join(notes)||'no signals');
      column.title=caption;
      column.setAttribute('role','img');column.setAttribute('aria-label',caption);
      const marks=actions.map(a=>'<svg aria-hidden="true" class="'+(a===game.moves[i]?'live':notes.includes(a)?'echo':'')+'"><use href="#'+a+'"/></svg>').join('');
      column.innerHTML='<span class="activity">'+time(i)+'</span><div class="icons">'+marks+'</div>';
      grid.appendChild(column);
    }
    const current=chorus(game,t,false);
    const future=Array.from({length},(_,i)=>i).find(i=>i>=t&&chorus(game,i,false).length);
    $('notice').textContent=active?
      game.returned?missed()?'All three signals sound at '+time(game.tide)+'. You can hold the door on the next night.':
        'Hold the lobby door at '+time(game.tide)+', when all three signals sound.':
      current.length?'This minute, your earlier visits supply '+join(current)+'.':
      future!==undefined?'At '+time(future)+' your earlier visits will supply '+join(chorus(game,future,false))+'.':
      'The bell, the waltz and the light must coincide.':
      game.phase==='midnight'?'Every lit signal will repeat at exactly the minute shown.':'Three signals met at '+time(game.tide)+'.';
  }
  function playScene(index) {
    const night=game.nights.length,t=game.moves.length,prev=game.moves[t-1],r=rooms[index],note=game.nights.at(-1)?.note;
    $('location').textContent=r[0];$('room').textContent=r[1];
    if(!t) {
      if(!night){
        write('“I can bring the boat in,” says a woman on the telephone. “I need the bell, the waltz and the light, all in the same minute.”');
        write('“But I’m the only guest.”');
        write('“For the moment,” she says.');
      }else if(game.returned){
        write('They will ring, play and shine without you now. Someone must stay at the front door and hold it open for them.');
        write('You remember when the boat came. '+time(game.tide)+'.','aside');
        if(note)write('A note in your handwriting reads “'+note+'”','aside');
      }else{
        write(night===1?'The clock slips back five minutes. You see yourself come in through the revolving door. Neither of you apologises.':
          'There are '+(night+1)+' wet coats in the hall. A familiar figure passes you on the stairs.');
        if(note)write('A note in your handwriting reads “'+note+'”','aside');
        else write('Every earlier guest repeats the five minutes you gave them. Find the missing sounds and light.','aside');
      }
    }else{
      if(actions.includes(prev)){
        const k=actions.indexOf(prev);
        const occurrence=[...game.nights.map(n=>n.moves),game.moves].flat().filter(m=>m===prev).length;
        write(signals[k][(occurrence-1)%3]);
      }else if(prev==='stay')write(waits[index]);
      else if(prev==='hold')write('You hold the door for a minute. Only a ribbon of cold air passes between your hands.');
      else write(r[game.moves.slice(0,-1).includes(prev)?3:2]);
      const other=chorus(game,t-1,false).filter(m=>prev!==m);
      if(other.length){
        write('At '+time(t-1)+(other.length>1?' your other selves':' another you')+' supplied '+join(other)+'.','aside');
      }else if(t===4){
        write('One minute left. At midnight the desk clerk will turn the page.','aside');
      }
    }
    const menu=$('choices'),command=actions[index];
    if(game.returned && index===0){
      menu.appendChild(choice('primary','hold','Hold the door',icon('hold'),icon('arrow'),()=>act('hold')));
    }else{
      menu.appendChild(choice('primary',command,labels[command],icon(command),icon('arrow'),()=>act(command)));
    }
    const travel=document.createElement('div');travel.className='transit';
    places.forEach((p,i)=>{
      if(i===index)return;
      const button=choice('go','r'+i,p,'<span class="number">'+floors[i]+'</span>',icon('arrow'),()=>act('r'+i));
      button.setAttribute('aria-label',labels['r'+i]);
      travel.appendChild(button);
    });menu.appendChild(travel);
    const other=document.createElement('div');other.className='minor';
    other.appendChild(choice('wait','stay','Wait a minute',icon('wait'),'',()=>act('stay')));
    const c=document.createElement('small');c.textContent='Each choice takes a minute.';
    other.appendChild(c);menu.appendChild(other);
  }
  function finale() {
    const c=$('choices');
    if(game.phase==='midnight'){
      $('location').textContent='Night register';$('room').textContent='Midnight';
      const done=new Set([...game.nights.flatMap(n=>n.moves),...game.moves].filter(m=>actions.includes(m)));
      if(game.returned)write('The boat came and went. The others were on the wrong side of the door. You can still hold it open at '+time(game.tide)+'.');
      else if(!done.size)write('You pass through the front door and come back into the lobby. This time, try ringing the bell before the clock turns over.');
      else if(!game.nights.length)write('Your name appears a second time in the register. Everything you just did will happen again, at the same minute. Next time, you can be somewhere else.');
      else {
        const missing=actions.filter(k=>!done.has(k));
        if(missing.length)write('In the silence after midnight, you remember what is missing. You have yet to send '+join(missing)+'.');
        else write('Each signal reached the boat, but the sea gave them different times. Read the register and bring them together in a single column.');
      }
      const label=document.createElement('label');
      label.className='note-label';label.htmlFor='note';label.textContent='Leave yourself a line for the next visit (optional)';
      const input=document.createElement('input');input.maxLength=110;input.placeholder='In this tab only';input.type='text';input.autocomplete='off';input.id='note';
      input.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)restart();};
      c.append(label,input,choice('primary','again','Begin night '+roman(game.nights.length+2),icon('wait'),icon('arrow'),restart));
    } else if(game.phase==='boat'){
      $('location').textContent='The landing';$('room').textContent='One ticket';
      write('The launch noses up against the pier. You can still hear all three signals, although your hands are empty.');
      write('“The door locks behind you,” says the woman. In the lit windows your other selves are looking down.');
      c.append(choice('primary','alone','Step aboard alone',icon('light'),icon('arrow'),()=>close('alone')),
        choice('alternative','return','Go back for the others','','',restart));
    } else if(game.phase==='together'){
      $('location').textContent='The landing';$('room').textContent='The last guest';
      write('You hold the door. Out they come, the one who turned the crank, the one with wet shoes, the one with a ringing in the ears. You have never seen your own face so relieved.');
      write('The boat has room. The front desk is unattended.');
      c.append(choice('primary','aboard','Leave together',icon('light'),icon('arrow'),()=>close('aboard')),
        choice('alternative','keeper','Take the night shift','','',()=>close('keeper')));
    }else{
      const [title,first,last]=endings[game.ending];
      $('location').textContent='An ending';$('room').textContent=title;
      write(first);write(last);
      c.append(choice('primary','copy','Keep the guest book',icon('book'),icon('arrow'),download),
        choice('alternative','reset','Another visit','','',()=>{$('open').click();$('forget').click();$('cancel').focus({preventScroll:true});$('confirm').scrollIntoView({block:'nearest'});}));
    }
  }
  function show(){
    const index=room(game.moves),image=game.phase==='playing'?index:game.phase==='midnight'||game.ending==='keeper'?0:3;
    photos.forEach((p,i)=>{$(p).classList.toggle('show',i===image);$(p).setAttribute('aria-hidden',String(i!==image));});
    $('night').textContent='Night '+roman(game.nights.length+1);
    $('clock').textContent=game.phase==='ending'?(game.ending==='keeper'?'23:55':'00:01'):game.phase==='playing'?time(game.moves.length):game.phase==='midnight'?'00:00':time(game.tide);
    $('prose').replaceChildren();$('choices').replaceChildren();
    if(game.phase==='playing')playScene(index);
    else finale();
    timetable();
  }
  function log() {
    return [...game.nights,{moves:game.moves}].map((night,i)=>{
      const lines=night.moves.map((m,j)=>time(j)+'   '+labels[m]);
      return {title:'Night '+roman(i+1),lines,note:night.note};
    });
  }
  function download() {
    const pages=log().map(({title,lines,note})=>[title,...lines,note?'“'+note+'”':''].join('\n'));
    let text='THE LAST HOTEL\nGuest register\n\n'+pages.join('\n\n');
    if(game.ending)text+='\n\n'+endings[game.ending].join('\n\n');
    const a=document.createElement('a');
    a.href=URL.createObjectURL(new Blob([text+'\n'],{type:'text/plain;charset=utf-8'}));
    a.download='the-last-hotel.txt';a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),20000);
  }
  function book(){
    $('confirm').hidden=true;$('pages').replaceChildren();
    $('guestbook').querySelector('details').open=false;
    $('tip').textContent=game.returned?
      (missed()?'On the next night':'Tonight')+', stay at the desk. Wait until the watch says '+time(game.tide)+', then hold the door open.':
      'Pick a minute after 23:55. For instance, ring at 23:57 on one visit. On the next, walk to the ballroom, wait until 23:57 and play. On another, open the shutter in the lantern room at that very minute. You can spend the other minutes as you like.';
    for(const {title,lines,note} of log().reverse()){
      const page=document.createElement('div');page.className='log';
      const heading=document.createElement('h3');heading.textContent=title;page.appendChild(heading);
      if(!lines.length)lines.push('You have just arrived.');
      for(const l of lines){const row=document.createElement('div');row.textContent=l;page.appendChild(row);}
      if(note){const q=document.createElement('blockquote');q.textContent='“'+note+'”';page.appendChild(q);}
      $('pages').appendChild(page);
    }
    $('guestbook').showModal();$('guestbook').scrollTop=0;
  }
  $('open').onclick=book;$('download').onclick=download;
  $('forget').onclick=()=>{$('confirm').hidden=false;$('confirm').scrollIntoView({block:'nearest'});};
  $('cancel').onclick=()=>$('confirm').hidden=true;
  $('confirm').onsubmit=e=>{e.preventDefault();game=fresh();$('guestbook').close();enter();};
  show();
})();
