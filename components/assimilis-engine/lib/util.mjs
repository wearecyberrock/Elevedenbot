// Licence policy for the engine (from V1's ANANSI util.mjs; only what the engine uses).
// "separate" licences are fine when Assimilis only runs the thing as its own program.
export const LICENSES = {
  allow: ['MIT', 'MIT-0', 'Apache-2.0', 'BSD-2-Clause', 'BSD-3-Clause', 'ISC', '0BSD', 'Unlicense', 'CC0-1.0', 'Zlib', 'Python-2.0', 'CC-BY-4.0'],
  separate: ['MPL-2.0', 'LGPL-2.1', 'LGPL-3.0', 'GPL-2.0', 'GPL-3.0'],
  review: ['AGPL-3.0', 'EPL-2.0', 'CC-BY-SA-4.0'],
};

export function loadConfig() {
  return { licenses: { ...LICENSES } };
}
