// A move consumes one minute. Crossing the lobby must never require a real-time wait.
((scope) => {
  'use strict';
  const length=5;
  const actions=['bell','waltz','light'];
  const places=['Lobby','Ballroom','Lantern room'];
  const labels={bell:'Ring the bell',waltz:'Play the waltz',light:'Open the shutter',stay:'Wait',hold:'Hold the door',r0:'Go to the lobby',r1:'Go to the ballroom',r2:'Go to the lantern room'};
  const fresh=()=>({nights:[],moves:[],phase:'playing',returned:false,ending:'',tide:-1});
  const time=i=>i>=length?'00:00':'23:'+String(55+i);
  function room(moves){
    for(let i=moves.length-1;i>=0;i--) if(/^r[012]$/.test(moves[i])) return Number(moves[i][1]);
    return 0;
  }
  function chorus(game,t,includeNow=true) {
    const recalled=new Set(game.nights.map(night=>night.moves[t]));
    if(includeNow)recalled.add(game.moves[t]);
    return actions.filter(m=>recalled.has(m));
  }
  function available(game) {
    if(game.phase!=='playing')return [];
    const i=room(game.moves);
    const moves=[actions[i],...['r0','r1','r2'].filter((_,k)=>k!==i),'stay'];
    if(game.returned&&i===0)moves[0]='hold';
    return moves;
  }
  function move(game,choice) {
    if(!available(game).includes(choice))return game;
    const t=game.moves.length;
    const next={...game,moves:[...game.moves,choice]};
    const all=chorus(next,t).length===3;
    if(all&&!game.returned)return {...next,phase:'boat',tide:t};
    if(all&&choice==='hold')return {...next,phase:'together',tide:t};
    if(next.moves.length===length)next.phase='midnight';
    return next;
  }
  function again(game,message='') {
    if(!['midnight','boat'].includes(game.phase))return game;
    const night={moves:[...game.moves],note:String(message).trim().slice(0,110)};
    return {...game,nights:[...game.nights,night],moves:[],phase:'playing',returned:game.returned||game.phase==='boat'};
  }
  function end(game,choice) {
    if((choice==='alone'&&game.phase==='boat')||(['aboard','keeper'].includes(choice)&&game.phase==='together'))return {...game,phase:'ending',ending:choice};
    return game;
  }
  // Validate saved games by replay. No commands or HTML are read from a stored entry.
  function load(raw) {
    if(!raw)return fresh();
    try{
      const data=JSON.parse(raw);
      if(!Array.isArray(data.nights)||data.nights.length>1000||!Array.isArray(data.moves))return fresh();
      let game=fresh();
      for(const page of [...data.nights,{moves:data.moves,now:true}]){
        if(!Array.isArray(page.moves)||page.moves.length>length)return fresh();
        for(const m of page.moves){
          if(!available(game).includes(m))return fresh();
          game=move(game,m);
        }
        if(page.now)return data.ending?end(game,data.ending):game;
        if(!['midnight','boat'].includes(game.phase))return fresh();
        game=again(game,page.note||'');
      }
    }catch{}
    return fresh();
  }
  const api={length,actions,places,labels,fresh,time,room,chorus,available,move,again,end,load};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;else scope.Ledger=api;
})(globalThis);
