const PAGE_W = 595;
const PAGE_H = 842;
const MARGIN = 52;

type FontKey = 'F1' | 'F2' | 'F3' | 'F4' | 'F5';
// F1 Times-Roman, F2 Times-Bold, F3 Times-Italic, F4 Helvetica, F5 Helvetica-Bold

const INK = '0.098 0.169 0.275';
const MUTED = '0.325 0.376 0.459';
const RED = '0.745 0.251 0.180';
const RULE = '0.86 0.85 0.81';
const TINT = '0.98 0.94 0.91';
const BLUE_TINT = '0.91 0.95 0.98';
const PAPER = '1 0.996 0.985';

const WIN_ANSI_MAP: Record<string, string> = {
  '\u2019': '\\222',
  '\u2018': '\\221',
  '\u201c': '\\223',
  '\u201d': '\\224',
  '\u2022': '\\225',
  '\u2013': '\\226',
  '\u2014': '-',
  '\u0153': '\\234',
  '\u0152': '\\214',
  '\u2026': '...',
};

function encodePdfString(text: string): string {
  let out = '';
  for (const ch of text) {
    if (WIN_ANSI_MAP[ch]) {
      out += WIN_ANSI_MAP[ch];
      continue;
    }
    const code = ch.charCodeAt(0);
    if (ch === '\\') out += '\\\\';
    else if (ch === '(') out += '\\(';
    else if (ch === ')') out += '\\)';
    else if (code >= 0x20 && code <= 0x7e) out += ch;
    else if (code >= 0x80 && code <= 0xff) out += '\\' + code.toString(8).padStart(3, '0');
    else out += ' ';
  }
  return out;
}

function estimateTextWidth(text: string, size: number, bold: boolean): number {
  let units = 0;
  for (const ch of text) {
    if ('ilI.,:;\'!| '.includes(ch)) units += 0.28;
    else if ('mwMWŒœ'.includes(ch)) units += 0.78;
    else if (ch === ch.toUpperCase() && ch !== ch.toLowerCase()) units += 0.62;
    else units += 0.49;
  }
  return units * size * (bold ? 1.06 : 1);
}

function wrapText(text: string, size: number, maxWidth: number, bold = false): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = words[0] ?? '';
  for (let i = 1; i < words.length; i++) {
    const candidate = current + ' ' + words[i];
    if (estimateTextWidth(candidate, size, bold) <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
    }
  }
  if (current) lines.push(current);
  return lines;
}

function rectCmd(x: number, y: number, w: number, h: number, fillRgb: string, strokeRgb?: string, lineWidth = 0.75): string {
  let cmd = `q\n${fillRgb} rg\n`;
  if (strokeRgb) {
    cmd += `${strokeRgb} RG ${lineWidth} w\n${x.toFixed(1)} ${y.toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)} re B\n`;
  } else {
    cmd += `${x.toFixed(1)} ${y.toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)} re f\n`;
  }
  return cmd + 'Q\n';
}

function lineCmd(x1: number, y1: number, x2: number, y2: number, strokeRgb: string, width = 0.75): string {
  return `q\n${strokeRgb} RG ${width} w\n${x1.toFixed(1)} ${y1.toFixed(1)} m ${x2.toFixed(1)} ${y2.toFixed(1)} l S\nQ\n`;
}

function textCmd(font: FontKey, text: string, x: number, y: number, size: number, colorRgb = INK): string {
  return `BT /${font} ${size} Tf ${colorRgb} rg ${x.toFixed(1)} ${y.toFixed(1)} Td (${encodePdfString(text)}) Tj ET\n`;
}

function drawChrome(section: string, pageNum: number, total: number): string {
  const footer = `Rencontres à Lyon - Page ${pageNum} / ${total}`;
  const secX = PAGE_W - MARGIN - estimateTextWidth(section, 8.5, false);
  const footX = PAGE_W / 2 - estimateTextWidth(footer, 8.5, false) / 2;
  return (
    rectCmd(0, 0, PAGE_W, PAGE_H, PAPER) +
    textCmd('F5', 'BONJOUR SURVIVAL  /  CAHIER DE LECTURE (A2-B1)', MARGIN, PAGE_H - 42, 8.5, RED) +
    textCmd('F4', section, Math.max(MARGIN + 220, secX), PAGE_H - 42, 8.5, MUTED) +
    lineCmd(MARGIN, PAGE_H - 52, PAGE_W - MARGIN, PAGE_H - 52, RULE, 0.75) +
    lineCmd(MARGIN, 46, PAGE_W - MARGIN, 46, RULE, 0.75) +
    textCmd('F4', footer, footX, 30, 8.5, MUTED)
  );
}

function drawParagraph(
  font: FontKey,
  text: string,
  x: number,
  y: number,
  size: number,
  lineHeight: number,
  maxWidth: number,
  color = INK,
): { cmd: string; nextY: number } {
  const bold = font === 'F2' || font === 'F5';
  const lines = wrapText(text, size, maxWidth, bold);
  let cmd = '';
  let cursor = y;
  for (const line of lines) {
    cmd += textCmd(font, line, x, cursor, size, color);
    cursor -= lineHeight;
  }
  return { cmd, nextY: cursor };
}

function buildPdfBytes(pageStreams: string[]): Uint8Array<ArrayBuffer> {
  const objects: string[] = [];
  const addObj = (body: string) => {
    objects.push(body);
    return objects.length;
  };

  const catalogId = addObj(''); // 1
  const pagesId = addObj(''); // 2
  const f1 = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman /Encoding /WinAnsiEncoding >>');
  const f2 = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Times-Bold /Encoding /WinAnsiEncoding >>');
  const f3 = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Times-Italic /Encoding /WinAnsiEncoding >>');
  const f4 = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  const f5 = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  const infoId = addObj(
    `<< /Title (${encodePdfString('Cahier de lecture: Rencontres à Lyon')}) /Author (Bonjour Survival) >>`,
  );

  const fontDict = `<< /F1 ${f1} 0 R /F2 ${f2} 0 R /F3 ${f3} 0 R /F4 ${f4} 0 R /F5 ${f5} 0 R >>`;
  const kidIds: number[] = [];

  for (const stream of pageStreams) {
    const contentId = addObj(`<< /Length ${stream.length} >>\nstream\n${stream}endstream`);
    const pageId = addObj(
      `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /Font ${fontDict} >> /Contents ${contentId} 0 R >>`,
    );
    kidIds.push(pageId);
  }

  objects[catalogId - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
  objects[pagesId - 1] = `<< /Type /Pages /Kids [${kidIds.map(id => `${id} 0 R`).join(' ')}] /Count ${kidIds.length} >>`;

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [];
  for (let i = 0; i < objects.length; i++) {
    offsets.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
  }
  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) {
    pdf += String(offset).padStart(10, '0') + ' 00000 n \n';
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R /Info ${infoId} 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  const buffer = new ArrayBuffer(pdf.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < pdf.length; i++) bytes[i] = pdf.charCodeAt(i);
  return bytes;
}

export async function createSampleFrenchWorkbook(): Promise<File> {
  const bodyW = PAGE_W - MARGIN * 2;
  const totalPages = 4;

  // Page 1: Reading passage & dialogue
  let p1 = drawChrome('I. LECTURE & DIALOGUE', 1, totalPages);
  p1 += textCmd('F2', 'Au marché de la Croix-Rousse', MARGIN, PAGE_H - 96, 24, INK);
  p1 += textCmd('F4', 'Texte authentique adapté · Niveau A2-B1 · Temps conseillé : 15 min', MARGIN, PAGE_H - 116, 10, MUTED);

  let y = PAGE_H - 156;
  const paragraphs = [
    'Chaque samedi matin, la colline de la Croix-Rousse s’éveille tôt. Dès sept heures, les commerçants installent leurs étals le long du boulevard : des fromages de chèvre, des bouquets de lavande, et des pêches mûres venues de la vallée du Rhône.',
    'Ce matin-là, il faisait très beau. Camille marchait lentement entre les stands quand elle a aperçu son ancien professeur de littérature, Monsieur Laurent, qui hésitait devant un panier d’abricots.',
    '« Tiens, Camille ! Quelle bonne surprise ! » s’est-il écrié en souriant. « Ça fait au moins deux ans qu’on ne s’est pas vus. Tu habites toujours dans le quartier ? »',
    '« Oui, juste derrière la place des Tapis », a répondu Camille. « J’adore cette ambiance de village. Même quand il pleut, les gens prennent le temps de discuter. »',
  ];
  for (const text of paragraphs) {
    const res = drawParagraph('F1', text, MARGIN, y, 12.2, 19.5, bodyW);
    p1 += res.cmd;
    y = res.nextY - 12;
  }

  y -= 8;
  p1 += rectCmd(MARGIN, y - 164, bodyW, 176, TINT, RULE);
  p1 += textCmd('F5', 'Dialogue au stand du fromager', MARGIN + 18, y - 16, 11.5, RED);
  let dy = y - 38;
  for (const line of [
    'Le vendeur : Bonjour ! Qu’est-ce qui vous ferait plaisir aujourd’hui ?',
    'Camille : Je vais prendre un Saint-Marcellin bien fait, s’il vous plaît.',
    'M. Laurent : Et pour moi, deux petits chèvres frais et un demi-reblochon.',
    'Le vendeur : Très bien. Vous goûtez un morceau de comté de vingt-quatre mois ?',
    'Camille : Avec plaisir ! Il a un goût vraiment savoureux.',
  ]) {
    const res = drawParagraph('F3', line, MARGIN + 18, dy, 11.2, 18, bodyW - 36);
    p1 += res.cmd;
    dy = res.nextY - 5;
  }

  const tipY = 128;
  p1 += rectCmd(MARGIN, tipY - 40, bodyW, 54, BLUE_TINT, RULE);
  p1 += textCmd('F5', 'Astuce de lecture', MARGIN + 14, tipY - 3, 9.5, INK);
  p1 += drawParagraph(
    'F4',
    'Surlignez les verbes à l’imparfait (description) en bleu et ceux au passé composé (actions) en ambre.',
    MARGIN + 14,
    tipY - 20,
    9.5,
    13,
    bodyW - 28,
    MUTED,
  ).cmd;

  // Page 2: Vocabulary & expressions
  let p2 = drawChrome('II. VOCABULAIRE EN CONTEXTE', 2, totalPages);
  p2 += textCmd('F2', 'Vocabulaire & expressions', MARGIN, PAGE_H - 96, 22, INK);
  p2 += textCmd('F4', 'Sélectionnez n’importe quelle expression pour l’écouter à voix haute ou la surligner.', MARGIN, PAGE_H - 116, 10, MUTED);

  const vocab: Array<[string, string, string]> = [
    ['un étal', 'a market stall', 'Les étals sont pleins de fruits de saison.'],
    ['apercevoir quelqu’un', 'to catch sight of someone', 'Elle a aperçu son professeur près de la fontaine.'],
    ['hésiter devant', 'to hesitate in front of', 'Il hésitait devant les abricots et les cerises.'],
    ['bien fait (fromage)', 'nicely aged / soft (cheese)', 'Je voudrais un Saint-Marcellin bien fait.'],
    ['prendre le temps de', 'to take the time to', 'Les habitants prennent le temps de bavarder.'],
    ['une ambiance de village', 'a small-town atmosphere', 'Le quartier garde une ambiance de village.'],
    ['savoureux / savoureuse', 'flavorful / tasty', 'Ce comté est particulièrement savoureux.'],
  ];

  let vy = PAGE_H - 156;
  const col1 = MARGIN;
  const col2 = MARGIN + 158;
  const col3 = MARGIN + 298;
  p2 += textCmd('F5', 'EXPRESSION', col1, vy, 8.5, MUTED);
  p2 += textCmd('F5', 'TRADUCTION', col2, vy, 8.5, MUTED);
  p2 += textCmd('F5', 'EXEMPLE', col3, vy, 8.5, MUTED);
  vy -= 8;
  p2 += lineCmd(MARGIN, vy, PAGE_W - MARGIN, vy, INK, 1);
  vy -= 22;

  for (const [fr, en, ex] of vocab) {
    p2 += textCmd('F2', fr, col1, vy, 10.5, INK);
    p2 += textCmd('F4', en, col2, vy, 10, MUTED);
    const res = drawParagraph('F3', ex, col3, vy, 10, 14, PAGE_W - MARGIN - col3);
    p2 += res.cmd;
    vy = Math.min(vy - 24, res.nextY - 8);
    p2 += lineCmd(MARGIN, vy + 10, PAGE_W - MARGIN, vy + 10, RULE, 0.5);
    vy -= 12;
  }

  // Page 3: Grammar focus
  let p3 = drawChrome('III. POINT GRAMMAIRE', 3, totalPages);
  p3 += textCmd('F2', 'Imparfait ou Passé composé ?', MARGIN, PAGE_H - 96, 22, INK);
  p3 += textCmd('F4', 'Observer les deux temps du passé dans le récit de Camille.', MARGIN, PAGE_H - 116, 10, MUTED);

  const boxW = (bodyW - 18) / 2;
  const boxTop = PAGE_H - 150;
  const boxH = 210;

  p3 += rectCmd(MARGIN, boxTop - boxH, boxW, boxH, BLUE_TINT, RULE);
  p3 += textCmd('F5', 'L’imparfait : le décor', MARGIN + 16, boxTop - 26, 12, INK);
  let gy = boxTop - 52;
  for (const bullet of [
    'Habitudes : Chaque samedi, la colline s’éveillait tôt.',
    'Météo / ambiance : Ce matin-là, il faisait très beau.',
    'Action en cours : Camille marchait lentement entre les stands.',
    'Indices fréquents : toujours, souvent, d’habitude, pendant que.',
  ]) {
    const res = drawParagraph('F1', '• ' + bullet, MARGIN + 16, gy, 10.5, 15, boxW - 32);
    p3 += res.cmd;
    gy = res.nextY - 8;
  }

  const rx = MARGIN + boxW + 18;
  p3 += rectCmd(rx, boxTop - boxH, boxW, boxH, TINT, RULE);
  p3 += textCmd('F5', 'Le passé composé : l’événement', rx + 16, boxTop - 26, 12, RED);
  gy = boxTop - 52;
  for (const bullet of [
    'Action soudaine : Elle a aperçu son ancien professeur.',
    'Réplique / réaction : « Quelle surprise ! » s’est-il écrié.',
    'Suite d’actions : Il a souri, puis il a salué Camille.',
    'Indices fréquents : soudain, tout à coup, ce jour-là, puis.',
  ]) {
    const res = drawParagraph('F1', '• ' + bullet, rx + 16, gy, 10.5, 15, boxW - 32);
    p3 += res.cmd;
    gy = res.nextY - 8;
  }

  let ty = boxTop - boxH - 46;
  p3 += textCmd('F2', 'À retenir', MARGIN, ty, 13, INK);
  ty -= 22;
  p3 += drawParagraph(
    'F1',
    'Dans un même paragraphe, l’imparfait installe la scène (comme un arrière-plan de photo), tandis que le passé composé raconte ce qui interrompt ou fait avancer l’histoire : « Elle marchait quand elle a aperçu M. Laurent. »',
    MARGIN,
    ty,
    11.5,
    18,
    bodyW,
  ).cmd;

  // Page 4: Comprehension exercises & notes space
  let p4 = drawChrome('IV. EXERCICES & NOTES', 4, totalPages);
  p4 += textCmd('F2', 'Exercices d’observation', MARGIN, PAGE_H - 96, 22, INK);
  p4 += textCmd('F4', 'Utilisez l’outil Note ou Dessiner pour répondre directement sur la feuille.', MARGIN, PAGE_H - 116, 10, MUTED);

  let qy = PAGE_H - 158;
  for (const q of [
    '1. À quel moment de la semaine se déroule la scène ? Quels produits trouve-t-on sur le marché ?',
    '2. Pourquoi Camille dit-elle que le quartier garde « une ambiance de village » ?',
    '3. Complétez avec le bon temps : Hier, il _____________ (pleuvoir) quand je _____________ (rencontrer) Paul.',
    '4. Que commandent Camille et Monsieur Laurent au stand du fromager ?',
    '5. Production libre (3 phrases) : Décrivez un marché ou un café que vous aimez.',
  ]) {
    const res = drawParagraph('F2', q, MARGIN, qy, 11.5, 16, bodyW);
    p4 += res.cmd;
    qy = res.nextY - 18;
    p4 += lineCmd(MARGIN, qy, PAGE_W - MARGIN, qy, RULE, 0.7);
    qy -= 24;
    p4 += lineCmd(MARGIN, qy, PAGE_W - MARGIN, qy, RULE, 0.7);
    qy -= 36;
  }

  p4 += textCmd('F5', 'Espace libre pour vos notes personnelles', MARGIN, 184, 10, MUTED);
  p4 += rectCmd(MARGIN, 74, bodyW, 100, PAPER, RULE);

  const bytes = buildPdfBytes([p1, p2, p3, p4]);
  return new File([bytes], 'Cahier de lecture - Rencontres à Lyon.pdf', { type: 'application/pdf' });
}
