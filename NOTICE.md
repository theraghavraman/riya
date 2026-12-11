# Project licensing and third-party notices

The original application code, custom Riya Meridian pieces, original avatars and other
project artwork are licensed under GNU GPL version 3 only (SPDX: GPL-3.0-only).
The generated WAV sounds are separately dedicated under CC0 1.0; see
https://creativecommons.org/publicdomain/zero/1.0/ and the generation script.
Third-party components retain their own licences and copyright notices. Nothing
in this project changes or removes their upstream attribution requirements.

The browser engine is the separate, unmodified Stockfish.js 19.0.1 lite
WASM program (single-threaded and multi-threaded builds), GPL v3,
communicating over UCI. See
https://github.com/nmrugg/stockfish.js/releases/tag/v19.0.1 and
https://github.com/official-stockfish/Stockfish. The installer preserves its
licence and writes a version-specific source pointer and binary hashes. Before
making the binaries publicly available, verify and make available their complete
corresponding source (including build scripts and the matching neural network).

The About page lists direct libraries; public/credits/dependencies.json lists all
resolved dependencies and their reported licences. At installation, the credits
script collects installed package licence and notice files. Retain required
upstream notices even where they contain names excluded from product branding.

This is a GPL-licensed development source snapshot, not a public deployment.
See SOURCE_PUBLICATION.md for the outstanding source-publication checks.

GitHub Pages CI uses Playwright 1.63.0 for browser acceptance testing only
(Apache-2.0; https://github.com/microsoft/playwright). It is installed outside
the project runtime dependency tree and not bundled in the deployed website.
The original database backend is preserved as non-deployed reference code.

Phase 2 puzzle imports use the public CC0 puzzle data from
https://database.lichess.org/#puzzles. The source name appears only for credit
and download provenance. Development fixtures in fixtures/sample-puzzles.json
were taken from the supplied earlier project archive; they are explicitly
labelled as sample positions with estimated ratings, not a production import.
Generated production shards are CC0 data; the import and application code
remain GPL-3.0-only. No new third-party runtime dependencies were introduced.

## Opening names
The Opening library, opening names and Book moves use the Lichess chess-openings data set
(https://github.com/lichess-org/chess-openings), dedicated to the public domain under CC0 1.0.
The five TSV files are vendored unmodified in vendor/chess-openings with their licence; the
generated src/data/openingCatalog.generated.ts converts the moves to UCI and spells "Defense"
and "Center" as "Defence" and "Centre". The code remains GPL-3.0-only.

## Variant rules
ffish-es6 0.7.10, based on Fairy-Stockfish, GPL v3. The installed WASM and JavaScript files are copied without modification. Complete corresponding source must be published; see SOURCE_PUBLICATION.md. Riya original local search and Duck/Fog rules are covered by the project GPL.

## Phase 5
Riya Onyx is a second original SVG set, licensed with the project under GPL-3.0-only. Original Riya move quality symbols and scoring code, local event tools and study studio are covered by the same application licence. No additional third-party runtime libraries or artwork were introduced.

## Phase 6
The original Spatial Table geometric models, rendered preview, board renderer, linked-board reserve logic and four-seat rules are covered by GPL-3.0-only. The local Bughouse rules use the existing chess.js dependency. Four-Player Chess is an original local house-rule implementation. No new third-party art, fonts, runtime libraries or model assets were introduced.
