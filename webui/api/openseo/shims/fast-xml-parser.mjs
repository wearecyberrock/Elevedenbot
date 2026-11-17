// fast-xml-parser's XMLParser, as far as OpenSEO's robots.ts uses it: `new XMLParser({ ignoreAttributes: true,
// removeNSPrefix: true, parseTagValue: false }).parse(text)` to read a sitemap's <loc> and <lastmod> values.
// The original is MIT (NaturalIntelligence/fast-xml-parser) but brings six more packages; this stand-in gets the same
// shape from Python's own XML parser (dom.py): the root tag, child tags by name without their namespace prefix, a list
// where a tag repeats, text trimmed and left as text. A document dom.py can't read throws, as the original does.
import { readWithPython } from './python.mjs';

export class XMLParser {
  constructor(options = {}) {
    this.options = options;
  }

  parse(text) {
    return readWithPython('xml', text);
  }
}
