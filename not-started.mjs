import fs from 'node:fs/promises';
import { createRequire } from 'node:module';
const { chromium } = createRequire(process.env.TIRUR_NODE_DEP + '/resolver.cjs')('playwright');
import { fileURLToPath } from 'node:url';
const file = name => fileURLToPath(new URL(name, import.meta.url));
const source = await fs.readFile(file('data.js'), 'utf8');
const watermarkStyles = await fs.readFile(file('print-watermark.css'), 'utf8');
const {sections} = JSON.parse(source.trim().slice(22,-1));
const [stamp] = JSON.parse(await fs.readFile(file('report-data.json'), 'utf8'));
const offices = level => {
  const groups = new Map();
  for (const row of sections) {
    const key = JSON.stringify(level.map(field => row[field]));
    groups.set(key, (groups.get(key) ?? 0) + row.bridges + row.culverts);
  }
  return [...groups].filter(([, count]) => count === 0).map(([key]) => JSON.parse(key))
    .sort((a,b) => a.join(' ').localeCompare(b.join(' ')));
};
const groups = [
  ['Divisions', ['Division'], offices(['division'])],
  ['Sub Divisions', ['Sub Division','Division'], offices(['subdivision','division'])],
  ['Sections', ['Section','Sub Division','Division'], offices(['section','subdivision','division'])],
];
const browser = await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe', headless:true});
try {
  const page = await browser.newPage();
  await page.setContent(`<style>
    ${watermarkStyles}
    @page { size: A4; margin: 14mm 16mm 18mm; }
    body { font: 11pt Arial, sans-serif; color: #173451; }
    h1 { font-size: 23pt; margin: 0 0 6pt; }
    h2 { font-size: 14pt; margin: 16pt 0 5pt; }
    p { margin: 5pt 0; }
    table { width:100%; border-collapse: collapse; }
    td, th { text-align:left; border-bottom: 1px solid #dbe5ee; padding: 4pt 7pt; width: 33%; }
    th { background:#e7f0f8; }
    tr { break-inside: avoid; }
    </style><div class="khri-watermark" aria-hidden="true">KHRI</div>
    <h1>KHRI Field Surveys Not Started</h1><p id="stamp"></p>
    <p>Listed offices have no synced bridge or culvert survey points.</p><main></main>`);
  await page.evaluate(({groups, stamp}) => {
    document.querySelector('#stamp').textContent = 'QFieldCloud ' + stamp.charAt(0).toLowerCase() + stamp.slice(1);
    const add = (parent, tag, text) => {
      const node = document.createElement(tag);
      node.textContent = text;
      parent.append(node);
      return node;
    };
    const main = document.querySelector('main');
    for (const [title, labels, rows] of groups) {
      add(main, 'h2', title + ' (' + rows.length + ')');
      const table = add(main, 'table', '');
      const header = table.createTHead().insertRow();
      labels.forEach(label => add(header, 'th', label));
      const body = table.createTBody();
      rows.forEach(row => {
        const line = body.insertRow();
        row.forEach(value => add(line, 'td', value));
      });
    }
  }, {groups, stamp});
  await page.pdf({
    path:file('not-started-surveys.pdf'), preferCSSPageSize:true, printBackground:true,
    displayHeaderFooter:true, headerTemplate:'<span></span>',
    footerTemplate:'<div style="font:8pt Arial; margin:0 16mm; width:100%; display:flex; justify-content:space-between"><span>Kerala Highway Research Institute, Kerala PWD</span><span>Page <span class="pageNumber"></span></span></div>',
  });
} finally { await browser.close(); }

