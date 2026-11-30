/* Loads before app.js: exposes the live Chess game, bot timers and shared constants. */
(function(){
if(!window.Chess){return;}
window.__OrigChess=window.Chess;
/* Only the game the board is showing needs tracking. Analysis helpers create
   throwaway Chess instances; registering those made every engine callback walk
   and re-play a growing list of games. */
window.__chessGames=[];
window.__trackChess=function(g){if(g){window.__chessGames.length=0;window.__chessGames.push(g);}return g;};
/* Only the legacy fallback bot uses these, so cancelling them never touches
   PeerJS, review progress or any other page timer. */
var botTimers=[];
window.__setBotTimer=function(fn,delay){
  var id=window.setTimeout(function(){var i=botTimers.indexOf(id);if(i>=0){botTimers.splice(i,1);}fn();},delay);
  botTimers.push(id);
  return id;
};
window.__clearBotTimers=function(){var i;for(i=0;i<botTimers.length;i++){window.clearTimeout(botTimers[i]);}botTimers=[];};
})();
