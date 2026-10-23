// Licence detection and the reuse verdict. Not legal advice: it catches the common cases and sends the rest to the owner.
import fs from 'node:fs';
import path from 'node:path';

// Checked in order: restrictions first, because they are often appended to a permissive licence.
const SIGS = [
  ['Commons-Clause', /Commons Clause/i],
  ['NonCommercial', /non-?commercial (use )?only|CC BY-NC|Creative Commons Attribution-NonCommercial/i],
  ['BUSL-1.1', /Business Source License/i],
  ['SSPL-1.0', /Server Side Public License/i],
  ['Elastic-2.0', /Elastic License/i],
  ['AGPL-3.0', /GNU AFFERO GENERAL PUBLIC LICENSE/i],
  ['LGPL-3.0', /GNU LESSER GENERAL PUBLIC LICENSE[\s\S]{0,300}Version 3/i],
  ['LGPL-2.1', /GNU LESSER GENERAL PUBLIC LICENSE|GNU LIBRARY GENERAL PUBLIC LICENSE/i],
  ['GPL-3.0', /GNU GENERAL PUBLIC LICENSE[\s\S]{0,300}Version 3/i],
  ['GPL-2.0', /GNU GENERAL PUBLIC LICENSE/i],
  ['Apache-2.0', /Apache License[\s\S]{0,200}Version 2\.0/i],
  ['MPL-2.0', /Mozilla Public License[\s\S]{0,80}2\.0/i],
  ['EPL-2.0', /Eclipse Public License[\s\S]{0,80}2\.0/i],
  ['MIT', /Permission is hereby granted, free of charge/i],
  ['BSD-3-Clause', /Redistribution and use in source and binary forms[\s\S]*Neither the name/i],
  ['BSD-2-Clause', /Redistribution and use in source and binary forms/i],
  ['ISC', /Permission to use, copy, modify, and\/or distribute this software for any purpose/i],
  ['Unlicense', /This is free and unencumbered software released into the public domain/i],
  ['CC0-1.0', /CC0 1\.0|Creative Commons Zero/i],
  ['Proprietary', /All rights reserved|proprietary|may not (be )?(copy|copied|distribute|redistribut)/i],
];

// @skill license.normalise: "Apache 2.0", "GPLv3", "GPL-3.0-or-later" and friends -> one SPDX-style id.
export function normSpdx(s) {
  if (!s) return null;
  const t = String(s).trim().replace(/^["'(]|["')]$/g, '');
  const table = [[/^mit$/i, 'MIT'], [/apache/i, 'Apache-2.0'], [/^agpl|affero/i, 'AGPL-3.0'], [/^lgpl.*3|lesser.*3/i, 'LGPL-3.0'], [/^lgpl|lesser/i, 'LGPL-2.1'],
    [/^gpl.*3|gnu general public license v?3/i, 'GPL-3.0'], [/^gpl|gnu general/i, 'GPL-2.0'], [/^bsd.*2/i, 'BSD-2-Clause'], [/^bsd/i, 'BSD-3-Clause'], [/^isc$/i, 'ISC'],
    [/^mpl|mozilla/i, 'MPL-2.0'], [/unlicense/i, 'Unlicense'], [/^cc0/i, 'CC0-1.0'], [/^0bsd$/i, '0BSD'], [/^zlib$/i, 'Zlib'], [/busl|business source/i, 'BUSL-1.1'],
    [/sspl/i, 'SSPL-1.0'], [/elastic/i, 'Elastic-2.0'], [/^unlicensed$|proprietary|see license/i, 'Proprietary'], [/^noassertion$|^other$/i, null]];
  for (const [re, id] of table) if (re.test(t)) return id;
  return t;
}

const LICENSE_FILE = /^(licen[cs]e|copying|unlicense)(\.(md|txt|rst))?$/i;

// @skill license.detect: The licence of a folder: its own LICENSE/COPYING file, else what its metadata says. | uses: license.normalise
export function detectLicense(dir, metaHint) {
  const f = fs.existsSync(dir) ? fs.readdirSync(dir).find((n) => LICENSE_FILE.test(n)) : null;
  if (f) {
    const text = fs.readFileSync(path.join(dir, f), 'utf8');
    for (const [id, re] of SIGS) if (re.test(text)) return { spdx: id, from: f };
    return { spdx: 'Unknown', from: f };
  }
  const n = normSpdx(metaHint);
  return n ? { spdx: n, from: 'metadata' } : { spdx: 'NONE', from: null };
}

// @skill license.verdict: ok / review / block with a plain reason; running a program is not the same as copying its code in.
export function licenseVerdict(spdx, kind, cfg, mine = false) {
  const L = cfg.licenses;
  if (mine) return ['ok', "Owner's own work."];
  if (L.allow.includes(spdx)) return ['ok', 'Permissive: keep its LICENSE file with it and credit the authors.'];
  if (L.separate.includes(spdx)) return ['cli', 'mcp'].includes(kind)
    ? ['ok', `${spdx} is copyleft, but the agent only runs it as a separate program, so your own code is not bound by it. Keep its licence with it.`]
    : ['review', `${spdx} is copyleft: copying it into the agent can bind your work to the same licence. Owner review needed.`];
  if (L.review.includes(spdx)) return ['review', `${spdx} has strong copyleft or share-alike terms. Owner review needed.`];
  if (spdx === 'NONE') return ['block', 'No licence found, which means all rights reserved. Ask the author for permission, or skip it.'];
  if (spdx === 'Unknown') return ['review', 'A licence file exists but was not recognised. Owner must read it.'];
  return ['block', `${spdx} is not an open-source licence that allows free reuse.`];
}
