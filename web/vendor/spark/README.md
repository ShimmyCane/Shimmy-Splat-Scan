# Vendored: Spark (splat renderer) and three.js

- Spark `@sparkjsdev/spark` 2.4.0, MIT. https://sparkjs.dev and https://github.com/sparkjsdev/spark
- three.js `three` 0.187.0, MIT. https://threejs.org
- `spark-bundle.js`: one classic script (IIFE) made from `entry.js` with esbuild (`npx esbuild entry.js --bundle --format=iife --global-name=__msIife --minify --target=es2020 --legal-comments=none`). It is classic, not a module, because Chromium blocks ES module scripts on `file://`.
- The page reads `window.MSVendor` (THREE, OrbitControls, PointerLockControls, SparkRenderer, SplatMesh).
- Licences: `LICENSES/`. No CDN links. No network calls at runtime.
- Built in the sandbox on 2026-12-10. To rebuild, install the same versions and rerun the esbuild line.
