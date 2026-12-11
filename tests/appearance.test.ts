// Themes, tile textures, piece sets, 3D materials, preferences and move animation matching.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { BOARD_THEMES, getBoardTheme, textureCss } from "../src/lib/boardThemes";
import { PIECE_SETS, MATERIALS_3D, pieceSet, material3d } from "../src/components/board/pieceSets";
import { movedPieces } from "../src/components/board/SpatialBoard";
import { pieceFaces } from "../src/spatial/geometry";
import { ACCENTS } from "../src/lib/appTheme";
import { PIECE_SET_IDS, MATERIAL_3D_IDS } from "../src/lib/preferences";

const hex = /^#[0-9a-f]{6}$/i;

test("board themes: unique, valid colours, every texture renders", () => {
  assert.ok(BOARD_THEMES.length >= 18);
  assert.equal(new Set(BOARD_THEMES.map(t => t.id)).size, BOARD_THEMES.length);
  assert.equal(new Set(BOARD_THEMES.map(t => t.name)).size, BOARD_THEMES.length);
  for (const t of BOARD_THEMES) { assert.match(t.light, hex, t.id); assert.match(t.dark, hex, t.id); assert.ok(t.group, t.id); }
  for (const tex of ["wood", "marble", "stone", "linen", "felt"] as const) {
    assert.ok(BOARD_THEMES.some(t => t.texture === tex), `${tex} is used`);
    assert.match(textureCss(tex, true)!, /gradient\(/); assert.notEqual(textureCss(tex, true), textureCss(tex, false));
  }
  assert.equal(textureCss("none", true), undefined); assert.equal(textureCss(undefined, false), undefined);
  assert.equal(getBoardTheme("nope").id, "dusk"); assert.equal(getBoardTheme("walnut").texture, "wood");
});

test("piece sets: every set draws all twelve pieces, ids match the preference list", () => {
  assert.deepEqual(PIECE_SETS.map(s => s.id), [...PIECE_SET_IDS]);
  for (const s of PIECE_SETS) {
    for (const c of ["w", "b"]) for (const k of "PNBRQK") {
      const html = renderToStaticMarkup(createElement("div", null, s.pieces[`${c}${k}`]()));
      assert.match(html, /<svg[^>]*viewBox="0 0 64 64"/, `${s.id} ${c}${k}`);
    }
    assert.notEqual(renderToStaticMarkup(s.pieces.wQ()), renderToStaticMarkup(s.pieces.bQ()), `${s.id}: colours differ`);
    assert.notEqual(renderToStaticMarkup(s.pieces.wQ()), renderToStaticMarkup(s.pieces.wK()), `${s.id}: kinds differ`);
  }
  assert.equal(pieceSet("unknown"), PIECE_SETS[0].pieces);
});

test("3D materials recolour the faceted pieces and stay legible", () => {
  assert.deepEqual(MATERIALS_3D.map(m => m.id), [...MATERIAL_3D_IDS]);
  for (const m of MATERIALS_3D) { assert.match(m.w, hex); assert.match(m.b, hex); }
  const ivory = pieceFaces("q", "w", "low"), wood = pieceFaces("q", "w", "low", material3d("wood").w);
  assert.equal(ivory.length, wood.length); assert.notDeepEqual(ivory.map(f => f.fill), wood.map(f => f.fill));
  assert.equal(material3d("nope").id, "ivory");
  assert.equal(new Set(ACCENTS.map(a => a.id)).size, ACCENTS.length);
});

test("3D animation: moved pieces are matched, including castling, captures and promotion", () => {
  const map = (o: Record<string, string>) => new Map(Object.entries(o));
  assert.deepEqual(movedPieces(map({ e2: "w:p", e7: "b:p" }), map({ e4: "w:p", e7: "b:p" })), [{ from: "e2", to: "e4" }]);
  const castle = movedPieces(map({ e1: "w:k", h1: "w:r", a1: "w:r" }), map({ g1: "w:k", f1: "w:r", a1: "w:r" }));
  assert.deepEqual(castle.sort((a, b) => a.to.localeCompare(b.to)), [{ from: "h1", to: "f1" }, { from: "e1", to: "g1" }]);
  assert.deepEqual(movedPieces(map({ d4: "w:n", e6: "b:p" }), map({ e6: "w:n" })), [{ from: "d4", to: "e6" }], "capture");
  assert.deepEqual(movedPieces(map({ a7: "w:p" }), map({ a8: "w:q" })), [{ from: "a7", to: "a8" }], "promotion glides from the pawn");
  assert.deepEqual(movedPieces(map({ b1: "w:n", g1: "w:n" }), map({ c3: "w:n", g1: "w:n" })), [{ from: "b1", to: "c3" }], "the nearer knight moved");
  assert.deepEqual(movedPieces(map({ e2: "w:p" }), map({ e2: "w:p" })), []);
});
