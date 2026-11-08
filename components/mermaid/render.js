#!/usr/bin/env node
const fs = require('fs');
const path = require('path');
const { chromium } = require('/opt/assimilis/components/dembrandt/node_modules/playwright-core');

const MERMAID_JS_PATH = path.join(__dirname, 'node_modules/mermaid/dist/mermaid.min.js');

function printUsage() {
  console.log(`
Mermaid CLI Renderer & Validator (Assimilis Organelle)

Usage:
  mermaid-render [options] <diagram-string-or-file>
  mermaid-validate <diagram-string-or-file>

Options:
  -i, --input <file>        Input .mmd or markdown file
  -o, --output <file>       Output file (.svg or .png). If omitted, prints SVG to stdout
  -t, --theme <theme>       Theme: dark, default, neutral, forest, base (default: dark)
  -b, --background <color>  Background color, e.g. transparent, #0f172a (default: #0b0f19)
  -s, --scale <number>      Device scale factor for PNG output (default: 2)
  -v, --validate            Validate syntax without rendering full output
  -h, --help                Show this help message
`);
}

async function main() {
  const args = process.argv.slice(2);
  const isValidateMode = process.argv[1].endsWith('mermaid-validate') || args.includes('-v') || args.includes('--validate');

  if (args.length === 0 || args.includes('-h') || args.includes('--help')) {
    printUsage();
    process.exit(0);
  }

  let inputFile = null;
  let outputFile = null;
  let theme = 'dark';
  let background = '#0b0f19';
  let scale = 2;
  let positionalCode = '';

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '-i' || arg === '--input') {
      inputFile = args[++i];
    } else if (arg === '-o' || arg === '--output') {
      outputFile = args[++i];
    } else if (arg === '-t' || arg === '--theme') {
      theme = args[++i];
    } else if (arg === '-b' || arg === '--background') {
      background = args[++i];
    } else if (arg === '-s' || arg === '--scale') {
      scale = parseFloat(args[++i]) || 2;
    } else if (!arg.startsWith('-')) {
      positionalCode = arg;
    }
  }

  let code = '';
  if (inputFile) {
    if (!fs.existsSync(inputFile)) {
      console.error(`Error: Input file "${inputFile}" does not exist.`);
      process.exit(1);
    }
    code = fs.readFileSync(inputFile, 'utf8');
  } else if (positionalCode) {
    if (fs.existsSync(positionalCode)) {
      code = fs.readFileSync(positionalCode, 'utf8');
    } else {
      code = positionalCode;
    }
  } else {
    // Read from stdin
    code = fs.readFileSync(0, 'utf-8');
  }

  // Strip markdown code fences if provided
  code = code.trim();
  if (code.startsWith('```mermaid')) {
    code = code.replace(/^```mermaid\s*/, '').replace(/```\s*$/, '').trim();
  } else if (code.startsWith('```')) {
    code = code.replace(/^```\w*\s*/, '').replace(/```\s*$/, '').trim();
  }

  if (!code) {
    console.error('Error: No diagram definition provided.');
    process.exit(1);
  }

  const browser = await chromium.launch({
    executablePath: '/usr/bin/google-chrome',
    args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage']
  });

  try {
    const page = await browser.newPage({
      deviceScaleFactor: scale
    });

    const mermaidJs = fs.readFileSync(MERMAID_JS_PATH, 'utf8');
    await page.setContent(`<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <style>
    body {
      margin: 0;
      padding: 24px;
      background: ${background};
      display: inline-block;
    }
  </style>
  <script>${mermaidJs}</script>
</head>
<body>
  <div id="container"></div>
</body>
</html>`);

    // Validation or Rendering in page context
    const evalResult = await page.evaluate(async ({ diagramCode, selectedTheme }) => {
      try {
        mermaid.initialize({
          startOnLoad: false,
          theme: selectedTheme,
          securityLevel: 'loose'
        });
        const parseResult = await mermaid.parse(diagramCode);
        if (!parseResult) {
          return { ok: false, error: 'Parser returned false' };
        }
        const { svg } = await mermaid.render('diagram-svg', diagramCode);
        return { ok: true, svg };
      } catch (err) {
        return { ok: false, error: err.message || String(err) };
      }
    }, { diagramCode: code, selectedTheme: theme });

    if (!evalResult.ok) {
      console.error(`Syntax Error: ${evalResult.error}`);
      await browser.close();
      process.exit(1);
    }

    if (isValidateMode) {
      console.log('✓ Valid Mermaid diagram syntax.');
      await browser.close();
      process.exit(0);
    }

    const svgContent = evalResult.svg;

    if (!outputFile) {
      process.stdout.write(svgContent + '\n');
    } else {
      const ext = path.extname(outputFile).toLowerCase();
      if (ext === '.png') {
        await page.evaluate((svg) => {
          document.getElementById('container').innerHTML = svg;
        }, svgContent);
        const container = await page.$('#container');
        await container.screenshot({ path: outputFile, omitBackground: background === 'transparent' });
        console.log(`✓ Rendered PNG to ${outputFile}`);
      } else {
        fs.writeFileSync(outputFile, svgContent, 'utf8');
        console.log(`✓ Rendered SVG to ${outputFile}`);
      }
    }
  } catch (err) {
    console.error(`Render failed: ${err.message || err}`);
    process.exit(1);
  } finally {
    await browser.close();
  }
}

main();
