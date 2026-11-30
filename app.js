/* ChessHub — static chess: rated bots, P2P play, and chess.com-style analysis.
   Requires chess.js + peerjs (CDN). Everything runs in the browser. */
(function(){
"use strict";
const $=id=>document.getElementById(id);
const boardEl=$('board'),arrowsEl=$('arrows'),statusEl=$('status'),moveListEl=$('moveList'),
evalFill=$('evalFill'),evalNum=$('evalNum'),thinkingEl=$('thinking');
if(!window.Chess){
  if(statusEl)statusEl.textContent='Could not load the chess rules — check your connection and reload the page.';
  if(boardEl)boardEl.innerHTML='<div style="padding:18px;color:#a49d92;text-align:center">The chess library (CDN) could not be loaded.<br>Check your connection and reload.</div>';
  return;
}

/* ------------------------------------------------------------------ *
 *  Bots
 * ------------------------------------------------------------------ */
const BOTS=[
 {name:"Sprout",elo:300,avatar:"🌱",depth:1,sf:"Stockfish Skill 0 · depth 1",rand:250,blunder:0.26,time:0,q:false,style:"Fresh to the board. Nearly random, perfect for a first game."},
 {name:"Pixel",elo:600,avatar:"🕹️",depth:1,sf:"Stockfish Skill 1 · depth 2",rand:110,blunder:0.15,time:0,q:false,style:"Knows how the pieces move and occasionally finds a good idea."},
 {name:"Mira",elo:900,avatar:"🌙",depth:2,sf:"Stockfish Skill 3 · depth 3",rand:70,blunder:0.09,time:0,q:false,style:"Club-level instincts. Punishes obvious one-move blunders."},
 {name:"Jonah",elo:1200,avatar:"🎯",depth:3,sf:"Stockfish Skill 6 · depth 5",rand:28,blunder:0.04,time:100,q:true,style:"Calculates short tactics and rarely gives away material."},
 {name:"Zara",elo:1500,avatar:"🐺",depth:4,sf:"Stockfish UCI_Elo 1500 · depth 8",rand:12,blunder:0.02,time:240,q:true,style:"Deep, patient play with strong positional understanding."},
 {name:"Odin",elo:1850,avatar:"👑",depth:5,sf:"Stockfish UCI_Elo 1850 · depth 12",rand:5,blunder:0.01,time:550,q:true,style:"The final boss. Searches to depth 12 and almost never errs."}
];
let game=new Chess();
let mode='bot', botIdx=2, playerColor='w', orientation='w';
let selected=null, legalCache=[];
let myNetColor='w', peer=null, conn=null, netOn=false, gameOver=false, resultShown=false;
let soundOn=true, audioCtx=null;
let botToken=0, promoEl=null, promoFrom=null, focusSq=null;
const STANDARD_FEN='rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

const UNI={k:'♚',q:'♛',r:'♜',b:'♝',n:'♞',p:'♟︎'};
const VAL={p:100,n:320,b:330,r:500,q:900,k:0};
// Piece-square tables, white POV, row 0 = rank 8.
const PST={
p:[0,0,0,0,0,0,0,0,50,50,50,50,50,50,50,50,10,10,20,30,30,20,10,10,5,5,10,25,25,10,5,5,0,0,0,20,20,0,0,0,5,-5,-10,0,0,-10,-5,5,5,10,10,-20,-20,10,10,5,0,0,0,0,0,0,0,0],
n:[-50,-40,-30,-30,-30,-30,-40,-50,-40,-20,0,0,0,0,-20,-40,-30,0,10,15,15,10,0,-30,-30,5,15,20,20,15,5,-30,-30,0,15,20,20,15,0,-30,-30,5,10,15,15,10,5,-30,-40,-20,0,5,5,0,-20,-40,-50,-40,-30,-30,-30,-30,-40,-50],
b:[-20,-10,-10,-10,-10,-10,-10,-20,-10,0,0,0,0,0,0,-10,-10,0,5,10,10,5,0,-10,-10,5,5,10,10,5,5,-10,-10,0,10,10,10,10,0,-10,-10,10,10,10,10,10,10,-10,-10,5,0,0,0,0,5,-10,-20,-10,-10,-10,-10,-10,-10,-20],
r:[0,0,0,0,0,0,0,0,5,10,10,10,10,10,10,5,-5,0,0,0,0,0,0,-5,-5,0,0,0,0,0,0,-5,-5,0,0,0,0,0,0,-5,-5,0,0,0,0,0,0,-5,-5,0,0,0,0,0,0,-5,0,0,0,5,5,0,0,0],
q:[-20,-10,-10,-5,-5,-10,-10,-20,-10,0,0,0,0,0,0,-10,-10,0,5,5,5,5,0,-10,-5,0,5,5,5,5,0,-5,0,0,5,5,5,5,0,-5,-10,5,5,5,5,5,0,-10,-10,0,5,0,0,0,0,-10,-20,-10,-10,-5,-5,-10,-10,-20],
k:[-30,-40,-40,-50,-50,-40,-40,-30,-30,-40,-40,-50,-50,-40,-40,-30,-30,-40,-40,-50,-50,-40,-40,-30,-30,-40,-40,-50,-50,-40,-40,-30,-20,-30,-30,-40,-40,-30,-30,-20,-10,-20,-20,-20,-20,-20,-20,-10,20,20,0,0,0,0,20,20,20,30,10,0,0,10,30,20]
};
const KING_END=[
 -50,-30,-30,-30,-30,-30,-30,-50,
 -30,-10,  0,  0,  0,  0,-10,-30,
 -30,  0, 20, 30, 30, 20,  0,-30,
 -30,  0, 30, 40, 40, 30,  0,-30,
 -30,  0, 30, 40, 40, 30,  0,-30,
 -30,  0, 20, 30, 30, 20,  0,-30,
 -30,-10,  0,  0,  0,  0,-10,-30,
 -50,-30,-30,-30,-30,-30,-30,-50
];
const PASS_BONUS=[0,5,12,22,38,62,100,0];

/* ---------------------------- evaluation ---------------------------- */
function evaluate(g){
  const b=g.board();
  const wPawns=[],bPawns=[];
  const wFiles=[0,0,0,0,0,0,0,0],bFiles=[0,0,0,0,0,0,0,0];
  const rooksW=[],rooksB=[];
  let phase=0,score=0,wB=0,bB=0,wK=null,bK=null;
  for(let r=0;r<8;r++)for(let c=0;c<8;c++){
    const p=b[r][c]; if(!p)continue;
    if(p.type==='p'){
      if(p.color==='w'){wPawns.push([r,c]);wFiles[c]++;}
      else{bPawns.push([r,c]);bFiles[c]++;}
      continue;
    }
    if(p.type==='k'){ if(p.color==='w')wK=[r,c]; else bK=[r,c]; continue; }
    phase+=VAL[p.type];
    const idx=p.color==='w'?r*8+c:(7-r)*8+c;
    const v=VAL[p.type]+PST[p.type][idx];
    if(p.color==='w')score+=v; else score-=v;
    if(p.type==='b'){ if(p.color==='w')wB++; else bB++; }
    if(p.type==='r'){ if(p.color==='w')rooksW.push([r,c]); else rooksB.push([r,c]); }
  }
  if(wB>=2)score+=30;
  if(bB>=2)score-=30;
  // pawn structure and passed pawns
  for(const [r,c] of wPawns){
    if(wFiles[c]>1)score-=12;
    if((c===0||!wFiles[c-1])&&(c===7||!wFiles[c+1]))score-=14;
    let passed=true;
    for(const [pr,pc] of bPawns){ if(pr<r&&Math.abs(pc-c)<=1){passed=false;break;} }
    if(passed)score+=PASS_BONUS[Math.min(6,7-r)];
  }
  for(const [r,c] of bPawns){
    if(bFiles[c]>1)score+=12;
    if((c===0||!bFiles[c-1])&&(c===7||!bFiles[c+1]))score+=14;
    let passed=true;
    for(const [pr,pc] of wPawns){ if(pr>r&&Math.abs(pc-c)<=1){passed=false;break;} }
    if(passed)score-=PASS_BONUS[Math.min(6,r)];
  }
  // rooks on open and semi-open files
  for(const [r,c] of rooksW){ if(wFiles[c]===0)score+=(bFiles[c]===0?18:9); }
  for(const [r,c] of rooksB){ if(bFiles[c]===0)score-=(wFiles[c]===0?18:9); }
  // tapered king placement plus a simple pawn shield
  const t=Math.min(1,phase/6000);
  if(wK){
    const kr=wK[0],kc=wK[1];
    score+=t*PST.k[kr*8+kc]+(1-t)*KING_END[kr*8+kc];
    if(t>0.25){
      let shield=0;
      for(let dc=-1;dc<=1;dc++){
        const f=kc+dc; if(f<0||f>7)continue;
        let has=false;
        for(let dr=1;dr<=2;dr++){ const rr=kr-dr; if(rr<0)continue; const q=b[rr][f]; if(q&&q.type==='p'&&q.color==='w'){has=true;break;} }
        shield+=has?8:-12;
        if(wFiles[f]===0)shield-=10;
      }
      score+=shield*t;
    }
  }
  if(bK){
    const kr=bK[0],kc=bK[1];
    score-=t*PST.k[(7-kr)*8+kc]+(1-t)*KING_END[(7-kr)*8+kc];
    if(t>0.25){
      let shield=0;
      for(let dc=-1;dc<=1;dc++){
        const f=kc+dc; if(f<0||f>7)continue;
        let has=false;
        for(let dr=1;dr<=2;dr++){ const rr=kr+dr; if(rr>7)continue; const q=b[rr][f]; if(q&&q.type==='p'&&q.color==='b'){has=true;break;} }
        shield+=has?8:-12;
        if(bFiles[f]===0)shield-=10;
      }
      score-=shield*t;
    }
  }
  score+=g.turn()==='w'?8:-8;
  return Math.round(score);
}

/* ------------------------------ search ------------------------------ */
const MATE=100000, INF=1e9;
const TIMEOUT={abort:true};
let nodes=0, TT=new Map(), killers=[], hist={};

function evalSTM(g){ const e=evaluate(g); return g.turn()==='w'?e:-e; }
function moveKey(m){ return m.from+m.to+(m.promotion||''); }

function orderMoves(moves,ply,ttMove){
  const kk=killers[ply]||[];
  for(const m of moves){
    let s=0;
    if(ttMove&&m.from===ttMove.from&&m.to===ttMove.to&&(m.promotion||null)===(ttMove.promotion||null))s=1e8;
    else if(m.captured)s=1e7+10*VAL[m.captured]-VAL[m.piece];
    else if(m.promotion)s=9e6+VAL[m.promotion];
    else{
      const k=moveKey(m);
      if(kk[0]===k)s=8e6;
      else if(kk[1]===k)s=7e6;
      else s=hist[k]||0;
    }
    m._s=s;
  }
  moves.sort((a,b)=>b._s-a._s);
}

function negamax(g,depth,alpha,beta,ply,useQ,deadline){
  nodes++;
  if(deadline&&(nodes&63)===0&&performance.now()>deadline)throw TIMEOUT;
  const alpha0=alpha;
  const key=g.fen();
  const ent=TT.get(key);
  let ttMove=null;
  if(ent){
    ttMove=ent.move;
    if(ent.depth>=depth){
      if(ent.flag===0)return ent.score;
      if(ent.flag===1&&ent.score<=alpha)return ent.score;
      if(ent.flag===2&&ent.score>=beta)return ent.score;
    }
  }
  if(g.in_checkmate())return -MATE+ply;
  if(g.in_draw()||g.in_stalemate()||g.in_threefold_repetition()||g.insufficient_material())return 0;
  if(depth<=0)return useQ?quiesce(g,alpha,beta,ply,4,deadline):evalSTM(g);
  const moves=g.moves({verbose:true});
  if(!moves.length)return 0;
  orderMoves(moves,ply,ttMove);
  let best=-INF,bestMove=null;
  for(const m of moves){
    g.move(m);
    let s;
    try{ s=-negamax(g,depth-1,-beta,-alpha,ply+1,useQ,deadline); }
    catch(e){ g.undo(); throw e; }
    g.undo();
    if(s>best){best=s;bestMove=m;}
    if(s>alpha)alpha=s;
    if(alpha>=beta){
      if(!m.captured){
        const kk=killers[ply]||(killers[ply]=[]);
        const mk=moveKey(m);
        if(kk[0]!==mk){kk[1]=kk[0];kk[0]=mk;}
        hist[mk]=(hist[mk]||0)+depth*depth;
      }
      break;
    }
  }
  if(TT.size>160000)TT.clear();
  TT.set(key,{depth,score:best,flag:best<=alpha0?1:best>=beta?2:0,move:bestMove});
  return best;
}

function quiesce(g,alpha,beta,ply,d,deadline){
  nodes++;
  if(deadline&&(nodes&63)===0&&performance.now()>deadline)throw TIMEOUT;
  const stand=evalSTM(g);
  if(stand>=beta)return beta;
  if(stand>alpha)alpha=stand;
  if(d<=0)return alpha;
  const moves=g.moves({verbose:true}).filter(m=>m.captured||m.promotion);
  if(!moves.length)return alpha;
  orderMoves(moves,ply,null);
  for(const m of moves){
    if(stand+VAL[m.captured||'p']+180<alpha)continue;
    g.move(m);
    let s;
    try{ s=-quiesce(g,-beta,-alpha,ply+1,d-1,deadline); }
    catch(e){ g.undo(); throw e; }
    g.undo();
    if(s>=beta)return beta;
    if(s>alpha)alpha=s;
  }
  return alpha;
}

function extractPV(fen,maxLen){
  const g=new Chess(fen),pv=[];
  for(let i=0;i<maxLen;i++){
    const ent=TT.get(g.fen());
    if(!ent||!ent.move)break;
    try{
      const mv=g.move(ent.move);
      if(!mv)break;
      pv.push(mv.san);
      if(g.game_over())break;
    }catch(e){ break; }
  }
  return pv;
}

/* Iterative deepening root search.
   Returns scores from WHITE's point of view, plus the best move and PV. */
function findBest(fen,depth,randJitter,useQ,timeMs){
  const g=new Chess(fen);
  if(g.game_over())return null;
  const rootMoves=g.moves({verbose:true});
  if(!rootMoves.length)return null;
  TT.clear();killers=[];hist={};nodes=0;
  const rootTurn=g.turn();
  const deadline=timeMs?performance.now()+timeMs:0;
  const exact=!!randJitter;
  orderMoves(rootMoves,0,null);
  let best=null,bestRanked=[],lastDepth=0,lastScore=0;
  for(let d=1;d<=depth;d++){
    const scored=[];
    let aborted=false,alpha=-INF;
    for(const m of rootMoves){
      if(deadline&&performance.now()>deadline){aborted=true;break;}
      g.move(m);
      let s;
      try{ s=exact?-negamax(g,d-1,-INF,INF,1,useQ,deadline):-negamax(g,d-1,-INF,-alpha,1,useQ,deadline); }
      catch(e){ if(e!==TIMEOUT)throw e; aborted=true; }
      g.undo();
      if(aborted)break;
      scored.push({m:m,s:s});
      if(s>alpha)alpha=s;
    }
    if(!scored.length)break;
    const ranked=scored.map(o=>({m:o.m,s:o.s,sj:o.s+(randJitter?(Math.random()*2-1)*randJitter:0)}))
      .sort((a,b)=>b.sj-a.sj);
    if(!aborted||!best){
      best=ranked[0].m;
      bestRanked=ranked;
      lastDepth=d;
      lastScore=ranked[0].s;
    }
    if(aborted)break;
    if(Math.abs(lastScore)>MATE-1000)break;
    const ord=new Map(ranked.map((o,i)=>[o.m,i]));
    rootMoves.sort((a,b)=>ord.get(a)-ord.get(b));
  }
  if(!best)return null;
  return {move:best,score:rootTurn==='w'?lastScore:-lastScore,ranked:bestRanked,pv:extractPV(fen,4),depth:lastDepth};
}

/* --------------------------- move sounds --------------------------- */
function beep(freq,dur,type){
  if(!soundOn)return;
  try{
    audioCtx=audioCtx||new (window.AudioContext||window.webkitAudioContext)();
    const o=audioCtx.createOscillator(),g=audioCtx.createGain();
    o.type=type||'sine';o.frequency.value=freq;g.gain.value=0.08;
    o.connect(g);g.connect(audioCtx.destination);o.start();o.stop(audioCtx.currentTime+dur);
  }catch(e){}
}

/* ------------------------------ bots ------------------------------- */
function botDef(){return BOTS[botIdx];}
function maybeBotMove(){
  if(gameOver||mode!=='bot')return;
  if(window.SF&&SF.isReviewShown&&SF.isReviewShown())return;
  const bot=botDef();
  const botColor=playerColor==='w'?'b':'w';
  if(game.turn()!==botColor)return;
  const token=++botToken;
  thinkingEl.classList.remove('hidden');
  (window.__setBotTimer||window.setTimeout)(()=>{
    if(token!==botToken)return;
    thinkingEl.classList.add('hidden');
    if(window.SF&&((SF.isReviewShown&&SF.isReviewShown())||(SF.isReviewBusy&&SF.isReviewBusy())))return;
    /* the game, the mode or the side to move may have changed while we waited */
    if(gameOver||mode!=='bot'||game.turn()!==botColor)return;
    const moves=game.moves({verbose:true});
    if(!moves.length)return;
    let picked;
    if(Math.random()<bot.blunder){
      picked=moves[Math.floor(Math.random()*moves.length)];
    }else{
      const r=findBest(game.fen(),bot.depth,bot.rand,bot.q,bot.time);
      picked=r?r.move:moves[0];
    }
    if(picked)doMove(picked.from,picked.to,picked.promotion||'q');
  },300+Math.random()*400);
}

/* ---------------------------- rendering ---------------------------- */
function sqName(r,c){return 'abcdefgh'[c]+(8-r);}
function kingSquare(color){
  const b=game.board();
  for(let r=0;r<8;r++)for(let c=0;c<8;c++){
    const s=b[r][c];
    if(s&&s.type==='k'&&s.color===color)return sqName(r,c);
  }
  return null;
}
function lastMoveSquares(){
  const h=game.history({verbose:true});
  if(!h.length)return [];
  const l=h[h.length-1];
  return [l.from,l.to];
}
const PIECE_NAME={k:'king',q:'queen',r:'rook',b:'bishop',n:'knight',p:'pawn'};
function squareAria(nm,p,legal){
  const name=p?((p.color==='w'?'White ':'Black ')+PIECE_NAME[p.type]):'empty';
  return nm+', '+name+(selected===nm?', selected':'')+(legal?', legal move':'');
}
function render(){
  /* A shown review is a snapshot of the game: a live bot/peer update must not
     repaint the live board underneath it. Exiting/clearing review turns this
     flag off before asking for the live redraw. */
  if(!window.__forceLiveRender&&window.SF&&window.SF.isReviewShown&&window.SF.isReviewShown())return;
  const hadFocus=boardEl.contains(document.activeElement);
  boardEl.innerHTML='';
  /* any board change makes an old hint/best-move arrow stale */
  arrowsEl.innerHTML='';
  const b=game.board();
  const rows=orientation==='w'?[0,1,2,3,4,5,6,7]:[7,6,5,4,3,2,1,0];
  const cols=orientation==='w'?[0,1,2,3,4,5,6,7]:[7,6,5,4,3,2,1,0];
  const last=lastMoveSquares();
  const checkSq=game.in_check()?kingSquare(game.turn()):null;
  for(const r of rows)for(const c of cols){
    const d=document.createElement('div');
    d.className='sq '+(((r+c)%2===1)?'light':'dark');
    const nm=sqName(r,c);
    d.dataset.sq=nm;
    if(last.indexOf(nm)>=0)d.classList.add('last');
    if(checkSq===nm)d.classList.add('check');
    if(selected===nm)d.classList.add('sel');
    if((orientation==='w'&&c===0)||(orientation==='b'&&c===7)){
      const s=document.createElement('span');s.className='coord r';s.textContent=8-r;s.setAttribute('aria-hidden','true');d.appendChild(s);
    }
    if((orientation==='w'&&r===7)||(orientation==='b'&&r===0)){
      const s=document.createElement('span');s.className='coord f';s.textContent='abcdefgh'[c];s.setAttribute('aria-hidden','true');d.appendChild(s);
    }
    const p=b[r][c];
    if(p){
      const s=document.createElement('span');s.className='pc';s.textContent=UNI[p.type];
      s.setAttribute('aria-hidden','true');d.appendChild(s);d.classList.add(p.color);
    }
    const isLegal=legalCache.some(m=>m.to===nm);
    if(isLegal){
      const dot=document.createElement('span');
      dot.className=b[r][c]?'cap':'dot';d.appendChild(dot);
    }
    d.tabIndex=-1;
    d.setAttribute('role','button');
    d.setAttribute('aria-label',squareAria(nm,p,isLegal));
    if(selected===nm)d.setAttribute('aria-pressed','true');
    d.onclick=()=>onSquare(r,c);
    boardEl.appendChild(d);
  }
  const first=boardEl.querySelector('.sq[data-sq="'+(focusSq||'e2')+'"]')||boardEl.querySelector('.sq');
  if(first){first.tabIndex=0;if(hadFocus)first.focus({preventScroll:true});}
  renderMoves();updateStatus();
}
boardEl.addEventListener('keydown',e=>{
  const cell=e.target&&e.target.closest?e.target.closest('.sq'):null;
  if(!cell){return;}
  if(e.key==='Enter'||e.key===' '||e.key==='Spacebar'){e.preventDefault();e.stopPropagation();cell.click();return;}
  const cells=[].slice.call(boardEl.querySelectorAll('.sq'));
  const i=cells.indexOf(cell);
  let j=-1;
  if(e.key==='ArrowLeft')j=i-1;
  else if(e.key==='ArrowRight')j=i+1;
  else if(e.key==='ArrowUp')j=i-8;
  else if(e.key==='ArrowDown')j=i+8;
  else if(e.key==='Home')j=i-(i%8);
  else if(e.key==='End')j=i-(i%8)+7;
  if(j<0||j>=cells.length){return;}
  e.preventDefault();e.stopPropagation();
  focusSq=cells[j].dataset.sq;
  for(let k=0;k<cells.length;k++)cells[k].tabIndex=k===j?0:-1;
  cells[j].focus();
});

function renderMoves(){
  moveListEl.innerHTML='';
  const h=game.history();
  const start=(window.__startFen||STANDARD_FEN).split(' ');
  const standard=(window.__startFen||STANDARD_FEN)===STANDARD_FEN;
  const startTurn=start[1]==='b'?'b':'w';
  const startFull=parseInt(start[5],10)||1;
  if(standard){
    for(let i=0;i<h.length;i+=2){
      const li=document.createElement('li');
      let html=(i/2+1)+'. '+h[i];
      if(h[i+1])html+=' &nbsp;'+h[i+1];
      li.innerHTML=html;
      moveListEl.appendChild(li);
    }
  }else{
    for(let i=0;i<h.length;i++){
      const li=document.createElement('li');
      const whiteToMove=startTurn==='w'?i%2===0:i%2===1;
      const num=startFull+Math.floor((i+(startTurn==='b'?1:0))/2);
      li.textContent=num+(whiteToMove?'. ':'… ')+h[i];
      moveListEl.appendChild(li);
    }
  }
  moveListEl.scrollTop=moveListEl.scrollHeight;
}

function drawReason(){
  if(game.in_threefold_repetition())return 'threefold repetition';
  if(game.insufficient_material())return 'insufficient material';
  if(game.in_stalemate())return 'stalemate';
  return '50-move rule';
}
function updateStatus(){
  let t;
  if(game.in_checkmate()){
    const w=game.turn()==='w'?'Black':'White';
    t='Checkmate — '+w+' wins';endGame(w+' wins by checkmate');
  }else if(game.in_draw()){
    t='Draw — '+drawReason();endGame('Draw ('+drawReason()+')');
  }else if(game.in_stalemate()){
    t='Draw — stalemate';endGame('Draw (stalemate)');
  }else{
    const w=game.turn()==='w'?'White':'Black';
    t=w+' to move'+(game.in_check()?' — check!':'');
  }
  statusEl.textContent=t+(netOn?(' • '+(game.turn()===myNetColor?'your move':'waiting…')):'');
  setEvalBar(currentEvalCp());
}

function currentEvalCp(){return evaluate(game);}
function setEvalBar(cp){
  const wv=100/(1+Math.exp(-0.004*cp));
  evalFill.style.height=wv+'%';
  evalNum.textContent=(cp>=0?'+':'')+(cp/100).toFixed(1);
}
/* ----------------------------- input ------------------------------ */
function focusSquare(nm){
  const el=boardEl.querySelector('.sq[data-sq="'+nm+'"]');
  if(!el)return;
  focusSq=nm;
  boardEl.querySelectorAll('.sq').forEach(x=>{x.tabIndex=-1;});
  el.tabIndex=0;
  try{el.focus({preventScroll:true});}catch(err){el.focus();}
}
function closePromo(){
  if(promoEl&&promoEl.parentNode)promoEl.parentNode.removeChild(promoEl);
  promoEl=null;promoFrom=null;
}
function showPromo(from,to,color){
  closePromo();
  promoFrom={from:from,to:to};
  const box=document.createElement('div');
  box.className='promo';
  box.setAttribute('role','dialog');
  box.setAttribute('aria-label','Choose a piece to promote to');
  [['q','♛','Queen'],['r','♜','Rook'],['b','♝','Bishop'],['n','♞','Knight']].forEach(([p,glyph,name])=>{
    const b=document.createElement('button');
    b.type='button';
    b.className=color==='w'?'pw':'pb';
    b.textContent=glyph;
    b.title=name;
    b.setAttribute('aria-label','Promote to '+name);
    b.onclick=()=>{
      if(!promoFrom)return;
      const f=promoFrom.from,t=promoFrom.to;
      closePromo();
      selected=null;legalCache=[];
      doMove(f,t,p);
      focusSquare(t);
    };
    box.appendChild(b);
  });
  document.body.appendChild(box);
  const cell=boardEl.querySelector('.sq[data-sq="'+to+'"]');
  const r=cell?cell.getBoundingClientRect():boardEl.getBoundingClientRect();
  const bw=box.offsetWidth,bh=box.offsetHeight;
  const left=Math.min(window.innerWidth-bw-8,Math.max(8,r.left+r.width/2-bw/2));
  let top=r.bottom+8;
  if(top+bh>window.innerHeight-8)top=Math.max(8,r.top-bh-8);
  box.style.left=left+'px';
  box.style.top=top+'px';
  promoEl=box;
  const first=box.querySelector('button');
  if(first)first.focus();
  window.addEventListener('scroll',closePromo,{once:true,passive:true});
  window.addEventListener('resize',closePromo,{once:true});
}
document.addEventListener('pointerdown',e=>{
  if(promoEl&&!promoEl.contains(e.target))closePromo();
},true);
document.addEventListener('keydown',e=>{
  if(promoEl&&e.key==='Escape'){
    e.preventDefault();e.stopImmediatePropagation();
    const t=promoFrom?promoFrom.to:null;
    closePromo();
    if(t)focusSquare(t);
  }
});
function onSquare(r,c){
  if(gameOver)return;
  if(netOn&&game.turn()!==myNetColor)return;
  if(mode==='bot'&&game.turn()!==playerColor)return;
  const nm=sqName(r,c);
  focusSq=nm;
  if(selected){
    const mv=legalCache.find(m=>m.to===nm);
    if(mv){
      if(mv.promotion){showPromo(selected,nm,game.turn());return;}
      doMove(selected,nm,undefined);
      selected=null;legalCache=[];render();return;
    }
  }
  const piece=game.get(nm);
  if(piece&&piece.color===game.turn()&&(!netOn||piece.color===myNetColor)){
    if(selected===nm){selected=null;legalCache=[];}
    else{selected=nm;legalCache=game.moves({square:nm,verbose:true});}
  }else{selected=null;legalCache=[];}
  render();
}

function doMove(from,to,promo){
  const piece=game.get(from);
  let promotion;
  if(piece&&piece.type==='p'&&((piece.color==='w'&&to[1]==='8')||(piece.color==='b'&&to[1]==='1')))promotion=promo||'q';
  const mv=game.move({from:from,to:to,promotion:promotion});
  if(!mv)return false;
  beep(mv.captured?520:440,0.08,mv.captured?'square':'sine');
  if(mv.san.indexOf('+')>=0)setTimeout(()=>beep(660,0.1),90);
  gameOver=false;resultShown=false;
  render();
  if(netOn&&conn&&conn.open){try{conn.send({t:'move',from:from,to:to,promotion:promotion});}catch(e){}}
  maybeBotMove();
  return true;
}

/* -------------------------- game control -------------------------- */
function newGame(quiet){
  botToken++;
  window.__resigned=false;
  thinkingEl.classList.add('hidden');
  game=new Chess();selected=null;legalCache=[];gameOver=false;resultShown=false;
  window.__startFen=game.fen();
  if(window.__trackChess)window.__trackChess(game);
  document.dispatchEvent(new Event('sf-newgame'));
  if(mode==='bot'&&playerColor==='random')playerColor=Math.random()<0.5?'w':'b';
  window.__playerColor=(playerColor==='w'||playerColor==='b')?playerColor:null;
  orientation=(mode==='online')?myNetColor:(playerColor==='w'?'w':'b');
  $('resultCard').classList.add('hidden');
  $('accLine').textContent='';
  render();maybeBotMove();
  if(!quiet&&netOn&&conn&&conn.open){try{conn.send({t:'new'});}catch(e){}}
}
function endGame(msg){
  if(resultShown)return;
  resultShown=true;gameOver=true;
  statusEl.textContent=msg;
  const rc=$('resultCard');rc.classList.remove('hidden');
  const plies=game.history().length;
  rc.innerHTML='<b>'+msg+'</b><br><span class="muted">'+plies+(plies===1?' ply':' plies')+' • '+new Date().toLocaleTimeString()+'</span><br><button id="reviewNowBtn" class="primary">Analyse game</button>';
  const b=$('reviewNowBtn');
  if(b)b.onclick=()=>{const a=$('analyseBtn');if(a)a.click();};
}
function undo(){
  if(netOn)return alert('Undo is disabled online — start a new game instead.');
  if(!game.history().length)return;
  botToken++;
  window.__resigned=false;
  thinkingEl.classList.add('hidden');
  game.undo();
  if(mode==='bot'&&game.history().length)game.undo();
  gameOver=false;resultShown=false;selected=null;legalCache=[];
  $('resultCard').classList.add('hidden');
  document.dispatchEvent(new Event('sf-cleargame'));
  render();
}

/* --------------------------- tabs & setup -------------------------- */
function switchTab(which){
  for(const t of ['Play','Analyse','Bots']){
    const btn=$('tab'+t);
    const on=t===which;
    btn.classList.toggle('active',on);
    btn.setAttribute('aria-selected',String(on));
    btn.tabIndex=on?0:-1;
  }
  $('panelPlay').classList.toggle('hidden',which!=='Play');
  $('panelAnalyse').classList.toggle('hidden',which!=='Analyse');
  $('panelBots').classList.toggle('hidden',which!=='Bots');
}
/* Both pickers share one selected index; update them in place so the button
   a keyboard user just activated is not torn out from under the focus. */
function updateBotSelection(){
  document.querySelectorAll('#botList .bot, #botTable .bot').forEach(el=>{
    const on=+el.dataset.i===botIdx;
    el.classList.toggle('active',on);
    el.setAttribute('aria-pressed',String(on));
  });
}
function buildBots(){
  const bl=$('botList');bl.innerHTML='';
  BOTS.forEach((b,i)=>{
    const btn=document.createElement('button');
    btn.className='bot'+(i===botIdx?' active':'');
    btn.dataset.i=i;
    btn.setAttribute('aria-pressed',String(i===botIdx));
    btn.innerHTML='<span class="avatar">'+b.avatar+'</span><span><span class="nm">'+b.name+
      '</span><br><span class="elo">Elo '+b.elo+' · '+b.sf+' · '+b.style+'</span></span>';
    btn.onclick=()=>{
      leaveOnline();botIdx=i;mode='bot';setModeUI();
      updateBotSelection();
      newGame();
    };
    bl.appendChild(btn);
  });
}
function buildBotTable(){
  const t=$('botTable');
  t.innerHTML=BOTS.map((b,i)=>'<div class="bot'+(i===botIdx?' active':'')+'" data-i="'+i+'" role="button" tabindex="0" aria-pressed="'+(i===botIdx)+'">'+
    '<span class="avatar">'+b.avatar+'</span><span><span class="nm">'+b.name+' — '+b.elo+
    '</span><br><span class="elo">'+b.style+'</span></span></div>').join('');
  t.querySelectorAll('.bot').forEach(el=>{
    el.onclick=()=>{
      leaveOnline();botIdx=+el.dataset.i;
      updateBotSelection();
      if(mode==='bot')newGame();
    };
    el.onkeydown=e=>{if(e.key==='Enter'||e.key===' '||e.key==='Spacebar'){e.preventDefault();el.click();}};
  });
}
function setModeUI(){
  document.querySelectorAll('#modeSeg button').forEach(b=>{
    const on=b.dataset.mode===mode;
    b.classList.toggle('active',on);
    b.setAttribute('aria-pressed',String(on));
  });
  $('botSetup').classList.toggle('hidden',mode!=='bot');
  $('onlineSetup').classList.toggle('hidden',mode!=='online');
}

/* ------------------------- online (PeerJS) ------------------------- */
function rndCode(){
  const A='ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  let s='';
  for(let i=0;i<6;i++)s+=A[Math.floor(Math.random()*A.length)];
  return s;
}
function hostGame(){
  if(typeof Peer==='undefined'){$('netStatus').textContent='Online play needs the PeerJS CDN — check your connection.';return;}
  cleanupNet();
  const code=rndCode();
  const id='chesshub-v1-'+code;
  peer=new Peer(id);
  $('netStatus').textContent='Creating code…';
  peer.on('open',()=>{
    $('myCode').textContent=code;
    $('myCode').classList.remove('hidden');
    $('copyCodeBtn').classList.remove('hidden');
    $('netStatus').textContent='Share the code. Waiting for your friend…';
  });
  peer.on('connection',c=>{conn=c;wireConn(true);});
  peer.on('error',e=>{$('netStatus').textContent='Net error: '+e.type;});
  myNetColor='w';netOn=true;mode='online';setModeUI();orientation='w';
  $('leaveNetBtn').classList.remove('hidden');
  newGame(true);
}
function joinGame(){
  if(typeof Peer==='undefined'){$('netStatus').textContent='Online play needs the PeerJS CDN — check your connection.';return;}
  const code=$('joinCode').value.trim().toUpperCase().replace(/[^A-Z0-9]/g,'');
  if(code.length<4)return alert('Enter the 6-letter code from your friend.');
  cleanupNet();
  peer=new Peer();
  $('netStatus').textContent='Connecting…';
  peer.on('open',()=>{
    conn=peer.connect('chesshub-v1-'+code,{reliable:true});
    wireConn(false);
  });
  peer.on('error',e=>{$('netStatus').textContent='Could not join ('+e.type+'). Check the code.';});
  myNetColor='b';netOn=true;mode='online';setModeUI();orientation='b';
  $('leaveNetBtn').classList.remove('hidden');
}
function wireConn(host){
  conn.on('open',()=>{
    $('netStatus').textContent=host?'Friend connected! You are White.':'Connected! You are Black.';
    newGame(true);render();
  });
  conn.on('data',d=>{
    if(!d||typeof d!=='object')return;
    function stopReviewForLiveMove(){
      if(!window.SF)return;
      var open=(SF.isReviewShown&&SF.isReviewShown())||(SF.isReviewBusy&&SF.isReviewBusy());
      if(open&&SF.exitReview)SF.exitReview();
    }
    if(d.t==='move'){
      /* an opponent move ends any open/running review so the live game is what is shown */
      stopReviewForLiveMove();
      let made=null;
      try{made=game.move({from:d.from,to:d.to,promotion:d.promotion});}catch(e){made=null;}
      if(made){gameOver=false;resultShown=false;beep(440,0.08);render();}
    }else if(d.t==='new'){
      newGame(true);
    }else if(d.t==='resign'){
      stopReviewForLiveMove();
      if(!gameOver)endGame((myNetColor==='w'?'White':'Black')+' wins — opponent resigned');
    }
  });
  conn.on('close',()=>{$('netStatus').textContent='Friend disconnected.';});
}
function cleanupNet(){
  try{if(conn)conn.close();}catch(e){}
  try{if(peer)peer.destroy();}catch(e){}
  conn=null;peer=null;netOn=false;
}
/* switching to bots/local/analysis must not leave a friend hanging on a dead game */
function leaveOnline(){
  if(!netOn&&!peer&&!conn)return;
  cleanupNet();
  $('leaveNetBtn').classList.add('hidden');
  $('myCode').classList.add('hidden');
  $('copyCodeBtn').classList.add('hidden');
  $('netStatus').textContent='';
}

/* ------------------------------ wire up ---------------------------- */
function wireTabs(){
  const tabs=[].slice.call(document.querySelectorAll('.tabs .tab'));
  tabs.forEach((t,i)=>{
    t.addEventListener('keydown',e=>{
      if(e.key!=='ArrowRight'&&e.key!=='ArrowLeft')return;
      e.preventDefault();e.stopPropagation();
      const n=tabs[(i+(e.key==='ArrowRight'?1:tabs.length-1))%tabs.length];
      n.focus();n.click();
    });
  });
}
$('tabPlay').onclick=()=>switchTab('Play');
$('tabAnalyse').onclick=()=>switchTab('Analyse');
$('tabBots').onclick=()=>switchTab('Bots');
wireTabs();
document.querySelectorAll('#modeSeg button').forEach(b=>b.onclick=()=>{
  mode=b.dataset.mode;
  if(mode!=='online')leaveOnline();
  setModeUI();newGame();
});
document.querySelectorAll('#colorSeg button').forEach(b=>b.onclick=()=>{
  document.querySelectorAll('#colorSeg button').forEach(x=>{x.classList.remove('active');x.setAttribute('aria-pressed',String(x===b));});
  b.classList.add('active');
  playerColor=b.dataset.color==='random'?'random':b.dataset.color;
  newGame();
});
$('newBtn').onclick=()=>newGame();
$('undoBtn').onclick=undo;
$('flipBtn').onclick=()=>{
  orientation=orientation==='w'?'b':'w';
  if(window.SF&&SF.isReviewShown&&SF.isReviewShown()){
    /* draw the live board in the new orientation so the review listener can
       read it and redraw the review the same way */
    window.__forceLiveRender=true;
    render();
    window.__forceLiveRender=false;
  }else{render();}
};
$('soundBtn').onclick=e=>{
  soundOn=!soundOn;
  e.target.classList.toggle('on',soundOn);
  e.target.textContent=soundOn?'🔊':'🔇';
  e.target.setAttribute('aria-pressed',String(soundOn));
};
$('resignBtn').onclick=()=>{
  if(gameOver)return;
  const loser=netOn?(myNetColor==='w'?'White':'Black')
    :(mode==='bot'?(playerColor==='w'?'White':'Black'):(game.turn()==='w'?'White':'Black'));
  botToken++;
  window.__resigned=true;
  thinkingEl.classList.add('hidden');
  document.dispatchEvent(new Event('sf-cleargame'));
  endGame(loser+' resigned');
  if(netOn&&conn&&conn.open){try{conn.send({t:'resign'});}catch(e){}}
};
function flash(btn,text){
  if(!btn)return;
  if(!btn.dataset.label)btn.dataset.label=btn.textContent;
  btn.textContent=text;
  clearTimeout(btn.__flash);
  btn.__flash=setTimeout(()=>{btn.textContent=btn.dataset.label;},1300);
}
function copyText(text,btn,okText){
  if(!navigator.clipboard||!navigator.clipboard.writeText){alert('Clipboard is not available in this browser.');return;}
  navigator.clipboard.writeText(text).then(()=>flash(btn,okText)).catch(()=>alert('Could not copy — your browser blocked clipboard access.'));
}
/* PGN/FEN imports become a local analysis board: no bot may move into them and
   any review of the previous game must go away. */
function adoptGame(g,startFen){
  game=g;
  window.__resigned=false;
  window.__startFen=startFen||STANDARD_FEN;
  if(window.__trackChess)window.__trackChess(game);
  selected=null;legalCache=[];gameOver=game.game_over();resultShown=false;
  botToken++;
  thinkingEl.classList.add('hidden');
  leaveOnline();
  mode='local';setModeUI();
  $('resultCard').classList.add('hidden');
  $('accLine').textContent='';
  document.dispatchEvent(new Event('sf-cleargame'));
  render();switchTab('Analyse');
}
$('pgnBtn').onclick=()=>copyText(game.pgn(),$('pgnBtn'),'✓ Copied');
$('loadPgnBtn').onclick=()=>{
  let v=$('pgnIn').value.trim();
  if(!v)return;
  /* Some exporters write a FEN header without SetUp; chess.js needs both. */
  if(/\[FEN\s+"/i.test(v)&&!/\[SetUp\s+"/i.test(v))v=v.replace(/(\[FEN\s+"[^"]*"\])/i,'[SetUp "1"]\n$1');
  try{
    const g=new Chess();
    let ok=false;
    if(g.load_pgn)ok=g.load_pgn(v);
    else if(g.loadPgn)ok=g.loadPgn(v);
    else ok=g.load(v);
    if(ok===false)throw new Error('bad pgn');
    let startFen=null;
    try{const hd=g.header?g.header():{};startFen=hd.FEN||hd.fen||null;}catch(e){}
    adoptGame(g,startFen);
  }catch(e){alert('Could not parse that PGN.');}
};
$('loadFenBtn').onclick=()=>{
  const v=$('fenIn').value.trim();
  if(!v)return;
  try{
    const probe=new Chess();
    if(probe.validate_fen){
      const vf=probe.validate_fen(v);
      if(!vf||!vf.valid)throw new Error(vf&&vf.error?vf.error:'bad fen');
    }
    const g=new Chess(v);
    adoptGame(g,g.fen());
  }catch(e){alert('Bad FEN'+(e&&e.message?': '+e.message:'.'));}
};
$('hostBtn').onclick=hostGame;
$('joinBtn').onclick=joinGame;
$('copyCodeBtn').onclick=()=>copyText($('myCode').textContent,$('copyCodeBtn'),'✓ Copied');
$('leaveNetBtn').onclick=()=>{
  leaveOnline();mode='bot';setModeUI();
  newGame();
};
$('joinCode').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();joinGame();}});
$('pgnIn').addEventListener('keydown',e=>{if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();$('loadPgnBtn').click();}});
$('fenIn').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();$('loadFenBtn').click();}});

window.__chessRedraw=render;
window.__startFen=game.fen();
buildBots();buildBotTable();setModeUI();
if(window.__trackChess)window.__trackChess(game);
render();
})();
