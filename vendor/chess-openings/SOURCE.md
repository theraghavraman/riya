# Lichess chess-openings

The five `.tsv` files here are an unmodified copy of <https://github.com/lichess-org/chess-openings>
at commit `48a8c0e733facfdc9a3723fe882e51ec28014074` (20 November 2026).

The data set is dedicated to the public domain under CC0 1.0 (see `COPYING.txt`).

`scripts/build-openings.mjs` turns these files into `src/data/openingCatalog.generated.ts`.
It converts the moves to UCI and spells "Defense" and "Center" as "Defence" and "Centre",
matching the rest of Riya. To update the catalogue, replace the `.tsv` files and run
`npm run openings:build`; `npm test` checks that the generated file is up to date.
