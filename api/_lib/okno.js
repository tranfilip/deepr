// Deepr – herní data (data/estimates.js) jsou klasické skripty pro prohlížeč: zapisují do window.KRILLION_*.
// Na serveru musí window existovat dřív, než se data načtou (statické importy se vyhodnocují v pořadí) – proto samostatný modul.
globalThis.window = globalThis.window || {};
