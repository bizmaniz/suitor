import { FormEvent, useEffect, useState } from 'react';
import { CheckCircle2, ChevronLeft, ChevronRight, Cpu, ShieldCheck, Sparkles, Terminal, X } from 'lucide-react';
import { OnboardingStatus, request } from './api';

type EnvCheckPayload = {
  node: { version: string; ok: boolean };
  codex: { installed: boolean; path: string; version: string };
  claude: { installed: boolean; path: string; version: string };
  cursor?: { configured: boolean; fromEnvironment?: boolean; hint?: string };
  profileRoot: string;
  runtimeRoot: string;
};

type OnboardingConfigPayload = {
  config: {
    candidateName?: string;
    assistantName?: string;
    llm?: { provider?: string; model?: string; cursorModel?: string };
    intake?: {
      tier1?: { basics?: string; targetRole?: string; logistics?: string; compensation?: string };
      tier2?: { experience?: string; strengths?: string; voice?: string };
      tier3?: {
        personalityWorkflow?: string;
        managerCulture?: string;
        industryFit?: string;
        careerDirection?: string;
        tradeoffs?: string;
        dealbreakers?: string;
        excludeKeywords?: string;
        automaticRejections?: string;
        manualReview?: string;
      };
      interview?: { currentStage?: string };
    };
    connections?: {
      linkedin?: { enabled?: boolean; searchQuery?: string };
      providers?: Record<string, boolean>;
      rssFeeds?: string[];
      targetCompanies?: Array<string | { name: string; boards?: string[] }>;
    };
  };
  status: OnboardingStatus;
  stages: Array<{ key: string; title: string; questions: string[] }>;
};

export function OnboardingWizard({
  onComplete,
  onCancel,
  canCancel = false,
}: {
  onComplete: () => Promise<void>;
  onCancel?: () => void;
  canCancel?: boolean;
}) {
  const [step, setStep] = useState(0);
  const [envInfo, setEnvInfo] = useState<EnvCheckPayload | null>(null);
  const [stages, setStages] = useState<Array<{ key: string; title: string; questions: string[] }>>([]);
  const [status, setStatus] = useState<OnboardingStatus>({
    onboarded: false,
    tier1Complete: false,
    tier2Complete: false,
    tier3Complete: false,
    scanningUnlocked: false,
    tailoringUnlocked: false,
  });

  const [candidateName, setCandidateName] = useState('Candidate');
  const [assistantName, setAssistantName] = useState('Assistant');
  const [provider, setProvider] = useState<'openai' | 'anthropic' | 'cursor'>('openai');
  const [model, setModel] = useState('');
  const [cursorKeyInput, setCursorKeyInput] = useState('');
  const [cursorHint, setCursorHint] = useState('');

  const [interviewStage, setInterviewStage] = useState('baseline');
  const [interviewAnswer, setInterviewAnswer] = useState('');
  const [interviewFeedback, setInterviewFeedback] = useState('');
  const [intakeMode, setIntakeMode] = useState<'structured' | 'interview'>('structured');

  const [tier1, setTier1] = useState({ basics: '', targetRole: '', logistics: '', compensation: '' });
  const [tier2, setTier2] = useState({ experience: '', strengths: '', voice: '' });
  const [tier3, setTier3] = useState({
    dealbreakers: '',
    excludeKeywords: '',
    manualReview: '',
    tradeoffs: '',
    careerDirection: '',
  });
  const [targetCompaniesText, setTargetCompaniesText] = useState('');
  const [rssFeedsText, setRssFeedsText] = useState('');
  const [linkedinLanes, setLinkedinLanes] = useState('');
  const [cfg, setCfg] = useState<OnboardingConfigPayload['config']>({});
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    void (async () => {
      try {
        const [env, ob] = await Promise.all([
          request<EnvCheckPayload>('/api/env-check'),
          request<OnboardingConfigPayload>('/api/onboarding'),
        ]);
        setEnvInfo(env);
        setCursorHint(env.cursor?.hint || '');
        setStages(ob.stages || []);
        setStatus(ob.status);
        const loadedCfg = ob.config || {};
        setCfg(loadedCfg);
        setCandidateName(loadedCfg.candidateName || 'Candidate');
        setAssistantName(loadedCfg.assistantName || 'Assistant');
        const p = String(loadedCfg.llm?.provider || 'openai').toLowerCase();
        setProvider(p === 'cursor' ? 'cursor' : p === 'anthropic' ? 'anthropic' : 'openai');
        setModel(loadedCfg.llm?.model || loadedCfg.llm?.cursorModel || '');
        setInterviewStage(loadedCfg.intake?.interview?.currentStage || ob.stages?.[0]?.key || 'baseline');
        if (loadedCfg.intake?.tier1) {
          setTier1({
            basics: loadedCfg.intake.tier1.basics || '',
            targetRole: loadedCfg.intake.tier1.targetRole || '',
            logistics: loadedCfg.intake.tier1.logistics || '',
            compensation: loadedCfg.intake.tier1.compensation || '',
          });
        }
        if (loadedCfg.intake?.tier2) {
          setTier2({
            experience: loadedCfg.intake.tier2.experience || '',
            strengths: loadedCfg.intake.tier2.strengths || '',
            voice: loadedCfg.intake.tier2.voice || '',
          });
        }
        if (loadedCfg.intake?.tier3) {
          setTier3({
            dealbreakers: loadedCfg.intake.tier3.dealbreakers || '',
            excludeKeywords: loadedCfg.intake.tier3.excludeKeywords || '',
            manualReview: loadedCfg.intake.tier3.manualReview || '',
            tradeoffs: loadedCfg.intake.tier3.tradeoffs || '',
            careerDirection: loadedCfg.intake.tier3.careerDirection || '',
          });
        }
        const companies = (loadedCfg.connections?.targetCompanies || []).map(item =>
          typeof item === 'string' ? item : [item.name, ...(item.boards || [])].join(' | ')
        );
        setTargetCompaniesText(companies.join('\n'));
        setRssFeedsText((loadedCfg.connections?.rssFeeds || []).join('\n'));
        setLinkedinLanes(loadedCfg.connections?.linkedin?.searchQuery || '');
      } catch (reason) {
        setNotice(reason instanceof Error ? reason.message : 'Could not load onboarding state.');
      }
    })();
  }, []);

  const tier1Ready = Boolean(
    tier1.basics.trim() && tier1.targetRole.trim() && tier1.logistics.trim() && tier1.compensation.trim()
  ) || status.tier1Complete;

  async function submitInterviewTurn(event: FormEvent) {
    event.preventDefault();
    if (!interviewAnswer.trim() || busy) return;
    setBusy(true);
    setNotice('');
    try {
      const res = await request<{
        probe?: string;
        nextStage?: { key: string; title: string };
        status: OnboardingStatus;
      }>('/api/intake/chat', {
        method: 'POST',
        body: JSON.stringify({ stage: interviewStage, answer: interviewAnswer }),
      });
      setStatus(res.status);
      setInterviewAnswer('');
      setInterviewFeedback(res.probe || 'Saved to candidate profile.');
      if (res.nextStage?.key) setInterviewStage(res.nextStage.key);
    } catch (reason) {
      setNotice(reason instanceof Error ? reason.message : 'Could not record interview answer.');
    } finally {
      setBusy(false);
    }
  }

  async function saveDraft(finish = false) {
    setBusy(true);
    setNotice('');
    try {
      if (provider === 'cursor' && cursorKeyInput.trim()) {
        const keyRes = await request<{ hint?: string }>('/api/cursor', {
          method: 'POST',
          body: JSON.stringify({ apiKey: cursorKeyInput.trim() }),
        });
        setCursorHint(keyRes.hint || '');
        setCursorKeyInput('');
      }
      const parsedCompanies = targetCompaniesText
        .split(/\r?\n/)
        .map(line => line.trim())
        .filter(Boolean)
        .map(line => {
          const parts = line.split('|').map(p => p.trim()).filter(Boolean);
          return { name: parts[0], boards: parts.slice(1) };
        });
      const parsedFeeds = rssFeedsText
        .split(/\r?\n/)
        .map(line => line.trim())
        .filter(Boolean);

      const llmPayload: Record<string, string> = { provider };
      if (provider === 'cursor') {
        if (model.trim()) llmPayload.cursorModel = model.trim();
      } else if (model.trim()) {
        llmPayload.model = model.trim();
      }

      const res = await request<{ status: OnboardingStatus }>('/api/onboarding', {
        method: 'POST',
        body: JSON.stringify({
          onboarded: finish,
          candidateName: candidateName.trim() || 'Candidate',
          assistantName: assistantName.trim() || 'Assistant',
          lockedTarget: tier1.targetRole.trim() || undefined,
          compSummary: tier1.compensation.trim() || undefined,
          locationSummary: tier1.logistics.trim() || undefined,
          llm: llmPayload,
          intake: {
            tier1,
            tier2,
            tier3,
          },
          connections: {
            linkedin: {
              // Spread existing block because wholesale replace wipes extra keys.
              ...(cfg.connections?.linkedin || {}),
              enabled: Boolean(linkedinLanes.trim()),
              ...(linkedinLanes.trim() ? { searchQuery: linkedinLanes.trim() } : {}),
            },
            rssFeeds: parsedFeeds,
            targetCompanies: parsedCompanies,
          },
        }),
      });
      setStatus(res.status);
      if (finish) {
        await onComplete();
      } else {
        setNotice('Progress saved.');
      }
    } catch (reason) {
      setNotice(reason instanceof Error ? reason.message : 'Could not save onboarding configuration.');
    } finally {
      setBusy(false);
    }
  }

  const steps = [
    'Environment',
    'AI Provider',
    'Identity',
    'Candidate Profile',
    'Connections',
    'Launch',
  ];

  const activeStageObj = stages.find(s => s.key === interviewStage) || stages[0];

  return (
    <main className="suitor-wizard-backdrop" id="onboardingWizard">
      <div className="suitor-wizard-card">
        <header className="suitor-wizard-head">
          <div>
            <span className="eyebrow">First-Run Setup</span>
            <h1>Configure Suitor</h1>
          </div>
          {canCancel && onCancel && (
            <button type="button" className="quiet-button" onClick={onCancel}>
              <X size={16} /> Back to Workspace
            </button>
          )}
        </header>

        <nav className="suitor-wizard-steps" aria-label="Onboarding steps">
          {steps.map((label, idx) => (
            <button
              key={label}
              type="button"
              className={idx === step ? 'active' : idx < step ? 'done' : ''}
              onClick={() => setStep(idx)}
            >
              <span>{idx + 1}</span>
              <b>{label}</b>
            </button>
          ))}
        </nav>

        {notice && <p className="native-notice">{notice}</p>}

        {step === 0 && (
          <section className="suitor-wizard-body">
            <h2>1. Local Runtime &amp; CLI Check</h2>
            <p className="muted-copy">
              Suitor runs locally on your machine with no telemetry. Verify Node.js and at least one AI provider below.
            </p>
            <div className="wizard-check-grid">
              <article className="wizard-check-item">
                <Terminal size={18} />
                <div>
                  <strong>Node.js {envInfo?.node.version || ''}</strong>
                  <span>{!envInfo ? 'Checking local Node.js runtime...' : envInfo.node.ok ? 'Meets Node 22.13+ requirement' : 'Upgrade to Node 22.13.0+'}</span>
                </div>
                <em>{!envInfo ? 'Checking' : envInfo.node.ok ? 'Ready' : 'Action needed'}</em>
              </article>
              <article className="wizard-check-item">
                <Cpu size={18} />
                <div>
                  <strong>OpenAI Codex CLI</strong>
                  <span>{!envInfo ? 'Checking...' : envInfo.codex.installed ? envInfo.codex.version || 'Detected in PATH' : 'Not detected in PATH'}</span>
                </div>
                <em>{!envInfo ? 'Checking' : envInfo.codex.installed ? 'Installed' : 'Optional'}</em>
              </article>
              <article className="wizard-check-item">
                <Sparkles size={18} />
                <div>
                  <strong>Anthropic Claude Code CLI</strong>
                  <span>{!envInfo ? 'Checking...' : envInfo.claude.installed ? envInfo.claude.version || 'Detected in PATH' : 'Not detected in PATH'}</span>
                </div>
                <em>{!envInfo ? 'Checking' : envInfo.claude.installed ? 'Installed' : 'Optional'}</em>
              </article>
              <article className="wizard-check-item">
                <ShieldCheck size={18} />
                <div>
                  <strong>Cursor SDK</strong>
                  <span>{envInfo?.cursor?.configured ? `Key configured (${envInfo.cursor.hint || 'set'})` : 'Configure API key in next step if using Cursor'}</span>
                </div>
                <em>{envInfo?.cursor?.configured ? 'Configured' : 'Optional'}</em>
              </article>
            </div>
          </section>
        )}

        {step === 1 && (
          <section className="suitor-wizard-body">
            <h2>2. Choose Your AI Provider</h2>
            <p className="muted-copy">
              Chat, verified-scan scoring, Add JD scoring, and resume tailoring all honor your selected provider and fall back locally if unavailable—never switching silently to another vendor.
            </p>
            <div className="wizard-provider-cards" role="radiogroup" aria-label="LLM provider">
              {([
                { id: 'openai', title: 'ChatGPT via Codex CLI', sub: 'Uses your local `codex` CLI login in read-only sandbox mode.' },
                { id: 'anthropic', title: 'Claude via Claude Code CLI', sub: 'Uses your local `claude` CLI login with tools disabled for scoring and tailoring.' },
                { id: 'cursor', title: 'Cursor Agent SDK', sub: 'Uses `@cursor/sdk` with a key stored in `.suitor-runtime/provider-secrets.json` (never in config).' },
              ] as const).map(option => (
                <label key={option.id} className={`wizard-radio-card${provider === option.id ? ' active' : ''}`}>
                  <input
                    type="radio"
                    name="llmProvider"
                    checked={provider === option.id}
                    onChange={() => setProvider(option.id)}
                  />
                  <div>
                    <strong>{option.title}</strong>
                    <small>{option.sub}</small>
                  </div>
                </label>
              ))}
            </div>
            <div className="native-form">
              <label className="full">
                Optional model override ({provider === 'cursor' ? 'e.g. composer-2.5, claude-4-sonnet, gpt-5' : provider === 'anthropic' ? 'e.g. sonnet, opus, haiku' : 'leave blank for Codex default'})
                <input value={model} onChange={e => setModel(e.target.value)} placeholder={provider === 'cursor' ? 'composer-2.5' : provider === 'anthropic' ? 'sonnet' : 'default'} />
              </label>
              {provider === 'cursor' && (
                <label className="full">
                  Cursor API Key {cursorHint ? `(saved: ${cursorHint} — leave blank to keep)` : '(stored with restricted permissions)'}
                  <input
                    type="password"
                    value={cursorKeyInput}
                    onChange={e => setCursorKeyInput(e.target.value)}
                    placeholder="cur_..."
                    autoComplete="off"
                  />
                </label>
              )}
            </div>
          </section>
        )}

        {step === 2 && (
          <section className="suitor-wizard-body">
            <h2>3. Candidate &amp; Assistant Names</h2>
            <div className="native-form">
              <label>
                Your preferred name
                <input value={candidateName} onChange={e => setCandidateName(e.target.value)} placeholder="Alex Rivera" />
              </label>
              <label>
                Assistant name
                <input value={assistantName} onChange={e => setAssistantName(e.target.value)} placeholder="Scout" />
              </label>
            </div>
          </section>
        )}

        {step === 3 && (
          <section className="suitor-wizard-body">
            <div className="wizard-mode-bar">
              <h2>4. Candidate Search Profile</h2>
              <div className="segmented-toggle">
                <button type="button" className={intakeMode === 'structured' ? 'active' : ''} onClick={() => setIntakeMode('structured')}>Structured Form</button>
                <button type="button" className={intakeMode === 'interview' ? 'active' : ''} onClick={() => setIntakeMode('interview')}>Guided Interview</button>
              </div>
            </div>
            <div className="unlock-pills">
              <span className={tier1Ready ? 'ok' : ''}>Tier 1 (Unlocks Scanning): {tier1Ready ? 'Complete' : 'Required'}</span>
              <span className={(tier2.experience && tier2.strengths && tier2.voice) || status.tier2Complete ? 'ok' : ''}>
                Tier 2 (Unlocks Tailoring): {(tier2.experience && tier2.strengths && tier2.voice) || status.tier2Complete ? 'Complete' : 'Recommended'}
              </span>
            </div>

            {intakeMode === 'structured' ? (
              <div className="native-form">
                <label>
                  Baseline facts (current title, domain, work auth) *
                  <textarea rows={2} value={tier1.basics} onChange={e => setTier1({ ...tier1, basics: e.target.value })} placeholder="Senior Operations Lead, 9 years SaaS experience, US authorized" />
                </label>
                <label>
                  Target role direction *
                  <textarea rows={2} value={tier1.targetRole} onChange={e => setTier1({ ...tier1, targetRole: e.target.value })} placeholder="Director of Business Operations, Chief of Staff, VP Operations" />
                </label>
                <label>
                  Location &amp; work mode *
                  <input value={tier1.logistics} onChange={e => setTier1({ ...tier1, logistics: e.target.value })} placeholder="Remote (US) or Hybrid in Boston, MA" />
                </label>
                <label>
                  Compensation floor &amp; target *
                  <input value={tier1.compensation} onChange={e => setTier1({ ...tier1, compensation: e.target.value })} placeholder="$160,000 base floor, $185,000+ target" />
                </label>
                <label>
                  Verified experience &amp; proof (Tier 2)
                  <textarea rows={2} value={tier2.experience} onChange={e => setTier2({ ...tier2, experience: e.target.value })} placeholder="Scaled post-Series B operating cadence from 60 to 240 employees..." />
                </label>
                <label>
                  Core strengths &amp; voice guardrails (Tier 2)
                  <textarea rows={2} value={tier2.strengths} onChange={e => setTier2({ ...tier2, strengths: e.target.value, voice: tier2.voice || 'Direct, concrete, no buzzwords' })} placeholder="Cross-functional execution, financial modeling, crisp executive writing" />
                </label>
                <label>
                  Exclude keywords (comma-separated, Tier 3)
                  <input value={tier3.excludeKeywords} onChange={e => setTier3({ ...tier3, excludeKeywords: e.target.value })} placeholder="commission only, unpaid, clearance required" />
                </label>
                <label>
                  Manual-review flags (comma-separated, Tier 3)
                  <input value={tier3.manualReview} onChange={e => setTier3({ ...tier3, manualReview: e.target.value })} placeholder="heavy travel, 5 days onsite" />
                </label>
              </div>
            ) : (
              <form className="native-form" onSubmit={submitInterviewTurn}>
                <div className="full">
                  <strong>{activeStageObj?.title || 'Profile Stage'}</strong>
                  <ul>
                    {(activeStageObj?.questions || []).map(q => <li key={q}>{q}</li>)}
                  </ul>
                </div>
                <label className="full">
                  Your answer
                  <textarea rows={4} value={interviewAnswer} onChange={e => setInterviewAnswer(e.target.value)} placeholder="Share concrete examples, constraints, and non-negotiables..." />
                </label>
                <button type="submit" disabled={busy || !interviewAnswer.trim()}>Save Stage Response</button>
                {interviewFeedback && <p className="native-notice">{interviewFeedback}</p>}
              </form>
            )}
          </section>
        )}

        {step === 4 && (
          <section className="suitor-wizard-body">
            <h2>5. Discovery Sources &amp; Target Companies</h2>
            <p className="muted-copy">
              Suitor ships with 34 ATS and job-board adapters. Add target companies (optionally followed by <code>| https://...</code> direct board URLs), LinkedIn search lanes separated by <code>;</code>, or custom RSS feeds.
            </p>
            <div className="native-form">
              <label className="full">
                LinkedIn search lanes (semicolon-separated; each lane runs its own quota)
                <input value={linkedinLanes} onChange={e => setLinkedinLanes(e.target.value)} placeholder="Director of Operations; Chief of Staff; Strategy and Operations" />
              </label>
              <label>
                Target companies (one per line, optional <code>Name | https://board-url</code>)
                <textarea rows={5} value={targetCompaniesText} onChange={e => setTargetCompaniesText(e.target.value)} placeholder={"Stripe | https://boards.greenhouse.io/stripe\nLinear | https://jobs.ashbyhq.com/linear"} />
              </label>
              <label>
                Custom RSS feed URLs (one per line)
                <textarea rows={5} value={rssFeedsText} onChange={e => setRssFeedsText(e.target.value)} placeholder="https://weworkremotely.com/remote-jobs.rss" />
              </label>
            </div>
          </section>
        )}

        {step === 5 && (
          <section className="suitor-wizard-body">
            <h2>6. Ready to Launch</h2>
            <p className="muted-copy">
              Saving writes <code>Candidate Search Profile.md</code>, <code>Candidate Search Profile.json</code>, <code>Job Scan Prompt.md</code>, and <code>portals.yml</code> inside your local profile folder.
            </p>
            <div className="wizard-check-grid">
              <article className="wizard-check-item">
                <CheckCircle2 size={18} />
                <div>
                  <strong>Candidate &amp; Assistant</strong>
                  <span>{candidateName} partnered with {assistantName} ({provider})</span>
                </div>
              </article>
              <article className="wizard-check-item">
                <CheckCircle2 size={18} />
                <div>
                  <strong>Scanning Gate</strong>
                  <span>{tier1Ready ? 'Unlocked — Tier 1 profile complete' : 'Complete Tier 1 fields in Step 4 to unlock scanning'}</span>
                </div>
              </article>
            </div>
          </section>
        )}

        <footer className="suitor-wizard-foot">
          <button type="button" className="quiet-button" disabled={step === 0 || busy} onClick={() => setStep(s => Math.max(0, s - 1))}>
            <ChevronLeft size={16} /> Previous
          </button>
          <div className="wizard-foot-right">
            <button type="button" className="quiet-button" disabled={busy} onClick={() => void saveDraft(false)}>
              Save draft
            </button>
            {step < steps.length - 1 ? (
              <button type="button" className="primary-btn" onClick={() => setStep(s => Math.min(steps.length - 1, s + 1))}>
                Next <ChevronRight size={16} />
              </button>
            ) : (
              <button type="button" className="primary-btn" disabled={busy || !tier1Ready} onClick={() => void saveDraft(true)}>
                {busy ? 'Launching...' : 'Finish & Open Suitor'}
              </button>
            )}
          </div>
        </footer>
      </div>
    </main>
  );
}
