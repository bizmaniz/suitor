import { ClipboardEvent, FormEvent, KeyboardEvent, useCallback, useEffect, useRef, useState } from 'react';
import {
  Archive,
  Award,
  BookOpen,
  BriefcaseBusiness,
  Compass,
  Inbox,
  LayoutGrid,
  LineChart,
  MessageSquare,
  Paperclip,
  Send,
  Settings2,
  X,
} from 'lucide-react';
import {
  BootstrapPayload,
  Capture,
  ChatAttachment,
  ChatEntry,
  request,
  storeToken,
  streamChat,
  uploadChatAttachment,
} from './api';
import { OnboardingWizard } from './OnboardingWizard';
import {
  ApplicationsView,
  CaptureView,
  JobBoardView,
  ResumeStudioView,
  ScansView,
} from './WorkspacesWork';
import {
  AssessmentsView,
  LearningView,
  ReferenceView,
  SettingsView,
} from './WorkspacesKnowledgeSystem';

export type WorkspaceView =
  | 'board'
  | 'applications'
  | 'scans'
  | 'capture'
  | 'resume'
  | 'learning'
  | 'assessments'
  | 'reference'
  | 'settings';

function Login({ onSuccess }: { onSuccess: () => Promise<void> }) {
  const [token, setToken] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ token: token.trim() }),
      });
      if (!response.ok) {
        throw new Error(
          response.status === 429
            ? 'Too many unlock attempts. Wait a few minutes and try again.'
            : 'App token did not match.'
        );
      }
      storeToken(token.trim());
      await onSuccess();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not unlock Suitor.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="native-login" id="loginDialog">
      <form onSubmit={submit}>
        <div className="native-mark">S</div>
        <p>Local-first career workspace</p>
        <h1>Unlock Suitor</h1>
        <small className="muted-copy">
          Paste the token from <code>.suitor-runtime/local.app-token</code> (or your profile&apos;s <code>.app-token</code> file).
        </small>
        <label>
          Local app token
          <input
            autoFocus
            type="password"
            value={token}
            onChange={e => setToken(e.target.value)}
            placeholder="Paste local.app-token"
          />
        </label>
        {error && (
          <div role="alert" className="native-error">
            {error}
          </div>
        )}
        <button type="submit" disabled={busy || !token.trim()}>
          {busy ? 'Unlocking...' : 'Unlock Suitor'}
        </button>
      </form>
    </main>
  );
}

export function ChatPanel({
  assistant,
  initial,
  activeView,
  onComplete,
  onHide,
  onOpen,
}: {
  assistant: string;
  initial: ChatEntry[];
  activeView: WorkspaceView;
  onComplete: () => Promise<void>;
  onHide: () => void;
  onOpen: () => void;
}) {
  const [entries, setEntries] = useState<ChatEntry[]>(initial);
  const [message, setMessage] = useState('');
  const [attachments, setAttachments] = useState<Array<ChatAttachment & { previewUrl?: string }>>([]);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [clearing, setClearing] = useState(false);
  const logRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setEntries(initial);
  }, [initial]);

  useEffect(() => {
    const log = logRef.current;
    if (!log) return;
    if (typeof log.scrollTo === 'function') log.scrollTo({ top: log.scrollHeight });
    else log.scrollTop = log.scrollHeight;
  }, [entries]);

  useEffect(() => {
    const receiveDraft = (event: Event) => {
      const text = String((event as CustomEvent<string>).detail || '').trim();
      if (text) {
        onOpen();
        setMessage(text);
      }
    };
    window.addEventListener('suitor:chat-draft', receiveDraft);
    return () => window.removeEventListener('suitor:chat-draft', receiveDraft);
  }, [onOpen]);

  async function addFiles(files: File[]) {
    if (!files.length || uploading) return;
    setUploading(true);
    for (const source of files) {
      const isImage = source.type.startsWith('image/');
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      const ext = source.type === 'image/jpeg' ? 'jpg' : source.type.split('/')[1] || 'png';
      const file =
        isImage && (!source.name || /^image\./i.test(source.name))
          ? new File([source], `pasted-screenshot-${stamp}.${ext}`, { type: source.type })
          : source;
      try {
        const uploaded = await uploadChatAttachment(file);
        setAttachments(curr => [...curr, { ...uploaded, previewUrl: isImage ? URL.createObjectURL(file) : undefined }]);
      } catch (reason) {
        setEntries(curr => [
          ...curr,
          { role: 'system', message: reason instanceof Error ? reason.message : `Could not attach ${file.name}.` },
        ]);
      }
    }
    setUploading(false);
    if (fileRef.current) fileRef.current.value = '';
  }

  function removeAttachment(index: number) {
    setAttachments(curr => {
      const target = curr[index];
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return curr.filter((_, idx) => idx !== index);
    });
  }

  function paste(event: ClipboardEvent<HTMLTextAreaElement>) {
    const files = Array.from(event.clipboardData?.items || [])
      .filter(item => item.kind === 'file' && String(item.type || '').startsWith('image/'))
      .map(item => item.getAsFile())
      .filter((file): file is File => Boolean(file));
    if (!files.length) return;
    event.preventDefault();
    void addFiles(files);
  }

  async function send() {
    const text = message.trim();
    if ((!text && !attachments.length) || busy || uploading) return;
    const pending = attachments.map(({ previewUrl: _p, ...att }) => att);
    const display = text || `Attached ${attachments.map(item => item.name).join(', ')}`;
    setMessage('');
    setBusy(true);
    setEntries(curr => [...curr, { role: 'user', message: display }, { role: 'assistant', message: '' }]);
    try {
      const final = await streamChat(text, pending, activeView, partial =>
        setEntries(curr => [...curr.slice(0, -1), { role: 'assistant', message: partial }])
      );
      setEntries(curr => [...curr.slice(0, -1), { role: 'assistant', message: final }]);
      attachments.forEach(item => {
        if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
      });
      setAttachments([]);
    } catch (reason) {
      setEntries(curr => [
        ...curr.slice(0, -1),
        { role: 'assistant', message: reason instanceof Error ? reason.message : 'Assistant request failed.' },
      ]);
      setMessage(text);
    } finally {
      setBusy(false);
      await onComplete();
    }
  }

  async function clearChat() {
    if (busy || clearing) return;
    setClearing(true);
    try {
      await request('/api/history/clear', { method: 'POST', body: '{}' });
      setEntries([{ role: 'system', message: 'Chat session cleared. Applications, scans, and resumes remain untouched.' }]);
    } catch (reason) {
      setEntries(curr => [
        ...curr,
        { role: 'system', message: reason instanceof Error ? reason.message : 'Could not clear chat.' },
      ]);
    } finally {
      setClearing(false);
    }
  }

  function keyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void send();
    }
  }

  return (
    <aside className="native-chat" id="nativeAssistantPanel">
      <header>
        <div>
          <span>Operating partner</span>
          <h2>{assistant}</h2>
        </div>
        <div className="native-chat-header-actions">
          <button type="button" onClick={onHide} aria-label="Hide assistant">
            Hide
          </button>
          <button type="button" onClick={() => void clearChat()} disabled={busy || clearing}>
            {clearing ? 'Clearing' : 'Clear chat'}
          </button>
        </div>
      </header>
      <div className="native-chat-log" ref={logRef}>
        {entries.slice(-30).map((entry, idx) => (
          <article className={entry.role} key={`${entry.at || idx}-${idx}`}>
            {entry.message || (
              <span className="native-thinking">
                Thinking<i /><i /><i />
              </span>
            )}
          </article>
        ))}
        {!entries.length && (
          <article className="system">
            Ask {assistant} to evaluate a pasted JD, log an application update, draft outreach, or run a verified scan.
          </article>
        )}
      </div>
      <footer>
        {attachments.length > 0 && (
          <div className="native-chat-attachments">
            {attachments.map((item, idx) => (
              <span key={`${item.path}-${idx}`}>
                {item.previewUrl ? <img src={item.previewUrl} alt="" /> : <Paperclip size={14} />}
                <b>{item.name}</b>
                <button type="button" onClick={() => removeAttachment(idx)} aria-label={`Remove ${item.name}`}>
                  <X size={13} />
                </button>
              </span>
            ))}
          </div>
        )}
        <input
          ref={fileRef}
          className="native-file-input"
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif,.pdf,.doc,.docx,.txt,.md"
          multiple
          onChange={e => void addFiles(Array.from(e.target.files || []))}
        />
        <button
          className="native-chat-attach"
          type="button"
          onClick={() => fileRef.current?.click()}
          disabled={busy || uploading}
          aria-label="Attach screenshot or file"
        >
          <Paperclip size={17} />
        </button>
        <textarea
          value={message}
          onChange={e => setMessage(e.target.value)}
          onKeyDown={keyDown}
          onPaste={paste}
          placeholder={`Ask ${assistant} about a role, JD, or next move...`}
          rows={3}
        />
        <button
          className="native-chat-send"
          type="button"
          onClick={() => void send()}
          disabled={busy || uploading || (!message.trim() && !attachments.length)}
          aria-label="Send message"
        >
          <Send size={17} />
        </button>
      </footer>
    </aside>
  );
}

export function App() {
  const [data, setData] = useState<BootstrapPayload | null>(null);
  const [view, setView] = useState<WorkspaceView>('applications');
  const [authNeeded, setAuthNeeded] = useState(false);
  const [booting, setBooting] = useState(true);
  const [error, setError] = useState('');
  const [forceWizard, setForceWizard] = useState(false);
  const [tailorPrefill, setTailorPrefill] = useState<{ company: string; role: string; jdText?: string } | null>(null);
  const [chatOpen, setChatOpen] = useState(() => {
    const saved = localStorage.getItem('suitorChatCollapsed');
    if (saved === 'true') return false;
    if (saved === 'false') return typeof window !== 'undefined' ? window.innerWidth >= 1280 : true;
    return typeof window !== 'undefined' ? window.innerWidth >= 1280 : true;
  });
  const [theme, setTheme] = useState<'dark' | 'light'>(() =>
    localStorage.getItem('suitorTheme') === 'light' ? 'light' : 'dark'
  );

  const openChat = useCallback(() => {
    setChatOpen(true);
    localStorage.setItem('suitorChatCollapsed', 'false');
  }, []);
  const hideChat = useCallback(() => {
    setChatOpen(false);
    localStorage.setItem('suitorChatCollapsed', 'true');
  }, []);

  const load = useCallback(async () => {
    try {
      const payload = await request<BootstrapPayload>('/api/bootstrap');
      setData(payload);
      setAuthNeeded(false);
      setError('');
    } catch (reason) {
      const err = reason as Error & { status?: number };
      if (err.status === 401) {
        setAuthNeeded(true);
      } else {
        setError(err.message || 'Could not connect to Suitor.');
      }
    } finally {
      setBooting(false);
    }
  }, []);

  useEffect(() => {
    document.body.classList.toggle('dark', theme === 'dark');
    localStorage.setItem('suitorTheme', theme);
  }, [theme]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const onOpenTailor = (event: Event) => {
      const detail = (event as CustomEvent<{ company: string; role: string; jdText?: string }>).detail;
      if (detail) {
        setTailorPrefill(detail);
        setView('resume');
      }
    };
    const onDataChanged = () => void load();
    window.addEventListener('suitor:open-tailor', onOpenTailor);
    window.addEventListener('suitor:data-changed', onDataChanged);
    return () => {
      window.removeEventListener('suitor:open-tailor', onOpenTailor);
      window.removeEventListener('suitor:data-changed', onDataChanged);
    };
  }, [load]);

  async function refreshCaptures() {
    const payload = await request<{ captures: Capture[] }>('/api/captures');
    setData(curr => (curr ? { ...curr, captures: payload.captures } : curr));
  }

  if (authNeeded) return <Login onSuccess={load} />;
  if (error) {
    return (
      <main className="native-login">
        <form
          onSubmit={e => {
            e.preventDefault();
            void load();
          }}
        >
          <div className="native-mark">S</div>
          <h1>Connection Issue</h1>
          <div className="native-error" role="alert">{error}</div>
          <button type="submit">Retry Connection</button>
        </form>
      </main>
    );
  }
  if (booting || !data) {
    return (
      <main className="react-boot" aria-live="polite">
        <div className="react-boot-mark">S</div>
        <div>
          <p>Suitor</p>
          <h1>Preparing your workspace</h1>
          <span className="react-boot-progress"><i /></span>
        </div>
      </main>
    );
  }

  if (!data.onboarding?.onboarded || forceWizard) {
    return (
      <OnboardingWizard
        canCancel={Boolean(data.onboarding?.onboarded)}
        onCancel={() => setForceWizard(false)}
        onComplete={async () => {
          setForceWizard(false);
          await load();
        }}
      />
    );
  }

  const navItems: Array<{ key: WorkspaceView; label: string; icon: typeof LayoutGrid; group: 'Work' | 'Knowledge' | 'System' }> = [
    { key: 'applications', label: 'Applications', icon: BriefcaseBusiness, group: 'Work' },
    { key: 'board', label: 'Job Board', icon: LayoutGrid, group: 'Work' },
    { key: 'scans', label: 'Scans', icon: Compass, group: 'Work' },
    { key: 'capture', label: 'Capture', icon: Inbox, group: 'Work' },
    { key: 'resume', label: 'Resume Studio', icon: Archive, group: 'Work' },
    { key: 'learning', label: 'Learning', icon: LineChart, group: 'Knowledge' },
    { key: 'assessments', label: 'Assessments', icon: Award, group: 'Knowledge' },
    { key: 'reference', label: 'Reference', icon: BookOpen, group: 'Knowledge' },
    { key: 'settings', label: 'Settings', icon: Settings2, group: 'System' },
  ];

  return (
    <div className={`native-shell ${chatOpen ? 'chat-open' : 'chat-closed'}`}>
      <nav aria-label="Primary workspaces">
        <div className="native-brand">
          <div>{data.candidateInitials || 'S'}</div>
          <span>
            <strong>Suitor</strong>
            <small>{data.candidate}</small>
          </span>
        </div>
        {navItems.map(item => {
          const Icon = item.icon;
          return (
            <button
              key={item.key}
              type="button"
              data-view={item.key}
              className={view === item.key ? 'active' : ''}
              onClick={() => setView(item.key)}
            >
              <Icon size={17} />
              <span>{item.label}</span>
            </button>
          );
        })}
        <div className="native-target">
          <span>Target Focus</span>
          <strong>{data.lockedTarget}</strong>
          <small>
            {data.compSummary}
            {data.locationSummary ? ` · ${data.locationSummary}` : ''}
          </small>
        </div>
      </nav>

      <main>
        {view === 'board' && <JobBoardView />}
        {view === 'applications' && <ApplicationsView cards={data.trackerCards || []} onChanged={load} />}
        {view === 'scans' && <ScansView />}
        {view === 'capture' && <CaptureView captures={data.captures || []} refresh={refreshCaptures} />}
        {view === 'resume' && (
          <ResumeStudioView
            initialMaster={data.masterResume}
            initialPreview={data.resumePreview || ''}
            prefill={tailorPrefill}
          />
        )}
        {view === 'learning' && <LearningView initial={data.learningSummary} />}
        {view === 'assessments' && <AssessmentsView initial={data.assessments} />}
        {view === 'reference' && <ReferenceView />}
        {view === 'settings' && (
          <SettingsView
            connections={data.connections}
            theme={theme}
            onToggleTheme={() => setTheme(t => (t === 'dark' ? 'light' : 'dark'))}
            onOpenWizard={() => setForceWizard(true)}
            onChanged={load}
          />
        )}
      </main>

      <ChatPanel
        assistant={data.assistantName || 'Assistant'}
        initial={data.chatHistory || []}
        activeView={view}
        onComplete={load}
        onHide={hideChat}
        onOpen={openChat}
      />
      <button
        className="native-chat-launcher"
        type="button"
        onClick={openChat}
        aria-expanded={chatOpen}
        aria-controls="nativeAssistantPanel"
      >
        <MessageSquare size={17} /> {data.assistantName || 'Assistant'}
      </button>
    </div>
  );
}
