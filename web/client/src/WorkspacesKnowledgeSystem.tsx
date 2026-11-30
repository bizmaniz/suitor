import { FormEvent, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Database,
  Download,
  FileText,
  KeyRound,
  Moon,
  Plus,
  RefreshCw,
  Sliders,
  Sun,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  AssessmentItem,
  ConnectionStatus,
  LearningSummary,
  SourceAuditSummary,
  download,
  readFileAsDataUrl,
  request,
} from './api';

/* ============================================================================
 * 6. LEARNING INSIGHTS WORKSPACE (#learningView)
 * ========================================================================== */
export function LearningView({ initial }: { initial?: LearningSummary }) {
  const [summary, setSummary] = useState<LearningSummary | null>(initial || null);
  const [audit, setAudit] = useState<SourceAuditSummary | null>(initial?.sourceAudit || null);
  const [runningAudit, setRunningAudit] = useState(false);
  const [notice, setNotice] = useState('');

  async function refresh() {
    try {
      const [learnRes, auditRes] = await Promise.all([
        request<LearningSummary>('/api/learning-summary'),
        request<{ audit: SourceAuditSummary | null }>('/api/source-tuning/audit'),
      ]);
      setSummary(learnRes);
      setAudit(auditRes.audit || learnRes.sourceAudit || null);
    } catch (reason) {
      setNotice(reason instanceof Error ? reason.message : 'Could not refresh Learning Insights.');
    }
  }

  useEffect(() => {
    void refresh();
  }, []);

  async function triggerSourceAudit() {
    setRunningAudit(true);
    setNotice('');
    try {
      const res = await request<{ audit: SourceAuditSummary }>('/api/source-tuning/audit', {
        method: 'POST',
        body: JSON.stringify({ includeWebsearch: false }),
      });
      setAudit(res.audit);
      await refresh();
      setNotice('Source audit completed.');
    } catch (reason) {
      setNotice(reason instanceof Error ? reason.message : 'Source audit failed.');
    } finally {
      setRunningAudit(false);
    }
  }

  const sourceCounts = summary?.tracker?.sourceCounts || [];
  const cohort = summary?.cohortConversion;

  return (
    <section className="native-view active" id="learningView">
      <header className="native-view-head">
        <div>
          <span>Learning Insights</span>
          <h2>Cohort Conversion &amp; Source Yield</h2>
        </div>
        <div className="head-actions">
          <button type="button" className="primary-btn" onClick={() => void triggerSourceAudit()} disabled={runningAudit}>
            <Sliders size={16} /> {runningAudit ? 'Auditing Sources...' : 'Run Source Audit'}
          </button>
          <button type="button" className="quiet-button" onClick={() => void refresh()}>
            <RefreshCw size={16} /> Refresh
          </button>
        </div>
      </header>

      {notice && <p className="native-notice">{notice}</p>}

      <div className="native-metrics">
        <article>
          <span>Tracked Roles</span>
          <strong>{summary?.tracker?.totalCards || 0}</strong>
        </article>
        <article>
          <span>Recent Open (&lt;{cohort?.staleWindowDays || 21}d)</span>
          <strong>{cohort?.recentOpen || 0}</strong>
        </article>
        <article>
          <span>Stale Silent ({cohort?.staleWindowDays || 21}d+)</span>
          <strong>{cohort?.staleNoResponse || 0}</strong>
        </article>
        <article>
          <span>Interviews &amp; Offers</span>
          <strong>{cohort?.interviewsOrOffers || 0}</strong>
        </article>
        <article>
          <span>Durable Scan Decisions</span>
          <strong>{summary?.scanDecisions?.totalDecisions || 0}</strong>
        </article>
        <article>
          <span>Shortlist Floor</span>
          <strong>{summary?.shortlistFloor || 75}</strong>
        </article>
      </div>

      {cohort?.cautions?.length ? (
        <div className="caution-banner">
          <AlertTriangle size={17} />
          <ul>
            {cohort.cautions.map(c => <li key={c}>{c}</li>)}
          </ul>
        </div>
      ) : null}

      <div className="native-two-col">
        <section className="panel-box" id="learningSources">
          <h3>Application Sources</h3>
          {sourceCounts.length ? (
            <div className="kv-list">
              {sourceCounts.map(item => (
                <div key={item.name} className="kv-row">
                  <strong>{item.name}</strong>
                  <span>{item.count} {item.count === 1 ? 'application' : 'applications'}</span>
                </div>
              ))}
            </div>
          ) : (
            <p className="muted-copy">Log submitted applications with a source to measure channel yield.</p>
          )}
        </section>

        <section className="panel-box">
          <h3>Operating Guidance</h3>
          {summary?.guidance?.length ? (
            <ul className="guidance-list">
              {summary.guidance.map(g => <li key={g}>{g}</li>)}
            </ul>
          ) : (
            <p className="muted-copy">Guidance updates automatically as applications mature past 21 days.</p>
          )}
        </section>
      </div>

      {cohort?.bySource?.length ? (
        <section className="panel-box panel-spaced">
          <h3>21-Day Mature Cohort Conversion by Source</h3>
          <div className="table-scroll">
            <table className="suitor-table">
              <thead>
                <tr>
                  <th>Source</th>
                  <th>Submitted</th>
                  <th>Recent (&lt;21d)</th>
                  <th>Stale Silent</th>
                  <th>Interviews / Offers</th>
                  <th>Response %</th>
                  <th>Silent %</th>
                </tr>
              </thead>
              <tbody>
                {cohort.bySource.map(row => (
                  <tr key={row.source}>
                    <td><strong>{row.source}</strong></td>
                    <td>{row.totalSubmitted}</td>
                    <td>{row.recentOpen}</td>
                    <td>{row.staleNoResponse}</td>
                    <td>{row.interviewsOrOffers}</td>
                    <td>{row.responseRate}%</td>
                    <td>{row.silentRate}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {audit && (
        <section className="panel-box panel-spaced">
          <h3>Latest Source Audit ({new Date(audit.generatedAt).toLocaleString()})</h3>
          <p className="muted-copy">
            Scanned {audit.companiesScanned} targets · {audit.totalFound} postings found · {audit.freshCount} fresh · {audit.totalFilteredComp} filtered on compensation.
          </p>
          {audit.nextActions?.length > 0 && (
            <ul className="guidance-list">
              {audit.nextActions.map(act => (
                <li key={act.id}><strong>{act.title}:</strong> {act.detail}</li>
              ))}
            </ul>
          )}
        </section>
      )}
    </section>
  );
}

/* ============================================================================
 * 7. ASSESSMENTS WORKSPACE (#assessmentsView)
 * ========================================================================== */
export function AssessmentsView({ initial }: { initial?: AssessmentItem[] }) {
  const [files, setFiles] = useState<AssessmentItem[]>(initial || []);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const uploadRef = useRef<HTMLInputElement>(null);

  async function refresh() {
    try {
      const res = await request<{ files: AssessmentItem[] }>('/api/assessments');
      setFiles(res.files || []);
    } catch (reason) {
      setNotice(reason instanceof Error ? reason.message : 'Could not load assessments.');
    }
  }

  useEffect(() => {
    void refresh();
  }, []);

  async function uploadAssessment(file?: File) {
    if (!file) return;
    setBusy(true);
    setNotice('');
    try {
      const dataUrl = await readFileAsDataUrl(file);
      const res = await request<{ files: AssessmentItem[] }>('/api/assessments/upload', {
        method: 'POST',
        body: JSON.stringify({ name: file.name, dataUrl }),
      });
      setFiles(res.files || []);
      setNotice(`Uploaded ${file.name}.`);
    } catch (reason) {
      setNotice(reason instanceof Error ? reason.message : 'Upload failed.');
    } finally {
      setBusy(false);
      if (uploadRef.current) uploadRef.current.value = '';
    }
  }

  return (
    <section className="native-view active" id="assessmentsView">
      <header className="native-view-head">
        <div>
          <span>Assessments</span>
          <h2>Work-Style &amp; Strengths Context</h2>
        </div>
        <div className="head-actions">
          <input
            ref={uploadRef}
            hidden
            type="file"
            accept=".pdf,.docx,.md,.txt"
            onChange={e => void uploadAssessment(e.target.files?.[0])}
          />
          <button type="button" className="primary-btn" onClick={() => uploadRef.current?.click()} disabled={busy}>
            <Upload size={16} /> {busy ? 'Uploading...' : 'Upload Assessment'}
          </button>
          <button type="button" className="quiet-button" onClick={() => void refresh()}>
            <RefreshCw size={16} /> Refresh
          </button>
        </div>
      </header>

      <p className="muted-copy panel-spaced">
        Optional CliftonStrengths, Hogan, DISC, or working-style notes provide soft environment-fit context for chat and interview prep—never hard rejection gates.
      </p>

      {notice && <p className="native-notice">{notice}</p>}

      <div className="native-card-grid panel-spaced">
        {files.map(item => (
          <article className="native-job-card" key={item.path || item.name}>
            <div className="native-card-head">
              <div>
                <span>Assessment File</span>
                <h3>{item.name}</h3>
              </div>
            </div>
            {item.summary && <p className="native-next-action">{item.summary}</p>}
            {item.downloadPath && (
              <footer className="card-footer-actions">
                <button
                  type="button"
                  onClick={() => void download(`/api/download?path=${encodeURIComponent(item.downloadPath || '')}`, item.name)}
                >
                  <Download size={15} /> Download
                </button>
              </footer>
            )}
          </article>
        ))}
      </div>

      {!files.length && <div className="native-empty panel-spaced">No assessment documents uploaded yet.</div>}
    </section>
  );
}

/* ============================================================================
 * 8. REFERENCE DOCS WORKSPACE (#referenceView)
 * ========================================================================== */
export function ReferenceView() {
  const [docKey, setDocKey] = useState<'profile' | 'scanPrompt' | 'intake' | 'intakeMethodology'>('profile');
  const [markdown, setMarkdown] = useState('');
  const [docPath, setDocPath] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    void (async () => {
      try {
        const res = await request<{ path: string; markdown: string }>(`/api/doc?name=${encodeURIComponent(docKey)}`);
        setMarkdown(res.markdown || '');
        setDocPath(res.path || '');
      } catch (reason) {
        setMarkdown(reason instanceof Error ? reason.message : 'Document not generated yet.');
        setDocPath('');
      } finally {
        setLoading(false);
      }
    })();
  }, [docKey]);

  return (
    <section className="native-view active" id="referenceView">
      <header className="native-view-head">
        <div>
          <span>Reference</span>
          <h2>Generated Profile Artifacts</h2>
        </div>
        <div className="segmented-toggle">
          <button type="button" className={docKey === 'profile' ? 'active' : ''} onClick={() => setDocKey('profile')}>
            <BookOpen size={14} /> Search Profile
          </button>
          <button type="button" className={docKey === 'scanPrompt' ? 'active' : ''} onClick={() => setDocKey('scanPrompt')}>
            <FileText size={14} /> Scan Prompt
          </button>
          <button type="button" className={docKey === 'intake' ? 'active' : ''} onClick={() => setDocKey('intake')}>
            Intake Status
          </button>
        </div>
      </header>

      <section className="panel-box panel-spaced">
        {docPath && <small className="muted-copy">{docPath}</small>}
        <pre className="doc-markdown-view">{loading ? 'Loading document...' : markdown}</pre>
      </section>
    </section>
  );
}

/* ============================================================================
 * 9. SETTINGS & SYSTEM CONTROLS WORKSPACE (#settingsView)
 * Note: System controls only — never duplicate capture or knowledge workspaces here.
 * ========================================================================== */
type TargetCompanyRow = {
  name: string;
  boards: Array<{ url: string; provider: string }>;
};

export function SettingsView({
  connections,
  theme,
  onToggleTheme,
  onOpenWizard,
  onChanged,
}: {
  connections?: ConnectionStatus;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  onOpenWizard: () => void;
  onChanged: () => Promise<void>;
}) {
  const [provider, setProvider] = useState<'openai' | 'anthropic' | 'cursor'>('openai');
  const [model, setModel] = useState('');
  const [cursorConfigured, setCursorConfigured] = useState(false);
  const [cursorFromEnv, setCursorFromEnv] = useState(false);
  const [cursorHint, setCursorHint] = useState('');
  const [cursorKeyInput, setCursorKeyInput] = useState('');

  const [adzunaEnabled, setAdzunaEnabled] = useState(false);
  const [adzunaConfigured, setAdzunaConfigured] = useState(false);
  const [adzunaHint, setAdzunaHint] = useState('');
  const [adzunaAppId, setAdzunaAppId] = useState('');
  const [adzunaAppKey, setAdzunaAppKey] = useState('');
  const [adzunaSearch, setAdzunaSearch] = useState({ what: '', where: 'Remote', country: 'us' });

  const [companies, setCompanies] = useState<TargetCompanyRow[]>([]);
  const [newCompanyName, setNewCompanyName] = useState('');
  const [newCompanyBoard, setNewCompanyBoard] = useState('');

  const [providersMap, setProvidersMap] = useState<Record<string, boolean>>({});
  const [providerFilter, setProviderFilter] = useState('');
  const [rssFeedsText, setRssFeedsText] = useState('');
  const [notice, setNotice] = useState('');

  async function loadSettings() {
    try {
      const [ob, cur, adz, tc] = await Promise.all([
        request<{
          config: {
            llm?: { provider?: string; model?: string; cursorModel?: string };
            connections?: { providers?: Record<string, boolean>; rssFeeds?: string[] };
          };
        }>('/api/onboarding'),
        request<{ configured: boolean; fromEnvironment: boolean; hint: string }>('/api/cursor'),
        request<{
          enabled: boolean;
          configured: boolean;
          appIdHint: string;
          search: { what: string; where: string; country: string };
        }>('/api/adzuna'),
        request<{ companies: TargetCompanyRow[] }>('/api/target-companies'),
      ]);
      const p = String(ob.config?.llm?.provider || 'openai').toLowerCase();
      setProvider(p === 'cursor' ? 'cursor' : p === 'anthropic' ? 'anthropic' : 'openai');
      setModel(p === 'cursor' ? ob.config?.llm?.cursorModel || '' : ob.config?.llm?.model || '');
      setProvidersMap(ob.config?.connections?.providers || {});
      setRssFeedsText((ob.config?.connections?.rssFeeds || []).join('\n'));

      setCursorConfigured(cur.configured);
      setCursorFromEnv(cur.fromEnvironment);
      setCursorHint(cur.hint || '');

      setAdzunaEnabled(adz.enabled);
      setAdzunaConfigured(adz.configured);
      setAdzunaHint(adz.appIdHint || '');
      setAdzunaSearch(adz.search || { what: '', where: 'Remote', country: 'us' });

      setCompanies(tc.companies || []);
    } catch (reason) {
      setNotice(reason instanceof Error ? reason.message : 'Could not load settings.');
    }
  }

  useEffect(() => {
    void loadSettings();
  }, []);

  async function saveLlmSettings(event: FormEvent) {
    event.preventDefault();
    setNotice('');
    try {
      const llmPatch: Record<string, string> = { provider };
      if (provider === 'cursor') llmPatch.cursorModel = model.trim();
      else llmPatch.model = model.trim();
      await request('/api/onboarding', {
        method: 'POST',
        body: JSON.stringify({ llm: llmPatch }),
      });
      if (cursorKeyInput.trim()) {
        const res = await request<{ configured: boolean; hint: string }>('/api/cursor', {
          method: 'POST',
          body: JSON.stringify({ apiKey: cursorKeyInput.trim() }),
        });
        setCursorConfigured(res.configured);
        setCursorHint(res.hint || '');
        setCursorKeyInput('');
      }
      setNotice('AI provider settings saved.');
      await onChanged();
    } catch (reason) {
      setNotice(reason instanceof Error ? reason.message : 'Could not save AI provider settings.');
    }
  }

  async function clearCursorKey() {
    const res = await request<{ configured: boolean; hint: string }>('/api/cursor', {
      method: 'POST',
      body: JSON.stringify({ clear: true }),
    });
    setCursorConfigured(res.configured);
    setCursorHint(res.hint || '');
    setNotice('Stored Cursor API key cleared.');
    await onChanged();
  }

  async function saveAdzuna(event: FormEvent) {
    event.preventDefault();
    setNotice('');
    try {
      const res = await request<{ configured: boolean; enabled: boolean; appIdHint: string }>('/api/adzuna', {
        method: 'POST',
        body: JSON.stringify({
          enabled: adzunaEnabled,
          ...(adzunaAppId.trim() ? { appId: adzunaAppId.trim() } : {}),
          ...(adzunaAppKey.trim() ? { appKey: adzunaAppKey.trim() } : {}),
          search: adzunaSearch,
        }),
      });
      setAdzunaConfigured(res.configured);
      setAdzunaEnabled(res.enabled);
      setAdzunaHint(res.appIdHint || '');
      setAdzunaAppId('');
      setAdzunaAppKey('');
      setNotice('Adzuna configuration saved.');
      await onChanged();
    } catch (reason) {
      setNotice(reason instanceof Error ? reason.message : 'Could not save Adzuna settings.');
    }
  }

  async function clearAdzunaKeys() {
    const res = await request<{ configured: boolean; appIdHint: string }>('/api/adzuna', {
      method: 'POST',
      body: JSON.stringify({ clear: true, enabled: false }),
    });
    setAdzunaConfigured(res.configured);
    setAdzunaEnabled(false);
    setAdzunaHint(res.appIdHint || '');
    setNotice('Stored Adzuna credentials cleared.');
  }

  async function addTargetCompany(event: FormEvent) {
    event.preventDefault();
    if (!newCompanyName.trim()) return;
    const nextPayload = [
      ...companies.map(c => ({ name: c.name, boards: c.boards.map(b => b.url) })),
      { name: newCompanyName.trim(), boards: newCompanyBoard.trim() ? [newCompanyBoard.trim()] : [] },
    ];
    try {
      const res = await request<{ companies: TargetCompanyRow[] }>('/api/target-companies', {
        method: 'POST',
        body: JSON.stringify({ companies: nextPayload }),
      });
      setCompanies(res.companies || []);
      setNewCompanyName('');
      setNewCompanyBoard('');
      setNotice('Target companies updated and portals synced.');
      await onChanged();
    } catch (reason) {
      setNotice(reason instanceof Error ? reason.message : 'Could not update target companies.');
    }
  }

  async function removeTargetCompany(name: string) {
    const nextPayload = companies
      .filter(c => c.name !== name)
      .map(c => ({ name: c.name, boards: c.boards.map(b => b.url) }));
    const res = await request<{ companies: TargetCompanyRow[] }>('/api/target-companies', {
      method: 'POST',
      body: JSON.stringify({ companies: nextPayload }),
    });
    setCompanies(res.companies || []);
    setNotice(`Removed ${name}.`);
    await onChanged();
  }

  async function saveProvidersAndFeeds() {
    const feeds = rssFeedsText
      .split(/\r?\n/)
      .map(s => s.trim())
      .filter(Boolean);
    try {
      await request('/api/onboarding', {
        method: 'POST',
        body: JSON.stringify({
          connections: {
            providers: providersMap,
            rssFeeds: feeds,
          },
        }),
      });
      setNotice('Discovery providers and RSS feeds saved.');
      await onChanged();
    } catch (reason) {
      setNotice(reason instanceof Error ? reason.message : 'Could not save provider toggles.');
    }
  }

  async function disconnectLinkedin() {
    await request('/api/connections/linkedin/disconnect', { method: 'POST', body: '{}' });
    setNotice('LinkedIn session cleared.');
    await onChanged();
  }

  async function createBackup() {
    const res = await request<{ backupPath: string }>('/api/backup', { method: 'POST', body: '{}' });
    setNotice(`SQLite backup created: ${res.backupPath}`);
  }

  const providerNames = Object.keys(providersMap)
    .sort()
    .filter(name => !providerFilter.trim() || name.toLowerCase().includes(providerFilter.trim().toLowerCase()));

  return (
    <section className="native-view active" id="settingsView">
      <header className="native-view-head">
        <div>
          <span>Settings</span>
          <h2>System &amp; Provider Controls</h2>
        </div>
        <div className="head-actions">
          <button type="button" className="quiet-button" onClick={onToggleTheme}>
            {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
            {theme === 'dark' ? 'Light Mode' : 'Dark Mode'}
          </button>
          <button type="button" className="quiet-button" onClick={onOpenWizard}>
            Setup Wizard
          </button>
        </div>
      </header>

      {notice && <p className="native-notice">{notice}</p>}

      <div className="native-two-col">
        <form className="native-form" onSubmit={saveLlmSettings}>
          <strong className="full"><KeyRound size={15} /> AI Provider &amp; Cursor SDK</strong>
          <label>
            Active AI provider
            <select
              value={provider}
              onChange={e => setProvider(e.target.value as 'openai' | 'anthropic' | 'cursor')}
            >
              <option value="openai">OpenAI Codex CLI</option>
              <option value="anthropic">Anthropic Claude Code CLI</option>
              <option value="cursor">Cursor Agent SDK</option>
            </select>
          </label>
          <label>
            Model override
            <input
              value={model}
              onChange={e => setModel(e.target.value)}
              placeholder={provider === 'cursor' ? 'composer-2.5' : provider === 'anthropic' ? 'sonnet' : 'default'}
            />
          </label>
          <label className="full">
            Cursor API Key {cursorConfigured ? `(${cursorFromEnv ? 'CURSOR_API_KEY env' : `stored: ${cursorHint}`})` : '(not configured)'}
            <input
              type="password"
              value={cursorKeyInput}
              onChange={e => setCursorKeyInput(e.target.value)}
              placeholder="Enter key to save in ACL-restricted provider-secrets.json"
              autoComplete="off"
            />
          </label>
          <div className="full inline-btn-row">
            <button type="submit">Save AI Provider</button>
            {cursorConfigured && !cursorFromEnv && (
              <button type="button" className="quiet-button" onClick={() => void clearCursorKey()}>
                Clear Cursor Key
              </button>
            )}
          </div>
        </form>

        <form className="native-form" onSubmit={saveAdzuna}>
          <strong className="full">Adzuna Job Search API</strong>
          <label className="full checkbox-line">
            <input type="checkbox" checked={adzunaEnabled} onChange={e => setAdzunaEnabled(e.target.checked)} />
            Enable Adzuna discovery ({adzunaConfigured ? `App ID ${adzunaHint}` : 'keys needed'})
          </label>
          <label>
            App ID
            <input type="password" value={adzunaAppId} onChange={e => setAdzunaAppId(e.target.value)} placeholder="Leave blank to keep stored" autoComplete="off" />
          </label>
          <label>
            App Key
            <input type="password" value={adzunaAppKey} onChange={e => setAdzunaAppKey(e.target.value)} placeholder="Leave blank to keep stored" autoComplete="off" />
          </label>
          <label>
            Keywords
            <input value={adzunaSearch.what} onChange={e => setAdzunaSearch({ ...adzunaSearch, what: e.target.value })} placeholder="Operations Director" />
          </label>
          <label>
            Location &amp; Country (2-letter)
            <div className="split-inputs">
              <input value={adzunaSearch.where} onChange={e => setAdzunaSearch({ ...adzunaSearch, where: e.target.value })} placeholder="Remote" />
              <input value={adzunaSearch.country} onChange={e => setAdzunaSearch({ ...adzunaSearch, country: e.target.value })} maxLength={2} placeholder="us" />
            </div>
          </label>
          <div className="full inline-btn-row">
            <button type="submit">Save Adzuna</button>
            {adzunaConfigured && (
              <button type="button" className="quiet-button" onClick={() => void clearAdzunaKeys()}>
                Clear Adzuna Keys
              </button>
            )}
          </div>
        </form>
      </div>

      <section className="panel-box panel-spaced">
        <h3>Target Companies &amp; Direct ATS Boards ({companies.length})</h3>
        <form className="timeline-add-row" onSubmit={addTargetCompany}>
          <input value={newCompanyName} onChange={e => setNewCompanyName(e.target.value)} placeholder="Company name (e.g. Stripe)" />
          <input value={newCompanyBoard} onChange={e => setNewCompanyBoard(e.target.value)} placeholder="Optional careers/ATS URL (https://boards.greenhouse.io/stripe)" />
          <button type="submit" className="primary-btn" disabled={!newCompanyName.trim()}>
            <Plus size={15} /> Add Target
          </button>
        </form>
        <div className="kv-list">
          {companies.map(c => (
            <div key={c.name} className="kv-row">
              <div>
                <strong>{c.name}</strong>
                {c.boards.map(b => (
                  <span key={b.url} className="pill-tag">{b.provider}: {b.url}</span>
                ))}
              </div>
              <button type="button" className="quiet-button" onClick={() => void removeTargetCompany(c.name)} aria-label={`Remove ${c.name}`}>
                <Trash2 size={14} />
              </button>
            </div>
          ))}
          {!companies.length && <p className="muted-copy">No target companies configured yet.</p>}
        </div>
      </section>

      <section className="panel-box panel-spaced">
        <div className="lanes-head">
          <h3>Job Discovery Providers ({providerNames.length}) &amp; Custom RSS</h3>
          <input
            value={providerFilter}
            onChange={e => setProviderFilter(e.target.value)}
            placeholder="Filter 34 providers..."
            aria-label="Filter providers"
          />
        </div>
        <div className="provider-toggle-grid">
          {providerNames.map(name => (
            <label key={name} className="provider-chip">
              <input
                type="checkbox"
                checked={Boolean(providersMap[name])}
                onChange={e => setProvidersMap({ ...providersMap, [name]: e.target.checked })}
              />
              <span>{name}</span>
            </label>
          ))}
        </div>
        <label className="rss-block">
          Custom RSS Feed URLs (one per line)
          <textarea rows={3} value={rssFeedsText} onChange={e => setRssFeedsText(e.target.value)} placeholder="https://weworkremotely.com/remote-jobs.rss" />
        </label>
        <div className="inline-btn-row">
          <button type="button" className="primary-btn" onClick={() => void saveProvidersAndFeeds()}>
            Save Providers &amp; Feeds
          </button>
          {connections?.linkedin?.enabled && (
            <button type="button" className="quiet-button" onClick={() => void disconnectLinkedin()}>
              Disconnect LinkedIn Browser Session
            </button>
          )}
        </div>
      </section>

      <div className="native-action-grid panel-spaced">
        <button
          type="button"
          onClick={() => void download('/api/export', `suitor-export-${new Date().toISOString().slice(0, 10)}.json`)}
        >
          <Database size={16} /> Export JSON
          <small>Portable applications, events, interviews, and history</small>
        </button>
        <button
          type="button"
          onClick={() => void download('/api/export.csv', `suitor-applications-${new Date().toISOString().slice(0, 10)}.csv`)}
        >
          <Download size={16} /> Export CSV
          <small>Spreadsheet-ready application tracker rows</small>
        </button>
        <button type="button" onClick={() => void createBackup()}>
          <Database size={16} /> Create SQLite Backup
          <small>Consistent snapshot in `.suitor-runtime/backups`</small>
        </button>
      </div>
    </section>
  );
}
