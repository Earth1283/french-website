import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ExternalLink, ServerCog, ShieldCheck, ArrowRight } from 'lucide-react';
import { useClassroomStore } from '../../stores/classroomStore';
import { classroomApi, ClassroomApiError } from '../../services/classroom';
import { Button } from '../../components/ui/Button';

export function Connect() {
  const navigate = useNavigate();
  const { backendUrl, certTrusted, recentBackendUrls, setConnection, markCertTrusted, forgetBackend } =
    useClassroomStore();

  const params = new URLSearchParams(useLocation().search);
  const invite = params.get('server');
  const joinCode = params.get('code');
  const [urlDraft, setUrlDraft] = useState(invite || backendUrl || '');
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const origin = window.location.origin;
    if ('__TAURI_INTERNALS__' in window || (invite && invite !== origin) || (backendUrl && backendUrl !== origin)) {
      return;
    }

    const controller = new AbortController();

    function openClasses() {
      // The user may have selected a different server while the health check was in flight.
      const current = useClassroomStore.getState();
      if (controller.signal.aborted || (current.backendUrl && current.backendUrl !== origin)) return;

      if (!current.backendUrl) setConnection(origin);
      if (!current.certTrusted) markCertTrusted();
      if (invite === origin && joinCode) sessionStorage.setItem('join:' + origin, joinCode);
      navigate('/classes', { replace: true });
    }

    if (backendUrl === origin && certTrusted) {
      openClasses();
      return;
    }

    async function findClassroom() {
      try {
        const response = await fetch('/api/health', {
          cache: 'no-store',
          redirect: 'error',
          signal: controller.signal,
        });
        if (!response.ok) return;
        const health = await response.json();
        if (health?.ok === true && health.name === 'French Classroom Server') openClasses();
      } catch {
        // The standalone site can still connect to a classroom server manually.
      }
    }

    void findClassroom();
    return () => controller.abort();
  }, [backendUrl, certTrusted, invite, joinCode, markCertTrusted, navigate, setConnection]);

  function connect(url: string) {
    if (!url.trim()) return;
    try {
      const parsed=new URL(url)
      if(parsed.protocol!=='https:'||parsed.username||parsed.password||parsed.search||parsed.hash)throw Error()
    } catch {setError('Enter an HTTPS classroom server address.');return}
    if(invite===url && joinCode !== null){
      sessionStorage.setItem('join:'+url.replace(/\/+$/,''),joinCode)
      if(backendUrl===url && certTrusted){navigate('/classes');return}
    }
    setConnection(url);
    setError(null);
  }

  async function checkTrust() {
    setChecking(true);
    setError(null);
    try {
      await classroomApi.health();
      markCertTrusted();
      navigate('/classes/auth');
    } catch (err) {
      setError(
        err instanceof ClassroomApiError && err.status === 0
          ? "Still can't reach it — make sure you clicked through the warning in the tab that opened, and double-check the address (including https:// and the port)."
          : 'Something went wrong reaching the server.'
      );
    } finally {
      setChecking(false);
    }
  }

  if (backendUrl && !certTrusted && (!invite||backendUrl===invite)) {
    return (
      <div className="max-w-xl mx-auto px-4 py-10">
        <div>
          <h1 className="text-3xl font-bold text-primary mb-1">Trust this server</h1>
          <p className="text-secondary text-sm font-display italic">Une seule fois.</p>
        </div>

        <div
          className="card p-5 mt-6 space-y-4"
        >
          <div className="flex items-start gap-3">
            <span
              className="w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0"
              style={{ backgroundColor: 'var(--accent-tint)' }}
            >
              <ShieldCheck size={17} style={{ color: 'var(--accent)' }} />
            </span>
            <div>
              <p className="text-sm font-semibold text-primary">{backendUrl}</p>
              <p className="text-xs text-muted mt-1 leading-relaxed">
                This classroom server uses a self-signed certificate, which is completely normal for a
                self-hosted class — your browser just doesn't recognize it yet. Open it once below and
                click through your browser's warning. You'll only need to do this once per device.
              </p>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <a
              href={`${backendUrl}/api/health`}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-secondary text-sm flex-1 justify-center"
            >
              <ExternalLink size={14} /> Open server page
            </a>
            <Button onClick={checkTrust} disabled={checking} className="flex-1">
              {checking ? 'Checking…' : "I trusted it — Continue"}
            </Button>
          </div>

          {error && (
            <p className="text-xs" style={{ color: 'var(--danger)' }}>
              {error}
            </p>
          )}

          <button
            onClick={forgetBackend}
            className="text-xs text-muted hover:underline cursor-pointer"
            style={{ background: 'transparent', border: 'none' }}
          >
            Use a different server address
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-xl mx-auto px-4 py-10">
      <div className="line">
        <div><h1 className="text-4xl mb-1">Join a class</h1>
        <p className="text-secondary">Connect to your school’s classroom server.</p></div>
        <i className="art art2"/>
      </div>
      <div
        className="card p-5 mt-6 space-y-4"
      >
        <div className="flex items-start gap-3">
          <span
            className="w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0"
            style={{ backgroundColor: 'var(--accent-tint)' }}
          >
            <ServerCog size={17} style={{ color: 'var(--accent)' }} />
          </span>
          <p className="text-sm text-secondary leading-relaxed">
            Enter the address your teacher shared. Teaching a class?{' '}
            <a
              href="https://github.com/Earth1283/french-website/blob/main/server/SETUP.md"
              target="_blank"
              rel="noopener noreferrer"
              style={{ color: 'var(--accent)' }}
            >
              Setting one up for the first time? Read the setup guide.
            </a>
          </p>
        </div>

        {error&&<p role="alert">{error}</p>}
        {invite&&<p>Confirm this server address with your teacher before signing in.</p>}
        <input
          value={urlDraft}
          onChange={(e) => setUrlDraft(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && connect(urlDraft)}
          placeholder="https://192.168.1.42:8443"
          className="ios-input py-2.5 text-sm"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
        />
        <Button onClick={() => connect(urlDraft)} disabled={!urlDraft.trim()} className="w-full">
          Connect <ArrowRight size={16} />
        </Button>

        {recentBackendUrls.length > 0 && (
          <div className="pt-2" style={{ borderTop: '0.5px solid var(--hairline)' }}>
            <p className="text-xs text-muted mb-2">Recent servers</p>
            <div className="flex flex-wrap gap-2">
              {recentBackendUrls.map((url) => (
                <button
                  key={url}
                  onClick={() => connect(url)}
                  className="chip cursor-pointer"
                  style={{ border: 'none' }}
                >
                  {url}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
