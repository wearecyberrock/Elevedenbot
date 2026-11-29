# three.js 0.187.0 (MIT) for the Holo 3D Viewer

`holo3d.bundle.min.js` is three.js 0.187.0 (npm `three`) with OrbitControls, GLTFLoader, STLLoader and OBJLoader,
bundled into one ES module, so `assimilis-holo-objects.js` can `import()` it without an import map.

Rebuild:

    npm pack three@0.187.0 && tar -xzf three-0.187.0.tgz && cd package
    printf "export * from './build/three.module.js';\nexport { OrbitControls } from './examples/jsm/controls/OrbitControls.js';\nexport { GLTFLoader } from './examples/jsm/loaders/GLTFLoader.js';\nexport { STLLoader } from './examples/jsm/loaders/STLLoader.js';\nexport { OBJLoader } from './examples/jsm/loaders/OBJLoader.js';\n" > holo3d-entry.js
    npx esbuild@0.25.10 holo3d-entry.js --bundle --format=esm --minify --legal-comments=none --outfile=holo3d.bundle.min.js

`LICENSE` is three.js's licence and must stay with the file.
