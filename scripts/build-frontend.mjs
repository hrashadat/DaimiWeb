import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';

const host = process.env.BACKEND_HOST;
if (!host || !/^[a-z0-9.-]+\.onrender\.com$/i.test(host)) {
  throw new Error('BACKEND_HOST must be the Render backend hostname');
}
const files = [
  'mascot-assistant.css', 'mascot-assistant.js', 'index.html', 'admin.html', 'kassir.html', 'api-config.js',
  'bonus-text.js', 'brand-system.css',  
  'manifest.json', 'pwa.css', 'pwa.js', 'service-worker.js', 'translations.js'
];
await mkdir('frontend-dist', { recursive: true });
await mkdir('frontend-dist/maskot', { recursive: true });
await cp('maskot/aiMaskot.jpg', 'frontend-dist/maskot/aiMaskot.jpg');
for (const file of files) await cp(file, 'frontend-dist/' + file);
for (const dir of ['icons', 'logo']) {
  await cp(dir, 'frontend-dist/' + dir, { recursive: true });
}
const config = await readFile('frontend-dist/api-config.js', 'utf8');
await writeFile('frontend-dist/api-config.js',
  config.replace('https://daimi-backend.onrender.com', 'https://' + host));
