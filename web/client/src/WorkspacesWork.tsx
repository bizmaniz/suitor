import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Calendar,
  CheckCircle2,
  ChevronDown,
  Download,
  ExternalLink,
  FileText,
  Globe2,
  Mail,
  MessageSquare,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Sparkles,
  Square,
  StickyNote,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  ApplicationCard,
  BoardRole,
  BrowserResults,
  BrowserStatus,
  Capture,
  JdQueueJob,
  MasterResumeState,
  ResumeLibraryFile,
  ScanRole,
  ScanViewPayload,
  download,
  readFileAsDataUrl,
  request,
  streamRequest,
} from './api';

type ApplicationFilter = 'applied' | 'rejected' | 'still-alive' | 'interviews' | 'offers' | 'lost';

function field(card: ApplicationCard, key: string) {
  return card.fields?.[key] || '';
}

function titleParts(card: ApplicationCard) {
  const structuredCompany = card.company || field(card, 'Company');
  const structuredRole = card.role || field(card, 'Role');
  const combined = card.title || structuredRole || 'Role';
  if (structuredCompany && structuredCompany !== 'Company') {
    return { company: structuredCompany, role: structuredRole || combined };
  }
  const divider = combined.indexOf(' - ');
  if (divider > 0) {
    return { company: combined.slice(0, divider).trim(), role: combined.slice(divider + 3).trim() };
  }
  return { company: 'Tracked role', role: combined };
}

export function cardStatus(card: ApplicationCard) {
  return card.status || field(card, 'Status') || card.section || 'Tracked';
}

export function cardTitle(card: ApplicationCard) {
  return titleParts(card).role;
}

export function cardCompany(card: ApplicationCard) {
  return titleParts(card).company;
}

export function applicationBucket(card: ApplicationCard) {
  const stateText = `${card.section || ''} ${card.status || ''} ${field(card, 'Status')}`.toLowerCase();
  const actionText = `${card.nextAction || ''} ${field(card, 'Next action')}`.toLowerCase();
  if (/\b(lost|declined|withdrawn|withdrew)\b/.test(stateText)) return 'lost';
  if (/\b(offer|accepted)\b/.test(stateText)) return 'offers';
  if (stateText.includes('rejected') || stateText.includes('dead') || stateText.includes('close-out')) return 'rejected';
  if (stateText.includes('passed') || stateText.includes('not applied') || stateText.includes('watchlist')) return 'archived';
  if (/\b(screen_scheduled|screen scheduled|interviewing|interview)\b/.test(stateText)) return 'interviews';
  if (stateText.includes('package ready') || stateText.includes('packaged') || actionText.includes('package ready')) return 'ready';
  if (stateText.includes('applied') || stateText.includes('submitted')) return 'applied';
  return 'needs-decision';
}

export function applicationStats(cards: ApplicationCard[]) {
  const counted = (card: ApplicationCard) => ['applied', 'interviews', 'offers', 'lost', 'rejected'].includes(applicationBucket(card));
  const live = (card: ApplicationCard) => counted(card) && !['archived', 'rejected', 'lost'].includes(applicationBucket(card));
  return {
    applied: cards.filter(counted).length,
    rejected: cards.filter(card => applicationBucket(card) === 'rejected').length,
    stillAlive: cards.filter(live).length,
    interviews: cards.filter(card => applicationBucket(card) === 'interviews').length,
    offers: cards.filter(card => applicationBucket(card) === 'offers').length,
    lost: cards.filter(card => applicationBucket(card) === 'lost').length,
  };
}

export function applicationMatchesFilter(card: ApplicationCard, filter: ApplicationFilter) {
  const bucket = applicationBucket(card);
  const isApplication = ['applied', 'interviews', 'offers', 'lost', 'rejected'].includes(bucket);
  if (filter === 'applied') return isApplication;
  if (filter === 'still-alive') return isApplication && !['rejected', 'lost'].includes(bucket);
  return bucket === filter;
}

export function applicationUrl(card: ApplicationCard) {
  const candidate = card.url || field(card, 'URL') || field(card, 'Link') || field(card, 'Job URL');
  return /^https?:\/\//i.test(candidate) ? candidate : '';
}

function askAssistant(promptText: string) {
  window.dispatchEvent(new CustomEvent('suitor:chat-draft', { detail: promptText }));
}

export function openTailorPrefill(company: string, role: string, jdText = '') {
  window.dispatchEvent(new CustomEvent('suitor:open-tailor', { detail: { company, role, jdText } }));
}

/* ============================================================================
 * 1. JOB BOARD WORKSPACE (#boardView)
 * ========================================================================== */
export function JobBoardView() {
  const [roles, setRoles] = useState<BoardRole[]>([]);
  const [shortlistFloor, setShortlistFloor] = useState(75);
  const [jdJobs, setJdJobs] = useState<JdQueueJob[]>([]);
  const [tab, setTab] = useState<'active' | 'needs-jd' | 'passed'>('active');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState('');

  const [showAddJd, setShowAddJd] = useState(false);
  const [jdForm, setJdForm] = useState({ company: '', role: '', url: '', jdText: '' });
  const [submittingJd, setSubmittingJd] = useState(false);

  async function refreshBoard(initial = false) {
    if (initial) setLoading(true);
    try {
      const [boardRes, queueRes] = await Promise.all([
        request<{ roles: BoardRole[]; shortlistFloor: number }>('/api/board'),
        request<{ jobs: JdQueueJob[] }>('/api/jd-jobs'),
      ]);
      setRoles(boardRes.roles || []);
      setShortlistFloor(boardRes.shortlistFloor || 75);
      setJdJobs(queueRes.jobs || []);
    } catch (reason) {
      setNotice(reason instanceof Error ? reason.message : 'Could not load Job Board.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void refreshBoard(true);
  }, []);

  const hasActiveQueue = jdJobs.some(job => job.status === 'queued' || job.status === 'running');
  useEffect(() => {
    if (!hasActiveQueue) return;
    const timer = window.setInterval(() => void refreshBoard(false), 1800);
    return () => window.clearInterval(timer);
  }, [hasActiveQueue]);

  async function submitAddJd(event: FormEvent) {
    event.preventDefault();
    if (submittingJd) return;
    setSubmittingJd(true);
    setNotice('');
    try {
      await request('/api/score-jd', {
        method: 'POST',
        body: JSON.stringify(jdForm),
      });
      setJdForm({ company: '', role: '', url: '', jdText: '' });
      setShowAddJd(false);
      setNotice('Queued JD for background scoring.');
      await refreshBoard(false);
    } catch (reason) {
      setNotice(reason instanceof Error ? reason.message : 'Could not queue JD for scoring.');
    } finally {
      setSubmittingJd(false);
    }
  }

  async function retryJdJob(identity: string) {
    setNotice('');
    try {
      await request('/api/score-jd/retry', {
        method: 'POST',
        body: JSON.stringify({ identity }),
      });
      setNotice('Re-queued JD scoring job.');
      await refreshBoard(false);
    } catch (reason) {
      setNotice(reason instanceof Error ? reason.message : 'Could not retry JD job.');
    }
  }

  async function togglePass(item: BoardRole, pass: boolean) {
    try {
      await request('/api/scan-state/decision', {
        method: 'POST',
        body: JSON.stringify({
          decision: pass ? 'passed' : 'shortlisted',
          company: item.company,
          role: item.role,
          title: item.title,
          url: item.link,
          source: item.source,
          score: item.score,
          comp: item.comp,
          location: item.location,
          reportFile: item.reportFile,
          reason: pass ? 'Passed from Job Board.' : 'Restored from Job Board.',
        }),
      });
      await refreshBoard(false);
    } catch (reason) {
      setNotice(reason instanceof Error ? reason.message : 'Could not update role decision.');
    }
  }

  const counts = useMemo(() => ({
    active: roles.filter(r => !r.passed && !r.needsDetails).length,
    needsJd: roles.filter(r => !r.passed && r.needsDetails).length,
    passed: roles.filter(r => r.passed).length,
  }), [roles]);

  const visibleRoles = useMemo(() => {
    return roles.filter(r => {
      if (tab === 'active' && (r.passed || r.needsDetails)) return false;
      if (tab === 'needs-jd' && (r.passed || !r.needsDetails)) return false;
      if (tab === 'passed' && !r.passed) return false;
      if (!query.trim()) return true;
      const hay = `${r.company} ${r.role} ${r.title} ${r.source} ${r.location} ${r.comp}`.toLowerCase();
      return hay.includes(query.trim().toLowerCase());
    });
  }, [roles, tab, query]);

  return (
    <section className="native-view active" id="boardView">
      <header className="native-view-head">
        <div>
          <span>Job Board</span>
          <h2>Scored Roles &amp; JD Queue</h2>
        </div>
        <div className="head-actions">
          <button type="button" className="primary-btn" onClick={() => setShowAddJd(v => !v)}>
            <Plus size={16} /> {showAddJd ? 'Close Add JD' : 'Add JD to Score'}
          </button>
          <button type="button" className="quiet-button" onClick={() => void refreshBoard(false)}>
            <RefreshCw size={16} /> Refresh
          </button>
        </div>
      </header>

      {notice && <p className="native-notice">{notice}</p>}

      {showAddJd && (
        <form className="native-form panel-spaced" onSubmit={submitAddJd}>
          <strong className="full">Paste a Full Job Description for Background Scoring</strong>
          <label>
            Company *
            <input value={jdForm.company} onChange={e => setJdForm({ ...jdForm, company: e.target.value })} placeholder="Acme Corp" />
          </label>
          <label>
            Role title *
            <input value={jdForm.role} onChange={e => setJdForm({ ...jdForm, role: e.target.value })} placeholder="Director of Operations" />
          </label>
          <label className="full">
            Job URL (optional)
            <input value={jdForm.url} onChange={e => setJdForm({ ...jdForm, url: e.target.value })} placeholder="https://boards.greenhouse.io/..." />
          </label>
          <label className="full">
            Full job description (minimum 120 characters) *
            <textarea rows={7} value={jdForm.jdText} onChange={e => setJdForm({ ...jdForm, jdText: e.target.value })} placeholder="Paste the full responsibilities, requirements, location, and compensation..." />
          </label>
          <button type="submit" disabled={submittingJd || (!jdForm.company.trim() && !jdForm.role.trim()) || jdForm.jdText.trim().length < 120}>
            {submittingJd ? 'Queueing...' : 'Score JD in Background'}
          </button>
        </form>
      )}

      {jdJobs.length > 0 && (
        <div className="jd-queue-strip" aria-live="polite">
          {jdJobs.slice(0, 6).map(job => (
            <article key={job.identity} className={`jd-queue-pill status-${job.status}`}>
              <div>
                <strong>{[job.company, job.role].filter(Boolean).join(' - ') || job.identity}</strong>
                <span>{job.status === 'error' ? (job.error || 'Scoring failed') : `Scoring: ${job.status}`}</span>
              </div>
              {job.status === 'error' && (
                <button type="button" className="quiet-button" onClick={() => void retryJdJob(job.identity)}>
                  <RotateCcw size={14} /> Retry
                </button>
              )}
            </article>
          ))}
        </div>
      )}

      <div className="native-application-tabs three-tabs" role="tablist" aria-label="Job board tabs">
        <button type="button" role="tab" aria-selected={tab === 'active'} className={tab === 'active' ? 'active' : ''} onClick={() => setTab('active')}>
          <span>Active Scored</span>
          <strong>{counts.active}</strong>
        </button>
        <button type="button" role="tab" aria-selected={tab === 'needs-jd'} className={tab === 'needs-jd' ? 'active' : ''} onClick={() => setTab('needs-jd')}>
          <span>Needs Full JD</span>
          <strong>{counts.needsJd}</strong>
        </button>
        <button type="button" role="tab" aria-selected={tab === 'passed'} className={tab === 'passed' ? 'active' : ''} onClick={() => setTab('passed')}>
          <span>Passed</span>
          <strong>{counts.passed}</strong>
        </button>
      </div>

      <label className="native-search">
        <Search size={18} />
        <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search company, title, source, location, or compensation..." />
      </label>

      {loading ? (
        <div className="native-empty">Loading durable job board...</div>
      ) : visibleRoles.length === 0 ? (
        <div className="native-empty">No roles in this tab yet. Run a scan or click Add JD to Score.</div>
      ) : (
        <div className="native-card-grid">
          {visibleRoles.map(item => (
            <article className="native-job-card" key={`${item.identity}-${item.link}`}>
              <div className="native-card-head">
                <div>
                  <span>{item.company || item.source || 'Company'}</span>
                  <h3>{item.role || item.title}</h3>
                </div>
                <em className={item.score != null && item.score >= shortlistFloor ? 'badge-strong' : ''}>
                  {item.score != null ? `${item.score}/100` : 'Needs JD'}
                </em>
              </div>
              <div className="native-facts">
                {item.source && <span>{item.source}</span>}
                {item.comp && <span>{item.comp}</span>}
                {item.location && <span>{item.location}</span>}
                {item.timesSeen > 1 && <span>Seen {item.timesSeen}x</span>}
              </div>
              {item.action && <p className="native-next-action">{item.action}</p>}
              <footer className="card-footer-actions">
                {item.link && (
                  <a href={item.link} target="_blank" rel="noreferrer">
                    <ExternalLink size={15} /> Open
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => {
                    if (item.needsDetails) {
                      setJdForm({ company: item.company, role: item.role, url: item.link, jdText: '' });
                      setShowAddJd(true);
                    } else {
                      openTailorPrefill(item.company, item.role);
                    }
                  }}
                >
                  <Sparkles size={15} /> {item.needsDetails ? 'Paste JD' : 'Tailor'}
                </button>
                {item.passed ? (
                  <button type="button" onClick={() => void togglePass(item, false)}>
                    <RotateCcw size={15} /> Restore
                  </button>
                ) : (
                  <button type="button" onClick={() => void togglePass(item, true)}>
                    <Trash2 size={15} /> Pass
                  </button>
                )}
              </footer>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

/* ============================================================================
 * 2. APPLICATIONS WORKSPACE (#applicationsView) + NOTES & TIMELINE DRAWER
 * ========================================================================== */
type TimelineItem = { id: number; entry_at?: string; happened_at?: string; kind: string; note: string };

export function ApplicationsView({
  cards,
  onChanged,
}: {
  cards: ApplicationCard[];
  onChanged: () => Promise<void>;
}) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<ApplicationFilter>('applied');
  const [notice, setNotice] = useState('');

  const [showLogModal, setShowLogModal] = useState(false);
  const [logKind, setLogKind] = useState<'submitted' | 'stage' | 'rejected'>('submitted');
  const [logForm, setLogForm] = useState({
    company: '',
    role: '',
    source: '',
    compensation: '',
    location: '',
    status: 'screen_scheduled',
    interviewAt: '',
    notes: '',
  });
  const [savingLog, setSavingLog] = useState(false);

  const [drawerCard, setDrawerCard] = useState<{ company: string; role: string } | null>(null);
  const [notesForm, setNotesForm] = useState({ salaryAsked: '', contact: '', appliedVia: '', notes: '' });
  const [timeline, setTimeline] = useState<TimelineItem[]>([]);
  const [newEventKind, setNewEventKind] = useState('note');
  const [newEventDate, setNewEventDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [newEventNote, setNewEventNote] = useState('');
  const [savingNotes, setSavingNotes] = useState(false);
  const [drawerNotice, setDrawerNotice] = useState('');

  const visible = useMemo(
    () =>
      cards.filter(
        card =>
          applicationMatchesFilter(card, filter) &&
          `${cardCompany(card)} ${cardTitle(card)} ${cardStatus(card)}`.toLowerCase().includes(query.toLowerCase())
      ),
    [cards, filter, query]
  );
  const stats = useMemo(() => applicationStats(cards), [cards]);

  const tabs: Array<{ key: ApplicationFilter; label: string; count: number }> = [
    { key: 'applied', label: 'Applied', count: stats.applied },
    { key: 'still-alive', label: 'Still Alive', count: stats.stillAlive },
    { key: 'interviews', label: 'Interviews', count: stats.interviews },
    { key: 'offers', label: 'Offers', count: stats.offers },
    { key: 'rejected', label: 'Closed / Rejected', count: stats.rejected },
    { key: 'lost', label: 'Withdrawn', count: stats.lost },
  ];

  async function openDrawer(card: ApplicationCard) {
    const company = cardCompany(card);
    const role = cardTitle(card);
    setDrawerCard({ company, role });
    setDrawerNotice('');
    try {
      const res = await request<{
        notes: { salary_asked?: string; contact?: string; applied_via?: string; notes?: string };
        timeline: TimelineItem[];
      }>(`/api/application-notes?company=${encodeURIComponent(company)}&role=${encodeURIComponent(role)}`);
      setNotesForm({
        salaryAsked: res.notes?.salary_asked || '',
        contact: res.notes?.contact || '',
        appliedVia: res.notes?.applied_via || '',
        notes: res.notes?.notes || '',
      });
      setTimeline(res.timeline || []);
    } catch (reason) {
      setDrawerNotice(reason instanceof Error ? reason.message : 'Could not load notes.');
    }
  }

  async function saveNotes(event: FormEvent) {
    event.preventDefault();
    if (!drawerCard || savingNotes) return;
    setSavingNotes(true);
    setDrawerNotice('');
    try {
      const res = await request<{ timeline: TimelineItem[] }>('/api/application-notes', {
        method: 'POST',
        body: JSON.stringify({
          company: drawerCard.company,
          role: drawerCard.role,
          salaryAsked: notesForm.salaryAsked,
          contact: notesForm.contact,
          appliedVia: notesForm.appliedVia,
          notes: notesForm.notes,
        }),
      });
      setTimeline(res.timeline || []);
      setDrawerNotice('Application notes saved.');
      await onChanged();
    } catch (reason) {
      setDrawerNotice(reason instanceof Error ? reason.message : 'Could not save notes.');
    } finally {
      setSavingNotes(false);
    }
  }

  async function addTimeline(event: FormEvent) {
    event.preventDefault();
    if (!drawerCard || !newEventNote.trim()) return;
    setDrawerNotice('');
    try {
      // IMPORTANT: Update only `timeline` so any unsaved edits in `notesForm` stay intact!
      const res = await request<{ timeline: TimelineItem[] }>('/api/application-timeline', {
        method: 'POST',
        body: JSON.stringify({
          company: drawerCard.company,
          role: drawerCard.role,
          kind: newEventKind,
          entryAt: newEventDate,
          note: newEventNote.trim(),
        }),
      });
      setTimeline(res.timeline || []);
      setNewEventNote('');
      await onChanged();
    } catch (reason) {
      setDrawerNotice(reason instanceof Error ? reason.message : 'Could not add timeline entry.');
    }
  }

  async function removeTimeline(id: number) {
    if (!drawerCard) return;
    try {
      const res = await request<{ timeline: TimelineItem[] }>('/api/application-timeline', {
        method: 'POST',
        body: JSON.stringify({
          company: drawerCard.company,
          role: drawerCard.role,
          deleteId: id,
        }),
      });
      setTimeline(res.timeline || []);
      await onChanged();
    } catch (reason) {
      setDrawerNotice(reason instanceof Error ? reason.message : 'Could not delete timeline entry.');
    }
  }

  async function submitQuickLog(event: FormEvent) {
    event.preventDefault();
    if (savingLog || (!logForm.company.trim() && !logForm.role.trim())) return;
    setSavingLog(true);
    setNotice('');
    try {
      const endpoint =
        logKind === 'submitted'
          ? '/api/application-submitted'
          : logKind === 'rejected'
            ? '/api/application-rejected'
            : '/api/application-stage-update';
      await request(endpoint, {
        method: 'POST',
        body: JSON.stringify(logForm),
      });
      setShowLogModal(false);
      setLogForm({
        company: '',
        role: '',
        source: '',
        compensation: '',
        location: '',
        status: 'screen_scheduled',
        interviewAt: '',
        notes: '',
      });
      setNotice('Application tracker updated.');
      await onChanged();
    } catch (reason) {
      setNotice(reason instanceof Error ? reason.message : 'Could not log application update.');
    } finally {
      setSavingLog(false);
    }
  }

  return (
    <section className="native-view active" id="applicationsView">
      <header className="native-view-head">
        <div>
          <span>Applications</span>
          <h2>Pipeline &amp; Outcomes</h2>
        </div>
        <div className="head-actions">
          <button type="button" className="primary-btn" onClick={() => setShowLogModal(v => !v)}>
            <Plus size={16} /> Log Application
          </button>
          <button
            type="button"
            className="quiet-button"
            onClick={() => void download('/api/calendar/interviews.ics', 'suitor-interviews.ics')}
          >
            <Calendar size={16} /> Export .ics
          </button>
        </div>
      </header>

      {notice && <p className="native-notice">{notice}</p>}

      {showLogModal && (
        <form className="native-form panel-spaced" onSubmit={submitQuickLog}>
          <div className="full segmented-toggle">
            <button type="button" className={logKind === 'submitted' ? 'active' : ''} onClick={() => setLogKind('submitted')}>Submitted</button>
            <button type="button" className={logKind === 'stage' ? 'active' : ''} onClick={() => setLogKind('stage')}>Interview / Stage</button>
            <button type="button" className={logKind === 'rejected' ? 'active' : ''} onClick={() => setLogKind('rejected')}>Rejected</button>
          </div>
          <label>
            Company *
            <input value={logForm.company} onChange={e => setLogForm({ ...logForm, company: e.target.value })} />
          </label>
          <label>
            Role *
            <input value={logForm.role} onChange={e => setLogForm({ ...logForm, role: e.target.value })} />
          </label>
          <label>
            Source
            <input value={logForm.source} onChange={e => setLogForm({ ...logForm, source: e.target.value })} placeholder="LinkedIn, Referral, Greenhouse..." />
          </label>
          <label>
            Compensation
            <input value={logForm.compensation} onChange={e => setLogForm({ ...logForm, compensation: e.target.value })} placeholder="$175,000 - $195,000" />
          </label>
          {logKind === 'stage' && (
            <>
              <label>
                Stage
                <input value={logForm.status} onChange={e => setLogForm({ ...logForm, status: e.target.value })} placeholder="screen_scheduled" />
              </label>
              <label>
                Interview date/time (ISO or YYYY-MM-DD)
                <input value={logForm.interviewAt} onChange={e => setLogForm({ ...logForm, interviewAt: e.target.value })} placeholder="2026-05-15T14:00:00" />
              </label>
            </>
          )}
          <label className="full">
            Notes
            <input value={logForm.notes} onChange={e => setLogForm({ ...logForm, notes: e.target.value })} placeholder="Submitted tailored v2 resume..." />
          </label>
          <button type="submit" disabled={savingLog || (!logForm.company.trim() && !logForm.role.trim())}>
            {savingLog ? 'Saving...' : 'Save Application Update'}
          </button>
        </form>
      )}

      <div className="native-metrics">
        <article><span>Applied</span><strong>{stats.applied}</strong></article>
        <article><span>Still Alive</span><strong>{stats.stillAlive}</strong></article>
        <article><span>Interviews</span><strong>{stats.interviews}</strong></article>
        <article><span>Offers</span><strong>{stats.offers}</strong></article>
        <article><span>Closed</span><strong>{stats.rejected}</strong></article>
        <article><span>Withdrawn</span><strong>{stats.lost}</strong></article>
      </div>

      <div className="native-application-tabs" role="tablist" aria-label="Application sections">
        {tabs.map(t => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={filter === t.key}
            className={filter === t.key ? 'active' : ''}
            onClick={() => setFilter(t.key)}
          >
            <span>{t.label}</span>
            <strong>{t.count}</strong>
          </button>
        ))}
      </div>

      <label className="native-search">
        <Search size={18} />
        <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search company, role, or status..." />
      </label>

      <div className="native-card-grid" role="tabpanel">
        {visible.map((card, index) => {
          const action = card.nextAction || field(card, 'Next action') || 'No next action recorded.';
          const compensation = card.compensation || field(card, 'Compensation') || field(card, 'Comp posted');
          const url = applicationUrl(card);
          const rawScore = card.score ?? (field(card, 'Score') || '');
          return (
            <article className="native-job-card" key={`${cardCompany(card)}-${cardTitle(card)}-${index}`}>
              <div className="native-card-head">
                <div>
                  <span>{cardCompany(card)}</span>
                  <h3>{cardTitle(card)}</h3>
                </div>
                <em>{cardStatus(card)}</em>
              </div>
              {rawScore !== '' && rawScore != null && (
                <p className="native-score">
                  Score <strong>{String(rawScore).replace(/\/100.*$/, '')}/100</strong>
                </p>
              )}
              <div className="native-facts">
                {compensation && <span>{compensation}</span>}
                {(card.location || field(card, 'Location')) && <span>{card.location || field(card, 'Location')}</span>}
                {(card.timelineCount || 0) > 0 && <span>{card.timelineCount} timeline events</span>}
              </div>
              <p className="native-next-action" title={action}>{action}</p>
              <footer className="card-footer-actions">
                <button type="button" onClick={() => void openDrawer(card)}>
                  <StickyNote size={15} /> Notes &amp; Timeline
                </button>
                {url && (
                  <a href={url} target="_blank" rel="noreferrer">
                    <ExternalLink size={15} /> Open role
                  </a>
                )}
              </footer>
            </article>
          );
        })}
      </div>

      {!visible.length && (
        <div className="native-empty">
          No matching {tabs.find(t => t.key === filter)?.label.toLowerCase() || 'applications'}.
        </div>
      )}

      {drawerCard && (
        <div className="native-modal-backdrop" role="presentation">
          <section className="native-drawer-card" role="dialog" aria-modal="true" aria-label="Application notes and timeline">
            <header className="drawer-head">
              <div>
                <span>{drawerCard.company}</span>
                <h3>{drawerCard.role}</h3>
              </div>
              <button type="button" className="quiet-button" onClick={() => setDrawerCard(null)}>
                <X size={16} /> Close
              </button>
            </header>
            {drawerNotice && <p className="native-notice">{drawerNotice}</p>}
            <form className="native-form" onSubmit={saveNotes}>
              <label>
                Salary asked / discussed
                <input
                  value={notesForm.salaryAsked}
                  onChange={e => setNotesForm({ ...notesForm, salaryAsked: e.target.value })}
                  placeholder="$185,000 base"
                />
              </label>
              <label>
                Recruiter / hiring contact
                <input
                  value={notesForm.contact}
                  onChange={e => setNotesForm({ ...notesForm, contact: e.target.value })}
                  placeholder="Jordan Lee (Talent Partner)"
                />
              </label>
              <label className="full">
                Applied via
                <input
                  value={notesForm.appliedVia}
                  onChange={e => setNotesForm({ ...notesForm, appliedVia: e.target.value })}
                  placeholder="Company Greenhouse portal / Referral"
                />
              </label>
              <label className="full">
                Private notes
                <textarea
                  rows={3}
                  value={notesForm.notes}
                  onChange={e => setNotesForm({ ...notesForm, notes: e.target.value })}
                  placeholder="Key talking points, interview takeaways, comp structure..."
                />
              </label>
              <button type="submit" disabled={savingNotes}>
                {savingNotes ? 'Saving...' : 'Save Notes'}
              </button>
            </form>

            <div className="timeline-section">
              <strong>Timeline ({timeline.length})</strong>
              <form className="timeline-add-row" onSubmit={addTimeline}>
                <select value={newEventKind} onChange={e => setNewEventKind(e.target.value)} aria-label="Event kind">
                  <option value="applied">Applied</option>
                  <option value="screen">Recruiter Screen</option>
                  <option value="interview">Interview</option>
                  <option value="followup">Follow-up</option>
                  <option value="offer">Offer</option>
                  <option value="rejected">Rejected</option>
                  <option value="note">Note</option>
                </select>
                <input type="date" value={newEventDate} onChange={e => setNewEventDate(e.target.value)} aria-label="Event date" />
                <input
                  value={newEventNote}
                  onChange={e => setNewEventNote(e.target.value)}
                  placeholder="Add what happened..."
                  aria-label="Timeline note"
                />
                <button type="submit" className="primary-btn" disabled={!newEventNote.trim()}>
                  Add
                </button>
              </form>
              <div className="timeline-list">
                {timeline.map(item => (
                  <article key={item.id} className="timeline-item">
                    <div>
                      <span className="pill-tag">{item.kind}</span>
                      <small>{item.entry_at || item.happened_at}</small>
                      <p>{item.note}</p>
                    </div>
                    <button type="button" onClick={() => void removeTimeline(item.id)} aria-label="Delete timeline item">
                      <Trash2 size={14} />
                    </button>
                  </article>
                ))}
                {!timeline.length && <p className="muted-copy">No timeline entries recorded yet.</p>}
              </div>
            </div>
          </section>
        </div>
      )}
    </section>
  );
}

/* ============================================================================
 * 3. SCANS WORKSPACE (#scansView) + SEARCH LANES + BROWSER ACTIVITY
 * ========================================================================== */
function scanRoleLabel(role: ScanRole) {
  if (role.company && role.role) return { company: role.company, role: role.role };
  const divider = String(role.title || '').lastIndexOf(' - ');
  if (divider > 0) return { role: role.title.slice(0, divider).trim(), company: role.title.slice(divider + 3).trim() };
  return { company: role.source || 'Role', role: role.title || 'Untitled role' };
}

function ScanRoleCard({ role, onDismiss }: { role: ScanRole; onDismiss: (role: ScanRole) => Promise<void> }) {
  const label = scanRoleLabel(role);
  return (
    <article className="native-scan-card">
      <header>
        <div>
          <span>{label.company}</span>
          <h3>{label.role}</h3>
        </div>
        <strong>{role.score == null ? 'Review' : `${role.score}/100`}</strong>
      </header>
      <div className="native-facts">
        <span>{role.source || 'Direct source'}</span>
        <span>{role.verification || 'Verification pending'}</span>
      </div>
      <div className="native-facts">
        <span>{role.comp || 'Comp not stated'}</span>
        <span>{role.location || 'Location not stated'}</span>
      </div>
      {role.riskFlags?.length ? (
        <div className="native-risk-flags">
          {role.riskFlags.slice(0, 4).map(flag => (
            <span key={flag}>{flag.replaceAll('-', ' ')}</span>
          ))}
        </div>
      ) : null}
      <p>{role.action || role.recommendation || 'Review against your candidate profile before acting.'}</p>
      <footer>
        {role.url && (
          <a href={role.url} target="_blank" rel="noreferrer">
            <ExternalLink size={15} /> Open role
          </a>
        )}
        <button
          type="button"
          className="primary"
          onClick={() =>
            askAssistant(`Review Role for ${label.company} - ${label.role}.${role.url ? `\n${role.url}` : ''}`)
          }
        >
          <MessageSquare size={15} /> Review Role
        </button>
        <button type="button" onClick={() => openTailorPrefill(label.company, label.role)}>
          <Sparkles size={15} /> Tailor
        </button>
        <button type="button" onClick={() => void onDismiss(role)}>
          Dismiss
        </button>
      </footer>
    </article>
  );
}

function ScanBucket({
  title,
  note,
  roles,
  onDismiss,
}: {
  title: string;
  note: string;
  roles: ScanRole[];
  onDismiss: (role: ScanRole) => Promise<void>;
}) {
  if (!roles.length) return null;
  return (
    <details className="native-scan-bucket">
      <summary>
        <span>
          {title}
          <small>{note}</small>
        </span>
        <em>{roles.length}</em>
        <ChevronDown size={18} />
      </summary>
      <div>
        {roles.map((role, index) => {
          const label = scanRoleLabel(role);
          return (
            <article key={`${role.url || role.title}-${index}`}>
              <div>
                <strong>
                  {label.company} - {label.role}
                </strong>
                <span>
                  {[role.score == null ? 'Score withheld' : `${role.score}/100`, role.action || role.verification]
                    .filter(Boolean)
                    .join(' / ')}
                </span>
              </div>
              <div>
                {role.url && (
                  <a href={role.url} target="_blank" rel="noreferrer" aria-label={`Open ${label.role}`}>
                    <ExternalLink size={16} />
                  </a>
                )}
                <button
                  type="button"
                  onClick={() =>
                    askAssistant(`Review Role for ${label.company} - ${label.role}.${role.url ? `\n${role.url}` : ''}`)
                  }
                  aria-label={`Review ${label.role}`}
                >
                  <MessageSquare size={16} />
                </button>
                {title !== 'User Passed' && title !== 'Duplicate / Existing Role' && (
                  <button type="button" onClick={() => void onDismiss(role)} aria-label={`Dismiss ${label.role}`}>
                    <Trash2 size={16} />
                  </button>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </details>
  );
}

export function ScansView() {
  const [scan, setScan] = useState<ScanViewPayload | null>(null);
  const [loadingScan, setLoadingScan] = useState(true);
  const [browser, setBrowser] = useState<BrowserStatus>({});
  const [browserResults, setBrowserResults] = useState<BrowserResults>({ results: [] });
  const [browserSource, setBrowserSource] = useState<'linkedin' | 'google'>('linkedin');
  const [query, setQuery] = useState('');
  const [lanes, setLanes] = useState<string[]>([]);
  const [newLane, setNewLane] = useState('');
  const [running, setRunning] = useState<'quick' | 'verified' | 'browser-search' | 'browser-check' | ''>('');
  const [technicalLog, setTechnicalLog] = useState('No scan has run in this session yet.');
  const [notice, setNotice] = useState('');
  const scanRefreshInFlight = useRef(false);

  async function refreshScan(initial = false) {
    if (scanRefreshInFlight.current) return;
    scanRefreshInFlight.current = true;
    if (initial) setLoadingScan(true);
    try {
      const [scanPayload, lanesPayload, browserPayload, resultsPayload] = await Promise.all([
        request<ScanViewPayload>('/api/scan-view'),
        request<{ query: string }>('/api/search-lanes'),
        request<BrowserStatus>('/api/browser/status'),
        request<BrowserResults>('/api/browser/results'),
      ]);
      setScan(scanPayload);
      const parsedLanes = String(lanesPayload.query || '')
        .split(';')
        .map(s => s.trim())
        .filter(Boolean);
      setLanes(parsedLanes);
      setBrowser(browserPayload);
      setBrowserResults(resultsPayload);
    } catch (reason) {
      setNotice(reason instanceof Error ? reason.message : 'Could not refresh Scans.');
    } finally {
      scanRefreshInFlight.current = false;
      setLoadingScan(false);
    }
  }

  useEffect(() => {
    void refreshScan(true);
    const onDataChanged = () => void refreshScan(false);
    window.addEventListener('suitor:data-changed', onDataChanged);
    return () => window.removeEventListener('suitor:data-changed', onDataChanged);
  }, []);

  async function saveLanes(nextLanes: string[]) {
    if (!nextLanes.length) return;
    try {
      const res = await request<{ lanes: string[] }>('/api/search-lanes', {
        method: 'POST',
        body: JSON.stringify({ lanes: nextLanes }),
      });
      setLanes(res.lanes || nextLanes);
      setNotice('LinkedIn search lanes saved.');
    } catch (reason) {
      setNotice(reason instanceof Error ? reason.message : 'Could not save search lanes.');
    }
  }

  async function runScan(kind: 'quick' | 'verified') {
    setRunning(kind);
    setNotice('');
    setTechnicalLog(kind === 'quick' ? 'Starting Quick Scan...' : 'Starting Verified Scan...');
    try {
      const output = await streamRequest(
        '/api/scan',
        kind === 'verified' ? { agent: true } : { agent: false, dryRun: true },
        setTechnicalLog
      );
      setTechnicalLog(output || 'Scan completed.');
      await refreshScan(false);
      setNotice(
        kind === 'verified'
          ? 'Verified Scan completed and canonical buckets were refreshed.'
          : 'Quick Scan completed. Run Verified Scan to score shortlisted roles.'
      );
    } catch (reason) {
      const msg = reason instanceof Error ? reason.message : 'Scan failed.';
      setTechnicalLog(curr => `${curr}\n\n${msg}`);
      setNotice(msg);
    } finally {
      setRunning('');
    }
  }

  async function runBrowser(action: 'search' | 'check') {
    setRunning(action === 'check' ? 'browser-check' : 'browser-search');
    setNotice('');
    const sourcePath = browserSource === 'google' ? 'google' : 'linkedin';
    const path = action === 'check' ? `/api/browser/check-${sourcePath}` : `/api/browser/${sourcePath}-search`;
    try {
      const output = await streamRequest(path, action === 'search' ? { query } : {}, setTechnicalLog);
      setTechnicalLog(output || 'Browser action completed.');
      await refreshScan(false);
    } catch (reason) {
      setNotice(reason instanceof Error ? reason.message : 'Browser action failed.');
    } finally {
      setRunning('');
    }
  }

  async function openBrowserSession() {
    const sourcePath = browserSource === 'google' ? 'google' : 'linkedin';
    const res = await request<{ message?: string; browser?: BrowserStatus }>(`/api/browser/open-${sourcePath}`, {
      method: 'POST',
      body: '{}',
    });
    if (res.browser) setBrowser(res.browser);
    setNotice(res.message || 'Browser session opened.');
  }

  async function cancelBrowser() {
    const res = await request<{ browser?: BrowserStatus }>('/api/browser/cancel', { method: 'POST', body: '{}' });
    if (res.browser) setBrowser(res.browser);
    setRunning('');
    setNotice('Browser work cancelled.');
  }

  async function dismiss(role: ScanRole) {
    const label = scanRoleLabel(role);
    await request('/api/scan-state/decision', {
      method: 'POST',
      body: JSON.stringify({
        decision: 'passed',
        title: role.title,
        company: label.company,
        role: label.role,
        url: role.url,
        source: role.source,
        score: role.score,
        comp: role.comp,
        location: role.location,
        reportFile: scan?.reportFile,
        reason: 'Passed from Scans workspace.',
      }),
    });
    await refreshScan(false);
    setNotice(`${label.company} - ${label.role} moved to User Passed.`);
  }

  const buckets = scan?.buckets || {};
  const shortlist = buckets.shortlist || [];
  const browserActive = /^(launching|searching|checking|needs_close)$/i.test(browser.state || '');
  const browserName = browserSource === 'google' ? 'Google Careers' : 'LinkedIn';

  return (
    <section className="native-view native-scans active" id="scansView">
      <header className="native-view-head">
        <div>
          <span>Scans</span>
          <h2>Opportunity Discovery</h2>
        </div>
        <button type="button" className="quiet-button" onClick={() => void refreshScan(false)}>
          <RefreshCw size={16} /> Refresh
        </button>
      </header>

      <div className="native-scan-toolbar">
        <button type="button" onClick={() => void runScan('quick')} disabled={Boolean(running)}>
          <Play size={16} /> Quick Scan
        </button>
        <button type="button" className="primary" onClick={() => void runScan('verified')} disabled={Boolean(running)}>
          <CheckCircle2 size={16} /> Run Verified Scan
        </button>
        {running && (
          <span className="native-running">
            <i /> {running === 'verified' ? 'Verifying roles' : running === 'quick' ? 'Scanning 34 providers' : 'Browser working'}
          </span>
        )}
      </div>

      {notice && <p className="native-notice">{notice}</p>}

      <section className="lanes-editor-card">
        <div className="lanes-head">
          <strong>LinkedIn Search Lanes</strong>
          <small>Each lane runs its own result quota during LinkedIn browser searches</small>
        </div>
        <div className="lanes-chips">
          {lanes.map(lane => (
            <span key={lane} className="lane-chip">
              {lane}
              <button
                type="button"
                disabled={lanes.length <= 1}
                title={lanes.length <= 1 ? 'Keep at least one lane' : `Remove ${lane}`}
                onClick={() => void saveLanes(lanes.filter(item => item !== lane))}
              >
                <X size={13} />
              </button>
            </span>
          ))}
          {!lanes.length && <small className="muted-copy">Using target role summary until custom lanes are added.</small>}
        </div>
        <form
          className="lane-add-form"
          onSubmit={e => {
            e.preventDefault();
            const trimmed = newLane.trim();
            if (!trimmed || lanes.includes(trimmed)) return;
            setNewLane('');
            void saveLanes([...lanes, trimmed]);
          }}
        >
          <input
            value={newLane}
            onChange={e => setNewLane(e.target.value)}
            placeholder="Add search lane (e.g. Chief of Staff)"
            aria-label="New LinkedIn search lane"
          />
          <button type="submit" className="quiet-button" disabled={!newLane.trim()}>
            <Plus size={15} /> Add Lane
          </button>
        </form>
      </section>

      <section className={`native-scan-summary${loadingScan ? ' is-loading' : ''}`} aria-busy={loadingScan}>
        <div>
          <span>Verified scan</span>
          <strong>{loadingScan ? 'Loading saved scan...' : `${scan?.reviewed || 0} roles reviewed`}</strong>
          <p>
            {loadingScan
              ? 'Reconciling latest report with durable decisions and Applications.'
              : `${shortlist.length} active shortlist ${shortlist.length === 1 ? 'card' : 'cards'} at ${scan?.shortlistFloor || 75}+.`}
          </p>
        </div>
        {!loadingScan && (
          <div className="native-scan-counts">
            <span>Needs decision <b>{scan?.counts?.needsDecision || 0}</b></span>
            <span>Needs verification <b>{scan?.counts?.needsVerification || 0}</b></span>
            <span>User passed <b>{scan?.counts?.userPassed || 0}</b></span>
          </div>
        )}
        {scan?.reportFile && (
          <button
            type="button"
            onClick={() => void download(`/api/download-scan-report?file=${encodeURIComponent(scan.reportFile)}`, scan.reportFile)}
          >
            <Archive size={16} /> Export report
          </button>
        )}
      </section>

      <div className="native-section-label">
        <span>Shortlist</span>
        <strong>
          {loadingScan
            ? 'Loading saved decisions'
            : shortlist.length
              ? `Top score: ${Math.max(...shortlist.map(r => Number(r.score) || 0))}/100`
              : `No ${scan?.shortlistFloor || 75}+ shortlist cards yet`}
        </strong>
      </div>

      <div className="native-scan-grid">
        {shortlist.map((role, index) => (
          <ScanRoleCard role={role} onDismiss={dismiss} key={`${role.url || role.title}-${index}`} />
        ))}
        {loadingScan ? (
          <div className="native-empty native-loading">Loading canonical scan board...</div>
        ) : (
          !shortlist.length && <div className="native-empty">No verified roles currently clear the shortlist threshold.</div>
        )}
      </div>

      <div className="native-scan-buckets">
        <ScanBucket title="Needs Decision" note="Manual judgment before packaging" roles={buckets.needsDecision || []} onDismiss={dismiss} />
        <ScanBucket title="Needs Verification" note="Full JD or browser recovery required" roles={buckets.needsVerification || []} onDismiss={dismiss} />
        <ScanBucket title="User Passed" note="Explicitly removed from active scan flow" roles={buckets.userPassed || []} onDismiss={dismiss} />
        <ScanBucket title="Rubric Recommended Pass" note="Scored, but profile risks outweigh surface fit" roles={buckets.recommendedPass || []} onDismiss={dismiss} />
        <ScanBucket title="Below Threshold" note="Scored below the shortlist floor" roles={buckets.belowThreshold || []} onDismiss={dismiss} />
        <ScanBucket title="Duplicate / Existing Role" note="Already tracked in Applications or durable history" roles={buckets.duplicateExisting || []} onDismiss={dismiss} />
      </div>

      <details className="native-technical">
        <summary>
          Technical Log <ChevronDown size={18} />
        </summary>
        <pre>{technicalLog}</pre>
      </details>

      <details className="native-browser" open={browserActive}>
        <summary>
          <span>
            Browser Activity
            <small>
              {browser.sourceLabel || browserName} / {(browser.state || 'idle').replaceAll('_', ' ')}
            </small>
          </span>
          <ChevronDown size={18} />
        </summary>
        <div className="native-browser-body">
          <div className="native-browser-source" role="group" aria-label="Browser source">
            <button
              type="button"
              className={browserSource === 'linkedin' ? 'active' : ''}
              onClick={() => { setBrowserSource('linkedin'); setQuery(''); }}
            >
              LinkedIn
            </button>
            <button
              type="button"
              className={browserSource === 'google' ? 'active' : ''}
              onClick={() => { setBrowserSource('google'); setQuery(''); }}
            >
              Google Careers
            </button>
          </div>
          <div className="native-browser-controls">
            <button type="button" onClick={() => void openBrowserSession()}>
              <Globe2 size={15} /> Open {browserName} session
            </button>
            <button type="button" onClick={() => void runBrowser('check')} disabled={Boolean(running)}>
              Check session
            </button>
            <button type="button" className="primary" onClick={() => void runBrowser('search')} disabled={Boolean(running)}>
              Search {browserName}
            </button>
            <button type="button" onClick={() => void cancelBrowser()} disabled={!browserActive}>
              <Square size={14} /> Cancel
            </button>
          </div>
          <label>
            Optional custom {browserName} query
            <input value={query} onChange={e => setQuery(e.target.value)} placeholder={browser.defaults?.query || 'Use configured lanes'} />
          </label>
          {browserResults.results?.length ? (
            <div className="native-browser-results">
              <header>
                <strong>{browserResults.results.length} saved browser results</strong>
                <span>Consumed on next Verified Scan</span>
              </header>
              {browserResults.results.slice(0, 10).map((result, idx) => (
                <article key={`${result.url}-${idx}`}>
                  <div>
                    <strong>{result.company || browserName} - {result.title || 'Role'}</strong>
                    <span>{[result.location, result.compensation].filter(Boolean).join(' / ') || 'Details pending'}</span>
                  </div>
                  {result.url && (
                    <a href={result.url} target="_blank" rel="noreferrer">
                      <ExternalLink size={15} />
                    </a>
                  )}
                </article>
              ))}
            </div>
          ) : null}
          {browser.screenshotUrl ? (
            <img src={browser.screenshotUrl} alt="Latest profile-local browser preview" />
          ) : (
            <div className="native-browser-empty">
              <AlertTriangle size={16} /> Browser preview appears after the profile-local session captures a page.
            </div>
          )}
          <pre>
            {(browser.logs || []).slice(-20).map(item => `${item.at || ''}  ${item.text || ''}`).join('\n') || 'No browser activity yet.'}
          </pre>
        </div>
      </details>
    </section>
  );
}

/* ============================================================================
 * 4. CAPTURE & EMAIL INTAKE WORKSPACE (#captureView)
 * ========================================================================== */
export function CaptureView({
  captures,
  refresh,
}: {
  captures: Capture[];
  refresh: () => Promise<void>;
}) {
  const [form, setForm] = useState({ company: '', role: '', url: '', source: 'manual', jdText: '' });
  const [emailForm, setEmailForm] = useState({ company: '', role: '', message: '' });
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');

  async function saveCaptureForm(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setNotice('');
    try {
      const res = await request<{ message?: string }>('/api/capture', {
        method: 'POST',
        body: JSON.stringify(form),
      });
      setForm({ company: '', role: '', url: '', source: 'manual', jdText: '' });
      setNotice(res.message || 'Capture saved to profile memory.');
      await refresh();
    } catch (reason) {
      setNotice(reason instanceof Error ? reason.message : 'Capture failed.');
    } finally {
      setBusy(false);
    }
  }

  async function submitEmailImport(event: FormEvent) {
    event.preventDefault();
    if (!emailForm.message.trim()) return;
    setBusy(true);
    setNotice('');
    try {
      const res = await request<{ message?: string }>('/api/connections/email/import', {
        method: 'POST',
        body: JSON.stringify(emailForm),
      });
      setEmailForm({ company: '', role: '', message: '' });
      setNotice(res.message || 'Email update imported.');
      await refresh();
    } catch (reason) {
      setNotice(reason instanceof Error ? reason.message : 'Email import failed.');
    } finally {
      setBusy(false);
    }
  }

  async function removeCapture(id: string) {
    await request(`/api/captures/${encodeURIComponent(id)}`, { method: 'DELETE', body: '{}' });
    await refresh();
  }

  return (
    <section className="native-view active" id="captureView">
      <header className="native-view-head">
        <div>
          <span>Capture</span>
          <h2>Outside Role &amp; Email Intake</h2>
        </div>
        <button type="button" className="quiet-button" onClick={() => void refresh()}>
          <RefreshCw size={16} /> Refresh
        </button>
      </header>

      {notice && <p className="native-notice">{notice}</p>}

      <div className="native-two-col">
        <form className="native-form" onSubmit={saveCaptureForm}>
          <strong className="full">Manual Role Capture</strong>
          <label>
            Company
            <input value={form.company} onChange={e => setForm({ ...form, company: e.target.value })} />
          </label>
          <label>
            Role
            <input value={form.role} onChange={e => setForm({ ...form, role: e.target.value })} />
          </label>
          <label>
            Job URL (http/https)
            <input value={form.url} onChange={e => setForm({ ...form, url: e.target.value })} placeholder="https://..." />
          </label>
          <label>
            Source
            <input value={form.source} onChange={e => setForm({ ...form, source: e.target.value })} placeholder="referral, recruiter, board..." />
          </label>
          <label className="full">
            Visible JD text or notes
            <textarea rows={5} value={form.jdText} onChange={e => setForm({ ...form, jdText: e.target.value })} />
          </label>
          <button type="submit" disabled={busy || (!form.url.trim() && !form.jdText.trim() && !form.company.trim())}>
            {busy ? 'Saving...' : 'Save Capture'}
          </button>
        </form>

        <form className="native-form" onSubmit={submitEmailImport}>
          <strong className="full"><Mail size={15} /> Paste Application Email Update</strong>
          <label>
            Company (optional hint)
            <input value={emailForm.company} onChange={e => setEmailForm({ ...emailForm, company: e.target.value })} />
          </label>
          <label>
            Role (optional hint)
            <input value={emailForm.role} onChange={e => setEmailForm({ ...emailForm, role: e.target.value })} />
          </label>
          <label className="full">
            Pasted recruiter, interview, or rejection email
            <textarea rows={6} value={emailForm.message} onChange={e => setEmailForm({ ...emailForm, message: e.target.value })} placeholder="Paste email body to detect interview invites or rejections automatically..." />
          </label>
          <button type="submit" disabled={busy || !emailForm.message.trim()}>
            Import Email Signal
          </button>
        </form>
      </div>

      <div className="native-capture-list panel-spaced">
        <h3>Recent Captures ({captures.length})</h3>
        {captures.map(c => (
          <article key={c.id}>
            <div>
              <strong>{[c.company, c.role].filter(Boolean).join(' - ') || 'Saved capture'}</strong>
              <span>{[c.source, c.url].filter(Boolean).join(' · ') || 'Manual capture'}</span>
            </div>
            <div>
              {c.url && (
                <a href={c.url} target="_blank" rel="noreferrer" aria-label="Open captured role">
                  <ExternalLink size={16} />
                </a>
              )}
              <button type="button" onClick={() => void removeCapture(c.id)} aria-label="Remove capture">
                <Trash2 size={16} />
              </button>
            </div>
          </article>
        ))}
        {!captures.length && <p className="native-empty">No active captures saved yet.</p>}
      </div>
    </section>
  );
}

/* ============================================================================
 * 5. RESUME STUDIO WORKSPACE (#resumeView)
 * ========================================================================== */
type ResumePackage = {
  key: string;
  title: string;
  area: string;
  modified: string;
  files: ResumeLibraryFile[];
};

export function groupResumePackages(files: ResumeLibraryFile[]) {
  const groups = new Map<string, ResumePackage>();
  for (const file of files) {
    const segments = String(file.rel || '').split('/').filter(Boolean);
    const folder = segments.length > 1 ? segments.slice(0, -1).join('/') : file.area;
    const key = `${file.area}|${folder}`;
    const title = file.area === 'Master Resume' ? 'Canonical master resumes' : folder.split('/').pop() || file.area;
    const existing = groups.get(key) || { key, title, area: file.area, modified: file.modified, files: [] };
    existing.files.push(file);
    if (file.modified > existing.modified) existing.modified = file.modified;
    groups.set(key, existing);
  }
  return [...groups.values()]
    .map(g => ({ ...g, files: g.files.sort((a, b) => a.name.localeCompare(b.name)) }))
    .sort((a, b) => b.modified.localeCompare(a.modified));
}

export function generationDownloads(output: string) {
  return String(output || '')
    .split(/\r?\n/)
    .flatMap(line => {
      const match = line.match(/^Download:\s*(.+?)\s*\|\s*(\/api\/download(?:-by-path)?\?path=\S+)\s*$/i);
      return match ? [{ name: match[1].trim(), path: match[2].trim() }] : [];
    });
}

export function ResumeStudioView({
  initialMaster,
  initialPreview = '',
  prefill,
}: {
  initialMaster?: MasterResumeState;
  initialPreview?: string;
  prefill?: { company: string; role: string; jdText?: string } | null;
}) {
  const [master, setMaster] = useState<MasterResumeState>(initialMaster || { canonical: null, pending: null });
  const [preview, setPreview] = useState(initialPreview);
  const [previewSource, setPreviewSource] = useState('');
  const [files, setFiles] = useState<ResumeLibraryFile[]>([]);
  const [query, setQuery] = useState('');
  const [company, setCompany] = useState(prefill?.company || '');
  const [role, setRole] = useState(prefill?.role || '');
  const [jdText, setJdText] = useState(prefill?.jdText || '');
  const [notice, setNotice] = useState('');
  const [output, setOutput] = useState('');
  const [busy, setBusy] = useState('');
  const [reviewing, setReviewing] = useState(false);
  const uploadRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (prefill) {
      setCompany(prefill.company || '');
      setRole(prefill.role || '');
      if (prefill.jdText) setJdText(prefill.jdText);
    }
  }, [prefill]);

  async function refresh() {
    setBusy(curr => curr || 'refresh');
    try {
      const [resumePayload, masterPayload, filesPayload] = await Promise.all([
        request<{ source?: string; markdown?: string }>('/api/resume-preview'),
        request<MasterResumeState>('/api/master-resume'),
        request<{ files: ResumeLibraryFile[] }>('/api/files'),
      ]);
      setPreview(resumePayload.markdown || '');
      setPreviewSource(resumePayload.source || '');
      setMaster(masterPayload);
      setFiles(filesPayload.files || []);
    } catch (reason) {
      setNotice(reason instanceof Error ? reason.message : 'Could not refresh Resume Studio.');
    } finally {
      setBusy(curr => (curr === 'refresh' ? '' : curr));
    }
  }

  useEffect(() => {
    void refresh();
  }, []);

  async function savePreview() {
    setBusy('save');
    setNotice('');
    try {
      await request('/api/resume-preview', { method: 'POST', body: JSON.stringify({ markdown: preview }) });
      setNotice('Resume working preview saved.');
    } catch (reason) {
      setNotice(reason instanceof Error ? reason.message : 'Could not save resume preview.');
    } finally {
      setBusy('');
    }
  }

  async function uploadMaster(file?: File) {
    if (!file) return;
    setBusy('upload');
    setNotice('');
    try {
      const dataUrl = await readFileAsDataUrl(file);
      const res = await request<{ masterResume: MasterResumeState }>('/api/master-resume/upload', {
        method: 'POST',
        body: JSON.stringify({ name: file.name, dataUrl, updateKind: 'master resume upload', notes: 'Uploaded in Resume Studio.' }),
      });
      setMaster(res.masterResume);
      setNotice('Master resume uploaded as pending version. Review and promote when ready.');
      await refresh();
    } catch (reason) {
      setNotice(reason instanceof Error ? reason.message : 'Master resume upload failed.');
    } finally {
      setBusy('');
      if (uploadRef.current) uploadRef.current.value = '';
    }
  }

  async function promotePending() {
    if (!master.pending?.path) return;
    setBusy('promote');
    setNotice('');
    try {
      const res = await request<{ masterResume: MasterResumeState }>('/api/master-resume/promote', {
        method: 'POST',
        body: JSON.stringify({ path: master.pending.path }),
      });
      setMaster(res.masterResume);
      setNotice('Pending master resume promoted as canonical source.');
      await refresh();
    } catch (reason) {
      setNotice(reason instanceof Error ? reason.message : 'Could not promote master resume.');
    } finally {
      setBusy('');
    }
  }

  async function generatePackage() {
    setReviewing(false);
    setBusy('generate');
    setOutput('Tailoring resume package with your configured AI provider...');
    setNotice('');
    try {
      const finalOutput = await streamRequest('/api/tailor', { company, role, jdText }, setOutput);
      setOutput(finalOutput);
      setNotice('Tailored package completed. Download the generated Markdown or DOCX files below.');
      await refresh();
    } catch (reason) {
      setOutput(curr => `${curr}\n\n${reason instanceof Error ? reason.message : 'Tailoring failed.'}`.trim());
      setNotice(reason instanceof Error ? reason.message : 'Package generation failed.');
    } finally {
      setBusy('');
    }
  }

  const packages = useMemo(
    () =>
      groupResumePackages(files).filter(group => {
        if (!query.trim()) return true;
        const search = `${group.title} ${group.area} ${group.files.map(f => f.name).join(' ')}`.toLowerCase();
        return search.includes(query.trim().toLowerCase());
      }),
    [files, query]
  );
  const downloads = generationDownloads(output);
  const canGenerate = Boolean(company.trim() && role.trim() && jdText.trim());

  return (
    <section className="native-view native-resume-studio active" id="resumeView">
      <header className="native-view-head">
        <div>
          <span>Resume Studio</span>
          <h2>Tailor for This JD</h2>
        </div>
        <button type="button" className="quiet-button" onClick={() => void refresh()} disabled={Boolean(busy)}>
          <RefreshCw size={16} /> Refresh
        </button>
      </header>

      {notice && <p className="native-notice">{notice}</p>}

      <section className="native-master-state">
        <div>
          <span>Canonical master</span>
          <strong>{master.canonical?.name || 'No canonical master uploaded yet'}</strong>
          <small>{master.canonical?.path || 'Upload a .docx, .pdf, .md, or .txt master resume or edit the working preview below.'}</small>
        </div>
        <div className="native-master-actions">
          <input
            ref={uploadRef}
            hidden
            type="file"
            accept=".docx,.pdf,.md,.txt"
            onChange={e => void uploadMaster(e.target.files?.[0])}
          />
          <button type="button" onClick={() => uploadRef.current?.click()} disabled={Boolean(busy)}>
            <Upload size={15} /> Upload Master Resume
          </button>
          {master.canonical?.downloadPath && (
            <button
              type="button"
              onClick={() =>
                void download(`/api/download?path=${encodeURIComponent(master.canonical?.downloadPath || '')}`, master.canonical?.name || 'master-resume')
              }
            >
              <Download size={15} /> Download Master
            </button>
          )}
        </div>
        {master.pending && (
          <aside>
            <div>
              <span>Pending review</span>
              <strong>{master.pending.name}</strong>
              <small>Promote this upload to make it the active source for tailoring.</small>
            </div>
            <button type="button" className="primary" onClick={() => void promotePending()} disabled={Boolean(busy)}>
              Promote Pending Version
            </button>
          </aside>
        )}
      </section>

      <div className="native-resume-workspace">
        <section className="native-resume-preview">
          <header>
            <div>
              <span>Editable preview</span>
              <strong>Canonical working copy</strong>
              {previewSource && <small title={previewSource}>{previewSource}</small>}
            </div>
            <button type="button" onClick={() => void savePreview()} disabled={Boolean(busy)}>
              <Save size={15} /> Save Preview
            </button>
          </header>
          <textarea
            value={preview}
            onChange={e => setPreview(e.target.value)}
            aria-label="Resume preview"
            placeholder="Paste or edit your canonical master resume Markdown here..."
          />
        </section>

        <form
          className="native-tailor-form"
          onSubmit={e => {
            e.preventDefault();
            if (canGenerate) setReviewing(true);
          }}
        >
          <header>
            <span>Tailoring input</span>
            <strong>Tailor for This JD</strong>
          </header>
          <label>
            Company
            <input value={company} onChange={e => setCompany(e.target.value)} placeholder="Stripe" />
          </label>
          <label>
            Role
            <input value={role} onChange={e => setRole(e.target.value)} placeholder="Strategy & Operations Lead" />
          </label>
          <label>
            Full job description
            <textarea rows={12} value={jdText} onChange={e => setJdText(e.target.value)} placeholder="Paste the full job description..." />
          </label>
          <button type="submit" className="primary" disabled={!canGenerate || Boolean(busy)}>
            {busy === 'generate' ? 'Generating Package...' : 'Tailor for This JD'}
          </button>
        </form>
      </div>

      {output && (
        <section className="native-generation-output">
          <header>
            <span>Generation output</span>
            <strong>{busy === 'generate' ? 'Streaming' : 'Complete'}</strong>
          </header>
          <pre>{output}</pre>
          {downloads.length > 0 && (
            <div>
              {downloads.map(item => (
                <button type="button" key={item.path} onClick={() => void download(item.path, item.name)}>
                  <Download size={15} /> {item.name}
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      <section className="native-package-library">
        <header>
          <div>
            <span>Package library</span>
            <strong>{packages.length} package groups</strong>
          </div>
          <label>
            <Search size={15} />
            <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search generated files..." />
          </label>
        </header>
        <div>
          {packages.slice(0, 40).map(group => (
            <article key={group.key}>
              <div>
                <span>{group.area}</span>
                <strong>{group.title}</strong>
                <small>{new Date(group.modified).toLocaleString()}</small>
              </div>
              <footer>
                {group.files.map(file => (
                  <button
                    type="button"
                    key={`${file.rel}-${file.name}`}
                    onClick={() => void download(`/api/download?path=${encodeURIComponent(file.downloadPath)}`, file.name)}
                  >
                    <FileText size={14} /> {file.name}
                  </button>
                ))}
              </footer>
            </article>
          ))}
          {!packages.length && <p className="native-empty">No generated resume packages yet.</p>}
        </div>
      </section>

      {reviewing && (
        <div className="native-modal-backdrop" role="presentation">
          <section className="native-confirm-card" role="dialog" aria-modal="true" aria-labelledby="generation-title">
            <span>Tailoring Guardrails</span>
            <h3 id="generation-title">Generate tailored resume package?</h3>
            <dl>
              <div><dt>Company</dt><dd>{company}</dd></div>
              <div><dt>Role</dt><dd>{role}</dd></div>
              <div><dt>Source</dt><dd>{master.canonical?.name || 'Current working resume preview'}</dd></div>
            </dl>
            <ul>
              <li>Uses your Candidate Search Profile and canonical master resume.</li>
              <li>Preserves exact verified job titles, employers, dates, and metrics without fabrication.</li>
              <li>Runs through your selected AI provider with local fallback and DOCX export when `python-docx` is installed.</li>
            </ul>
            <footer>
              <button type="button" onClick={() => setReviewing(false)}>Cancel</button>
              <button type="button" className="primary" onClick={() => void generatePackage()}>Generate Package</button>
            </footer>
          </section>
        </div>
      )}
    </section>
  );
}
