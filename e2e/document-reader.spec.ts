import { expect, test } from '@playwright/test';
import { TextReader, Uint8ArrayWriter, ZipWriter } from '@zip.js/zip.js';

function pdfFixture() {
  const stream = (text: string) => {
    const commands = `BT /F1 26 Tf 54 680 Td (${text}) Tj ET`;
    return `<< /Length ${commands.length} >>\nstream\n${commands}\nendstream`;
  };
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 520 740] /Resources << /Font << /F1 5 0 R >> >> /Contents 6 0 R >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 520 740] /Resources << /Font << /F1 5 0 R >> >> /Contents 7 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman >>',
    stream('Bonjour Paris'),
    stream('Au revoir Paris'),
  ];
  let pdf = '%PDF-1.4\n';
  const positions = objects.map((object, index) => {
    const position = pdf.length;
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return position;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const position of positions) pdf += String(position).padStart(10, '0') + ' 00000 n \n';
  return Buffer.from(pdf + `trailer\n<< /Root 1 0 R /Size ${objects.length + 1} >>\nstartxref\n${xref}\n%%EOF`);
}

async function epubFixture() {
  const zip = new ZipWriter(new Uint8ArrayWriter(), { useWebWorkers: false });
  await zip.add('mimetype', new TextReader('application/epub+zip'), { level: 0 });
  await zip.add('META-INF/container.xml', new TextReader('<container><rootfiles><rootfile full-path="book/contents.opf"/></rootfiles></container>'));
  await zip.add('book/contents.opf', new TextReader(`<package>
    <metadata><title>Promenade à Paris</title></metadata>
    <manifest>
      <item id="first" href="first.xhtml" media-type="application/xhtml+xml"/>
      <item id="second" href="second.xhtml" media-type="application/xhtml+xml"/>
    </manifest>
    <spine><itemref idref="first"/><itemref idref="second"/></spine>
  </package>`));
  await zip.add('book/first.xhtml', new TextReader(`<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="fr"><body>
    <h1>Le matin</h1><p>On part à pied.</p><a href="second.xhtml#rue">Lire la suite</a>
    <script>window.untrustedBook = true;</script><img src="https://example.invalid/tracker.png" />
  </body></html>`));
  await zip.add('book/second.xhtml', new TextReader('<html xmlns="http://www.w3.org/1999/xhtml"><body><h1 id="rue">Dans la rue</h1></body></html>'));
  return Buffer.from(await zip.close());
}

test('PDF upload renders selectable text and restores the page, including on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#/reading');
  await page.getByLabel('Choose PDF or EPUB').setInputFiles({ name: 'Paris.PDF', mimeType: 'application/pdf', buffer: pdfFixture() });
  await expect(page.getByRole('region', { name: 'PDF page viewer' })).toContainText('Bonjour Paris');
  const viewer = page.getByRole('region', { name: 'PDF page viewer' });
  await viewer.evaluate(el => el.scrollTo(0, el.scrollHeight));
  await expect(page.getByLabel('Page number')).toHaveValue('2');
  await expect(viewer.locator('.reader-pdf-paper').last()).toBeInViewport();
  await page.getByRole('button', { name: 'Previous page' }).click();
  await expect(page.getByLabel('Page number')).toHaveValue('1');
  await page.getByLabel('Zoom', { exact: true }).selectOption('page');
  await page.getByRole('button', { name: 'Next page' }).click();
  await expect(page.getByRole('region', { name: 'PDF page viewer' })).toContainText('Au revoir Paris');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.reload();
  await expect(page.getByLabel('Page number')).toHaveValue('2');
  await expect(page.getByRole('region', { name: 'PDF page viewer' })).toContainText('Au revoir Paris');
  await page.getByRole('link', { name: 'Reading library', exact: true }).click();
  await page.getByRole('button', { name: 'Remove Paris' }).click();
  await page.getByRole('button', { name: 'Remove', exact: true }).click();
  await expect(page.getByRole('link', { name: /Paris/ })).toHaveCount(0);
});

test('EPUB upload opens chapter links and leaves external content inert', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', request => { if (request.url().includes('example.invalid')) requests.push(request.url()); });
  await page.goto('/#/reading');
  const file = page.getByLabel('Choose PDF or EPUB');
  await file.setInputFiles({ name: 'invalid.txt', mimeType: 'text/plain', buffer: Buffer.from('text') });
  await expect(page.getByRole('alert')).toContainText('Choose a PDF');
  await file.setInputFiles({ name: 'promenade.epub', mimeType: 'application/epub+zip', buffer: await epubFixture() });
  await expect(page.getByRole('heading', { name: 'Promenade à Paris' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Le matin' })).toBeVisible();
  await page.getByRole('button', { name: 'Increase text size' }).click();
  await page.getByRole('link', { name: 'Lire la suite' }).click();
  await expect(page.getByRole('heading', { name: 'Dans la rue' })).toBeVisible();
  expect(requests).toEqual([]);
  await page.reload();
  await expect(page.getByLabel('Chapter number')).toHaveValue('2');
});
