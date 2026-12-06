import { test } from "node:test";
import assert from "node:assert/strict";
import { readRecords, writeRecord, type StorageAccess } from "../src/lib/localStorageStore";
import { BASE_PATH, publicAsset, storageKey } from "../src/lib/sitePaths";

type Record = {id: string; createdAt: string; pgn: string};
const valid = (r: unknown): r is Record => !!r && typeof r === "object" && ["id", "createdAt", "pgn"].every(k => typeof (r as any)[k] === "string");
const one = {id:"a",createdAt:"2026-12-06T00:00:00Z",pgn:"one"};
const two = {id:"b",createdAt:"2026-12-07T00:00:00Z",pgn:"two"};
function memory() { const m = new Map<string,string>(); return {getItem:(k:string)=>m.get(k)??null,setItem:(k:string,v:string)=>{m.set(k,v);}}; }
test("history is empty on a fresh browser", () => assert.deepEqual(readRecords(memory(), "games", valid), []));
test("finished records persist and sort newest first", () => { const s=memory(); writeRecord(s,"games",one,valid); writeRecord(s,"games",two,valid); assert.deepEqual(readRecords(s,"games",valid), [two,one]); });
test("retrying an identical id does not duplicate or overwrite", () => { const s=memory(); writeRecord(s,"games",one,valid); assert.deepEqual(writeRecord(s,"games",{...one,pgn:"other"},valid),one); assert.deepEqual(readRecords(s,"games",valid),[one]); });
test("malformed existing history is preserved", () => { const s=memory(); s.setItem("games","{bad json"); assert.throws(()=>writeRecord(s,"games",one,valid),/cannot be read/); assert.equal(s.getItem("games"),"{bad json"); });
test("unexpected record shape is rejected", () => { const s=memory(); s.setItem("games",JSON.stringify([{id:"a"}])); assert.throws(()=>readRecords(s,"games",valid),/invalid format/); });
test("quota failures are surfaced without false success", () => { const s:StorageAccess={getItem:()=>null,setItem:()=>{throw Error("QuotaExceededError")}}; assert.throws(()=>writeRecord(s,"games",one,valid),/full or unavailable/); });
test("storage keys and asset URLs include the configured repo prefix", () => { assert.equal(publicAsset("/engine/a.wasm"),BASE_PATH+"/engine/a.wasm"); assert.equal(publicAsset("/sounds/move.wav"),BASE_PATH+"/sounds/move.wav"); assert.equal(storageKey("games"),`chess-platform:${BASE_PATH||"/"}:games`); assert.throws(()=>publicAsset("//elsewhere")); });
