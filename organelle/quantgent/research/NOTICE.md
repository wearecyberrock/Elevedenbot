# Third-party notices

The strategy descriptions in `dbot_strategies.py` and the facts in `reports/BOTS_REPORT.md` were derived by
reading Deriv Bot XML files in the repositories below. The files were parsed as data and never run. No file
or code from them is included here; each entry rule was rewritten from scratch.

* **wearecyberrock/Deriv-Bots-XML** (commit 1c669486de476dca094ef837653177f3f06af439)
  MIT License, Copyright (c) 2023 Lewisluseka

* **wearecyberrock/DDBOt** (commit 22f207c1508d771692163fbdf7cd39673f594af3)
  MIT License, Copyright (c) 2024 deriv.com

  For both MIT-licensed repositories:

  > Permission is hereby granted, free of charge, to any person obtaining a copy of this software and
  > associated documentation files (the "Software"), to deal in the Software without restriction, including
  > without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
  > copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the
  > following conditions:
  >
  > The above copyright notice and this permission notice shall be included in all copies or substantial
  > portions of the Software.
  >
  > THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT
  > LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO
  > EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER
  > IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR
  > THE USE OR OTHER DEALINGS IN THE SOFTWARE.

* **wearecyberrock/Free-Dbots** (commit 93cc4f0f0f9dc5b2a604bc2351e9d91b75712c50)
  No licence file, so all rights are reserved by the authors. Only behaviour (market, contract type, the idea
  of an entry condition, the stake rule) is described; nothing from the files is reproduced.

Market data in `data/` comes from Deriv's public API (candles, ticks and contract proposals, no login).
