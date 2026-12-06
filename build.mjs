#!/usr/bin/env node
/**
 * 构建：把 src/index.html + styles.css + src/js/*.js 内联成单个 dist/index.html
 *
 * 说明：
 * - 产物必须是单文件，因为 file:// 下浏览器会拦截 ES module，也会拦截多文件引用；
 * - 源码按功能拆成 5 个文件，共享同一个 IIFE 作用域，构建时按文件名顺序拼接；
 * - 拼接用函数式替换，避免 String.replace 把代码里的 $$ 当成转义符。
 */
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const read = (p) => readFileSync(resolve(root, p), 'utf8');
const pkg = JSON.parse(read('package.json'));

const jsDir = resolve(root, 'src/js');
const parts = readdirSync(jsDir)
  .filter((f) => f.endsWith('.js'))
  .sort()
  .map((f) => `/* ---------- ${f} ---------- */\n${readFileSync(resolve(jsDir, f), 'utf8')}`);

const js = `(function(){\n'use strict';\n\n${parts.join('\n\n')}\n})();\n`;
const css = read('src/styles.css');

let html = read('src/index.html');
const LINK = '<link rel="stylesheet" href="styles.css">';
const SCRIPT = '<script src="app.js"></script>';
if (!html.includes(LINK) || !html.includes(SCRIPT)) {
  console.error('✖ src/index.html 缺少样式或脚本占位标签');
  process.exit(1);
}
html = html.replace(LINK, () => `<style>\n${css}</style>`);
html = html.replace(SCRIPT, () => `<script>\n${js}</script>`);
html = html.replace(
  '</head>',
  `<!-- PureReader v${pkg.version} · built ${new Date().toISOString().slice(0, 10)} -->\n</head>`
);

mkdirSync(resolve(root, 'dist'), { recursive: true });
writeFileSync(resolve(root, 'dist/index.html'), html, 'utf8');
writeFileSync(resolve(root, 'dist/PureReader.html'), html, 'utf8');

const kb = (Buffer.byteLength(html) / 1024).toFixed(1);
console.log(`✔ dist/index.html      ${kb} KB`);
console.log(`✔ dist/PureReader.html ${kb} KB  （可直接拷进 U 盘使用）`);
