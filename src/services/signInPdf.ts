import { PDFDocument } from 'pdf-lib';
import QRCode from 'qrcode';

interface Account {
  name: string;
  login: string;
  level: string | null;
  code: string | null;
}

export interface SignInSheet {
  accounts: Account[];
  expires: number;
}

export async function downloadSignInPdf(sheet: SignInSheet, className: string, server: string, slips: boolean) {
  const entries = slips ? sheet.accounts.filter(a => a.code) : sheet.accounts;
  if (!entries.length) throw new Error(slips ? 'No students are waiting to set a password.' : 'No students enrolled yet.');
  const base = new URL(location.pathname, location.origin);
  if (import.meta.env.DEV && server === location.origin + '/sample') base.search = '?demo=setup';
  if (!['https:', 'http:'].includes(base.protocol)) throw new Error('Open the classroom website in a browser to print sign-in codes.');
  const expiry = new Date(sheet.expires).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
  const doc = await PDFDocument.create();
  const rows = slips ? 4 : 7;
  const pages = Math.ceil(entries.length / rows);
  const canvas = document.createElement('canvas');
  // Browser fonts preserve student names across scripts. Draw QR modules at
  // whole pixels with a four-module quiet zone, then embed losslessly.
  const scale = 4;
  canvas.width = 595 * scale;
  canvas.height = 842 * scale;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(scale, scale);
  await document.fonts.ready;
  const ink = '#192b46', muted = '#49586b', red = '#b1372b';
  function text(value: string, x: number, y: number, size: number, width: number, bold = false, color = ink) {
    ctx.fillStyle = color;
    ctx.font = (bold ? '700 ' : '400 ') + size + 'px "DM Sans Variable", sans-serif';
    ctx.fillText(value, x, y, width);
  }
  function qr(code: string, y: number, width: number) {
    const url = base.href + '#/classes/setup?' + new URLSearchParams({ server, code });
    const { modules } = QRCode.create(url, { errorCorrectionLevel: 'M' });
    const step = Math.floor(width * scale / (modules.size + 8)) / scale;
    const x = 562 - width + 4 * step;
    ctx.fillStyle = '#000';
    for (let r = 0; r < modules.size; r++) {
      for (let c = 0; c < modules.size; c++) {
        if (modules.get(r, c)) ctx.fillRect(x + c * step, y + (r + 4) * step, step, step);
      }
    }
  }

  for (let page = 0; page < pages; page++) {
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, 595, 842);
    if (!slips) {
      text('TEACHER COPY    /    KEEP PRIVATE', 33, 35, 10, 420, true, red);
      text(className, 33, 60, 19, 460, true);
      text('Each QR code works once. Codes expire ' + expiry + '.', 33, 79, 10, 520, false, muted);
      text((page + 1) + ' / ' + pages, 510, 35, 10, 50, true);
    }
    entries.slice(page * rows, (page + 1) * rows).forEach((account, i) => {
      const y = slips ? 26 + i * 197 : 94 + i * 102;
      const name = account.name + (account.level ? '  ·  ' + account.level : '');
      if (slips) {
        text('BONJOUR SURVIVAL    /    ' + className, 36, y + 26, 10, 353, true, red);
        text(name, 36, y + 57, 20, 350, true);
        text('Username   ' + account.login, 36, y + 79, 12, 351, true);
        text('1. Scan your private code with your camera.', 36, y + 108, 11, 350);
        text('2. Create a password and save your recovery code.', 36, y + 126, 11, 350);
        text('Use once by ' + expiry + '. Keep this slip private.', 36, y + 154, 10, 353, false, muted);
        qr(account.code!, y + 19, 150);
      } else {
        text(name, 33, y + 31, 14, 390, true);
        text(account.login, 33, y + 51, 11, 390);
        text(account.code ? 'Awaiting password setup' : 'Password already set', 33, y + 72, 10, 390, false, muted);
        if (account.code) qr(account.code, y + 2, 96);
      }
      ctx.strokeStyle = '#a0aab6';
      ctx.setLineDash(slips ? [4, 4] : []);
      ctx.beginPath();
      ctx.moveTo(24, y + (slips ? 193 : 101));
      ctx.lineTo(571, y + (slips ? 193 : 101));
      ctx.stroke();
    });
    const image = await doc.embedPng(canvas.toDataURL('image/png'));
    doc.addPage([595, 842]).drawImage(image, { x: 0, y: 0, width: 595, height: 842 });
  }
  const blob = new Blob([new Uint8Array(await doc.save())], { type: 'application/pdf' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = className + (slips ? ' - student slips.pdf' : ' - private roster.pdf');
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 60000);
}
