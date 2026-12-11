# FBX decoder

ModelDeck loads this offline WASM decoder only for FBX. The Assimp importer and GLB writer come from [AssimpJS 0.0.10](https://github.com/kovacsv/assimpjs/tree/b5dd7726fe10ded63280ee10c91ed54746a82087) and its [Assimp submodule](https://github.com/assimp/assimp/tree/cf7d36376658891c5abb0e9fb4fde8ee45be1db3). The matching licenses are adjacent to the binaries.

The patches use a typed-array copy into WASM, grow the exporter buffer geometrically, keep its capacity in sync when replacing storage, and give animation objects unique internal IDs while retaining display names.

To reproduce the decoder, check out the pinned AssimpJS commit with its Assimp submodule, use Emscripten 3.1.35, and apply each patch in the corresponding repository. Run the following in a shell configured for that SDK.

```powershell
git apply <ModelDeck>/vendor/fbx-decoder/assimpjs.patch
git -C assimp apply <ModelDeck>/vendor/fbx-decoder/assimp.patch
emcmake cmake -B build -G Ninja -DEMSCRIPTEN=1 -DCMAKE_BUILD_TYPE=Release -DASSIMP_BUILD_ALL_IMPORTERS_BY_DEFAULT=OFF -DASSIMP_BUILD_FBX_IMPORTER=ON -DASSIMP_BUILD_GLTF_IMPORTER=ON -DASSIMP_BUILD_ASSJSON_EXPORTER=OFF -DASSIMP_INSTALL=OFF -DASSIMP_WARNINGS_AS_ERRORS=OFF -DASSIMP_BUILD_ZLIB=ON
cmake --build build
```

The glTF importer flag enables the data structures shared by the upstream exporter. Copy `build/Release/assimpjs.js` and `build/Release/assimpjs.wasm` into this directory after checking normal FBX conversion, dense multi-clip conversion and the cache version in [assets.ts](../../src/assets.ts).
