import { BlobReader, ZipReader, type FileEntry } from '@zip.js/zip.js';

const EPUB_ORIGIN = 'https://epub.invalid';
const MB = 1024 * 1024;
const EPUB_NAMESPACE = 'http://www.idpf.org/2007/ops';

const readingTags = new Set([
  'a', 'abbr', 'article', 'aside', 'b', 'blockquote', 'br', 'caption', 'cite', 'code', 'dd',
  'del', 'details', 'dfn', 'div', 'dl', 'dt', 'em', 'figcaption', 'figure', 'footer', 'h1', 'h2',
  'h3', 'h4', 'h5', 'h6', 'header', 'hr', 'i', 'img', 'kbd', 'li', 'mark', 'ol', 'p', 'pre', 'q',
  'rp', 'rt', 'ruby', 's', 'samp', 'section', 'small', 'span', 'strong', 'sub', 'summary', 'sup',
  'table', 'tbody', 'td', 'th', 'thead', 'tr', 'u', 'ul', 'var',
]);
const discardedTags = new Set(['audio', 'embed', 'iframe', 'object', 'script', 'style', 'template', 'video']);
const imageTypes = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/avif']);

type BookTarget = { path: string; anchor: string };
type Chapter = { path: string; title: string };

function resolveTarget(href: string | null, from = ''): BookTarget | undefined {
  if (!href || /^\s*(?:[a-z][a-z\d+.-]*:|[\\/]{2})/i.test(href)) return;
  try {
    const base = from.split('/').map(encodeURIComponent).join('/');
    const url = new URL(href, EPUB_ORIGIN + '/' + base);
    if (url.origin !== EPUB_ORIGIN) return;
    return { path: decodeURIComponent(url.pathname.slice(1)), anchor: decodeURIComponent(url.hash.slice(1)) };
  } catch {
    return;
  }
}

function elements(xml: Document | Element, name: string) {
  return Array.from(xml.getElementsByTagNameNS('*', name));
}

async function extract(entry: FileEntry | undefined, maxBytes: number, signal?: AbortSignal) {
  if (!entry || entry.encrypted || entry.uncompressedSize > maxBytes) throw new Error('Unreadable EPUB entry');
  const parts: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  const stream = new WritableStream<Uint8Array>({
    write(chunk) {
      size += chunk.byteLength;
      if (size > maxBytes) throw new Error('EPUB entry is too large');
      parts.push(new Uint8Array(chunk));
    },
  });
  await entry.getData(stream, { signal });
  return new Blob(parts);
}

export async function openEpub(file: File) {
  const zip = new ZipReader(new BlobReader(file), { useWebWorkers: false });
  const entries = new Map<string, FileEntry>();
  const manifest = new Map<string, { path: string; type: string; properties: string[] }>();
  const chapters: Chapter[] = [];
  const mediaTypes = new Map<string, string>();
  let title = '';

  async function readXml(path: string, signal?: AbortSignal) {
    const bytes = await extract(entries.get(path), 8 * MB, signal);
    const xml = new DOMParser().parseFromString(await bytes.text(), 'application/xml');
    if (elements(xml, 'parsererror').length) throw new Error('Invalid EPUB markup');
    return xml;
  }

  try {
    for await (const entry of zip.getEntriesGenerator()) {
      if (!entry.directory) entries.set(entry.filename, entry);
    }
    const container = await readXml('META-INF/container.xml');
    const packagePath = resolveTarget(elements(container, 'rootfile')[0]?.getAttribute('full-path'))?.path;
    if (!packagePath) throw new Error('Missing EPUB package');
    const opf = await readXml(packagePath);
    title = elements(opf, 'title')[0]?.textContent?.trim() ?? '';
    for (const item of elements(opf, 'item')) {
      const id = item.getAttribute('id');
      const target = resolveTarget(item.getAttribute('href'), packagePath);
      if (!id || !target) continue;
      const type = item.getAttribute('media-type') ?? '';
      const properties = (item.getAttribute('properties') ?? '').split(/\s+/);
      manifest.set(id, { path: target.path, type, properties });
      mediaTypes.set(target.path, type);
    }
    const spine = elements(opf, 'spine')[0];
    for (const ref of elements(spine ?? opf, 'itemref')) {
      const item = manifest.get(ref.getAttribute('idref') ?? '');
      if (item?.type === 'application/xhtml+xml' && entries.has(item.path)) {
        chapters.push({ path: item.path, title: 'Chapter ' + (chapters.length + 1) });
      }
    }
    if (!chapters.length) throw new Error('Missing EPUB chapters');

    const nav = [...manifest.values()].find(item => item.properties.includes('nav'));
    const ncx = manifest.get(spine?.getAttribute('toc') ?? '');
    const contents = nav ?? ncx;
    if (contents) {
      try {
        const xml = await readXml(contents.path);
        const toc = elements(xml, 'nav').find(element =>
          element.getAttributeNS(EPUB_NAMESPACE, 'type')?.split(/\s+/).includes('toc'),
        );
        const links = nav ? elements(toc ?? xml, 'a') : elements(xml, 'navPoint');
        const labels = new Map<string, string>();
        for (const link of links) {
          const href = nav ? link.getAttribute('href') : elements(link, 'content')[0]?.getAttribute('src');
          const target = resolveTarget(href ?? null, contents.path);
          const text = (nav ? link.textContent : elements(link, 'text')[0]?.textContent)?.trim();
          if (target && text && !labels.has(target.path)) labels.set(target.path, text.replace(/\s+/g, ' '));
        }
        chapters.forEach(chapter => { chapter.title = labels.get(chapter.path) ?? chapter.title; });
      } catch {
        // Some books have an incomplete table of contents. The package spine still provides an order.
      }
    }
  } catch (error) {
    await zip.close();
    throw error;
  }

  async function readChapter(position: number, signal: AbortSignal) {
    const { path } = chapters[position - 1];
    const xml = await readXml(path, signal);
    const body = elements(xml, 'body')[0];
    if (!body) throw new Error('Missing chapter body');
    const fragment = document.createDocumentFragment();
    const images = new Map<string, string>();
    let imageBytes = 0;

    async function append(parent: HTMLElement | DocumentFragment, source: Node, depth: number) {
      if (signal.aborted) throw signal.reason;
      if (source.nodeType === Node.TEXT_NODE || source.nodeType === Node.CDATA_SECTION_NODE) {
        parent.append(document.createTextNode(source.textContent ?? ''));
        return;
      }
      if (!(source instanceof Element) || depth >= 96) return;
      const tag = source.localName.toLowerCase();
      if (discardedTags.has(tag)) return;
      let target = parent;
      if (readingTags.has(tag) || tag === 'image') {
        const element = document.createElement(tag === 'image' ? 'img' : tag);
        const id = source.getAttribute('id') ?? source.getAttribute('name');
        const lang = source.getAttribute('lang') ?? source.getAttribute('xml:lang');
        const dir = source.getAttribute('dir');
        if (id) element.dataset.epubAnchor = id;
        if (lang) element.lang = lang;
        if (dir === 'rtl' || dir === 'ltr' || dir === 'auto') element.dir = dir;
        if (element instanceof HTMLAnchorElement) {
          const destination = resolveTarget(source.getAttribute('href'), path);
          const chapter = chapters.findIndex(item => item.path === destination?.path);
          if (destination && chapter >= 0) {
            element.href = '#' + encodeURIComponent(destination.anchor);
            element.dataset.epubChapter = String(chapter + 1);
            element.dataset.epubTarget = destination.anchor;
          }
        }
        if (element instanceof HTMLImageElement) {
          element.alt = source.getAttribute('alt') ?? source.getAttribute('aria-label') ?? '';
          const href = source.getAttribute('src') ?? source.getAttribute('href') ?? source.getAttribute('xlink:href');
          const image = resolveTarget(href, path);
          if (image && !images.has(image.path)) {
            const type = mediaTypes.get(image.path);
            const entry = entries.get(image.path);
            if (type && imageTypes.has(type) && entry && imageBytes + entry.uncompressedSize <= 25 * MB) {
              try {
                const blob = await extract(entry, 10 * MB, signal);
                imageBytes += blob.size;
                images.set(image.path, URL.createObjectURL(new Blob([blob], { type })));
              } catch (error) {
                if (signal.aborted) throw error;
              }
            }
          }
          const url = image && images.get(image.path);
          if (url) element.src = url;
          else {
            if (element.alt) parent.append(document.createTextNode(element.alt));
            return;
          }
        }
        parent.append(element);
        target = element;
      }
      for (const child of source.childNodes) await append(target, child, depth + 1);
    }

    const dispose = () => images.forEach(url => URL.revokeObjectURL(url));
    try {
      for (const child of body.childNodes) await append(fragment, child, 0);
      return {
        fragment,
        lang: body.getAttribute('lang') ?? body.getAttribute('xml:lang') ??
          xml.documentElement.getAttribute('lang') ?? xml.documentElement.getAttribute('xml:lang') ?? '',
        dir: body.getAttribute('dir') ?? xml.documentElement.getAttribute('dir') ?? 'auto',
        dispose,
      };
    } catch (error) {
      dispose();
      throw error;
    }
  }

  return { title, chapters, readChapter, close: () => zip.close() };
}
