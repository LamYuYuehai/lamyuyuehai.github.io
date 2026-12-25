# Corresponding source for bundled LAMMPS WebAssembly

Binary: npm lammps.js 1.6.2, default serial / MOLECULE variant.
Binary SHA256: 1ea523c8b6417ba12f20f845d5d42013d897384eb422eb82c70581565fd2eac4
Actual engine reports: LAMMPS 30 Sep 2026 - Update 1.

Upstream browser bindings/build scripts revision: c6e5499716c87ba688d60e9b90edbc49d5fb748c
https://github.com/andeplane/lammps.js/tree/c6e5499716c87ba688d60e9b90edbc49d5fb748c
LAMMPS stable_30Sep2026_update1 revision: 17ea1b9effad496ec60d0f079e8b0aaa4c5b6d89
https://github.com/lammps/lammps/tree/17ea1b9effad496ec60d0f079e8b0aaa4c5b6d89

This archive includes the complete browser-wrapper source repository (including
all build scripts, custom C++ sources and patches) plus ALL LAMMPS src/, lib/,
cmake/ and root license/readme/build metadata from the pinned commit. LAMMPS
documentation, examples, benchmarks, test data, potential parameter datasets,
Fortran/Python interfaces and unrelated auxiliary tools are omitted because
they are not compilation inputs for the shipped serial MOLECULE build.
Emscripten and standard build tools are not included; their exact required
version is recorded in lammps.js/emsdk_manifest.txt.

Rebuild on Linux/macOS with CMake, Node and the recorded Emscripten version:
1. Install/activate Emscripten version from lammps.js/emsdk_manifest.txt.
2. Move the lammps/ directory to lammps.js/cpp/lammps/ (or copy it there).
3. cd lammps.js; export EMSDK_PATH=/path/to/emsdk
4. export PACKAGES=MOLECULE KOKKOS=0 SINGLE_FILE=1
5. python3 cpp/build.py
The output is dist/cpp/lammps.js (an ES module with embedded WebAssembly).
See lammps.js/README.md, cpp/build.py, LAMMPS-patches.md and .github/workflows/
for the original complete build/test commands. No modifications were made to
the upstream binary or these corresponding sources.

Licensing: the supplied LICENSE and LAMMPS LICENSE are GNU GPL version 2.
The npm registry's MIT metadata must not override the actual license text.
The browser integration lammps-worker.js is also supplied in the application
source under GPL-2.0. Each source file retains upstream notices and licenses.

Additional paper-calibration integration: integration/reproduction-worker.js runs the actual LAMMPS slab transport kernel; integration/reproduction-model.py and reproduction-data retain the calibrated boundary model, source data and actual kernel records. These are new application integration sources, not an upstream LAMMPS paper or a validated electrolyte force field. The upstream engine binary is unchanged.

Independent multi-metal calculation: integration/deposition-model.js, deposition-ui.js/css, deposition-materials.json and DEPOSITION-MATERIALS.md provide the specified-composition Faraday calculator and material references. This calculator uses ordinary browser JavaScript and is not an extension of the LAMMPS force field.

Effective reaction-transport browser model: integration/codeposition-model.js and codeposition-ui.js/css implement the JavaScript current-balance, experimental-charge and restricted Ag-platform models. CODEPOSITION-MODEL.md states their equations and limits. This is independent browser application code; the LAMMPS binary and its force fields are unchanged.

Shared trilingual presentation interface: integration/i18n.js and i18n-*.js provide English, Japanese and Chinese through the existing language selector and shared preferences. The included UI sources redraw presentation without changing scientific inputs, results or running worker tasks. LOCALIZATION.md documents the interface. The LAMMPS engine binary is unchanged.
