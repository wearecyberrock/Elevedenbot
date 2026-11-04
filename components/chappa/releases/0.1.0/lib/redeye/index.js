'use strict';
// God's Red Eye: fuses OSINT findings (Super OSINT / Nose) with God's Eye View's map data and formats.
// God's Eye View is by Bilawal Sidhu (MIT), vendored at "ElevEden Platform/gods-eye-view". See CREDITS.md.
const { fuse, DEFAULTS } = require('./fusion');
const { createDatasets } = require('./datasets');
const { parseExif, exifToFragment } = require('./exif');
const godseye = require('./godseye');
const exporters = require('./export');
const credits = require('./credits');

const VERSION = '0.1.0';

module.exports = { VERSION, fuse, DEFAULTS, createDatasets, parseExif, exifToFragment, godseye, exporters, credits };
