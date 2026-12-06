import { test } from "node:test";
import assert from "node:assert/strict";
import { saveLocalGame, loadLocalGames, LOCAL_GAMES_KEY, type SaveGameInput } from "../src/lib/localGames";
import { buildPgn } from "../src/lib/pgn";
import { BOTS } from "../src/lib/bots";
import { win } from "../src/game/rules";
const outcome = win("b", "resign");
const game: SaveGameInput = {
  clientGameId: "00000000-0000-4000-8000-000000000001", botId:BOTS[0].id, playerColor:"w", result:outcome.result, termination:outcome.termination, timeControl:null,
  pgn:buildPgn(["e4","e5"],{event:"Test",white:"Guest",black:BOTS[0].name,timeControl:"-",outcome}),
};
function memory() { const m = new Map<string,string>(); return {getItem:(k:string)=>m.get(k)??null,setItem:(k:string,v:string)=>{m.set(k,v);}}; }
test("valid PGN is persisted with metadata and can be exported",()=>{ const s=memory(); const r=saveLocalGame(game,s); assert.equal(r.plyCount,2); assert.match(r.pgn,/1\. e4 e5 0-1/); assert.deepEqual(loadLocalGames(s),[r]); assert.equal(saveLocalGame(game,s).id,r.id); assert.equal(loadLocalGames(s).length,1); });
test("invalid result or bot cannot be persisted",()=>{ const s=memory(); assert.throws(()=>saveLocalGame({...game,result:"1-0"},s)); assert.throws(()=>saveLocalGame({...game,botId:"invalid"},s)); assert.equal(s.getItem(LOCAL_GAMES_KEY),null); });
