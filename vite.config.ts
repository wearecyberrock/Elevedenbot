import { defineConfig } from 'vite';
import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';
import { newScene, summary } from './src/core/scene';
import { skillsMd, blueprintMd } from './src/core/skills';

// Projects live in ./projects/<name>/ : scene.yaml (the source of truth), summary.md (auto), assets/, proof.png, export.mp4
const ROOT = path.resolve('projects');
const clean = (s: string) => s.replace(/[^\w.-]/g, '_');
const body = (req: any) =>
  new Promise<Buffer>((ok, bad) => {
    const c: Buffer[] = [];
    req.on('data', (d: Buffer) => c.push(d));
    req.on('end', () => ok(Buffer.concat(c)));
    req.on('error', bad);
  });

export default defineConfig({
  server: { port: 5181, strictPort: true },
  build: { target: 'esnext' },
  plugins: [
    {
      name: 'carmic-api',
      configureServer(server) {
        fs.mkdirSync(ROOT, { recursive: true });
        fs.writeFileSync('SKILLS.md', skillsMd()); // the skill list agents read instead of the code
        fs.writeFileSync('TOOLBLUEPRINT.md', blueprintMd()); // every skill -> the code that runs it
        let ours = '';
        // When an agent edits scene.yaml on disk: rebuild summary.md and tell the editor to reload.
        const onScene = (f: string) => {
          if (!f.endsWith('scene.yaml')) return;
          const txt = fs.readFileSync(f, 'utf8');
          if (txt === ours) return;
          try { fs.writeFileSync(path.join(path.dirname(f), 'summary.md'), summary(YAML.parse(txt))); } catch {}
          server.ws.send({ type: 'custom', event: 'carmic:scene', data: path.basename(path.dirname(f)) });
        };
        server.watcher.on('change', onScene);
        server.watcher.on('add', onScene); // a new project written by an agent
        server.middlewares.use(async (req, res, next) => {
          const m = req.url!.split('?')[0].match(/^\/api\/(list|scene|file)(?:\/([^/]+))?(?:\/(.+))?$/);
          if (!m) return next();
          const [, kind, p = '', rest = ''] = m;
          const dir = path.join(ROOT, clean(decodeURIComponent(p)));
          const sf = path.join(dir, 'scene.yaml');
          try {
            if (kind === 'list')
              return res.end(JSON.stringify(fs.readdirSync(ROOT).filter((n) => fs.existsSync(path.join(ROOT, n, 'scene.yaml')))));
            fs.mkdirSync(path.join(dir, 'assets'), { recursive: true });
            if (kind === 'scene' && req.method === 'GET') {
              if (!fs.existsSync(sf)) fs.writeFileSync(sf, (ours = YAML.stringify(newScene(clean(p)))));
              res.setHeader('content-type', 'application/json');
              return res.end(JSON.stringify(YAML.parse(fs.readFileSync(sf, 'utf8'))));
            }
            if (kind === 'scene' && req.method === 'PUT') {
              const s = JSON.parse((await body(req)).toString());
              fs.writeFileSync(sf, (ours = YAML.stringify(s)));
              fs.writeFileSync(path.join(dir, 'summary.md'), summary(s));
              return res.end('ok');
            }
            if (kind === 'file' && req.method === 'PUT') {
              const rel = decodeURIComponent(rest).split('/').filter((x) => x && x !== '..').map(clean).join('/');
              const f = path.join(dir, rel);
              fs.mkdirSync(path.dirname(f), { recursive: true });
              fs.writeFileSync(f, await body(req));
              return res.end(rel);
            }
            next();
          } catch (e: any) {
            res.statusCode = 500;
            res.end(String(e?.message || e));
          }
        });
      },
    },
  ],
});
