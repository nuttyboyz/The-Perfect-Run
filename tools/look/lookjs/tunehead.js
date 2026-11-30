{ const MM = await import("/game-scan/src/meleemoves.js"); const T = window.TUNE || {};
for (const k in T) Object.assign(MM.MOVES[k], T[k]); }
