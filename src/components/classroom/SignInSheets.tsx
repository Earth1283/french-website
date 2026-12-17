import { useState } from 'react';
import { FileDown } from 'lucide-react';
import { classroomApi } from '../../services/classroom';
import type { SignInSheet } from '../../services/signInPdf';
import { useClassroomStore } from '../../stores/classroomStore';
import { Button } from '../ui/Button';

export function SignInSheets({ classId, className, ids }: {
  classId: string; className: string; ids?: string[];
}) {
  const server = useClassroomStore(s => s.backendUrl);
  const localOnly = [location.hostname, server && new URL(server).hostname]
    .some(host => host && ['localhost', '127.0.0.1', '[::1]', '0.0.0.0'].includes(host));
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  async function download(slips: boolean) {
    if (!server || busy) return;
    setBusy(slips ? 'slips' : 'roster');
    setError('');
    try {
      const { downloadSignInPdf } = await import('../../services/signInPdf');
      const sheet = await classroomApi.post<SignInSheet>('/api/teacher/classes/' + classId + '/sign-in-sheets',
        slips && ids ? { ids } : {});
      await downloadSignInPdf(sheet, className, server, slips);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not create the PDF.');
    } finally { setBusy(''); }
  }

  return (
    <section className="card p-4 mb-3 space-y-2">
      <h3 className="font-semibold text-sm">Print student sign-in details</h3>
      <p className="text-xs text-secondary">Cut apart the slips for students with temporary passwords. Each QR code works once for seven days. Keep the full roster private.</p>
      {localOnly && (
        <p className="text-xs text-danger">These codes use a local address. Before printing for phones, open the website and connect to the server using addresses students can reach.</p>
      )}
      <div className="flex gap-2 flex-wrap">
        <Button size="sm" variant="tinted" disabled={!!busy} onClick={() => download(true)}>
          <FileDown size={16} />{busy === 'slips' ? 'Preparing…' : 'Student slips PDF'}
        </Button>
        <Button size="sm" variant="secondary" disabled={!!busy} onClick={() => download(false)}>
          <FileDown size={16} />{busy === 'roster' ? 'Preparing…' : 'Class roster PDF'}
        </Button>
      </div>
      {error && <p className="text-sm text-danger" role="alert">{error}</p>}
    </section>
  );
}
