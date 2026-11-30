export type ApplicationCard = {
  company?: string;
  role?: string;
  title?: string;
  section?: string;
  status?: string;
  score?: number | string | null;
  scoreBreakdown?: string;
  scoreDate?: string;
  compensation?: string;
  location?: string;
  nextAction?: string;
  url?: string;
  noteCount?: number;
  timelineCount?: number;
  fields?: Record<string, string>;
};

export type Capture = {
  id: string;
  company?: string;
  role?: string;
  url?: string;
  source?: string;
  notes?: string;
  jdTextExcerpt?: string;
  createdAt?: string;
  updatedAt?: string;
};

export type ChatEntry = { role: 'user' | 'assistant' | 'system'; message: string; at?: string };

export type ChatAttachment = {
  name: string;
  path: string;
  textPath?: string;
  mime?: string;
  kind?: 'image' | 'file';
};

export type AppAction = Record<string, unknown> & { type?: string };

export type ScanRole = {
  title: string;
  company?: string;
  role?: string;
  score?: number | null;
  scoreBreakdown?: string;
  verification?: string;
  source?: string;
  location?: string;
  comp?: string;
  url?: string;
  riskFlags?: string[];
  learningEvidence?: string;
  recommendation?: string;
  action?: string;
  bucket?: string;
  reportFile?: string;
  status?: string;
};

export type ScanViewPayload = {
  reportFile: string;
  reportDate: string;
  updatedAt: string;
  shortlistFloor: number;
  reviewed: number;
  counts: Record<string, number>;
  buckets: Record<string, ScanRole[]>;
};

export type BoardRole = {
  identity: string;
  title: string;
  company: string;
  role: string;
  link: string;
  source: string;
  location: string;
  comp: string;
  score: number | null;
  scoreText: string;
  action: string;
  applyType: string;
  verification: string;
  reportFile: string;
  reportDate: string;
  needsDetails: boolean;
  passed: boolean;
  timesSeen: number;
};

export type JdQueueJob = {
  identity: string;
  company: string;
  role: string;
  url: string;
  status: 'queued' | 'running' | 'error' | string;
  error: string;
  queuedAt: string;
  startedAt: string;
  finishedAt: string;
};

export type MasterResumeFile = {
  name: string;
  path: string;
  version?: number | string;
  ext?: string;
  size?: number;
  modified?: string;
  textPath?: string;
  downloadPath?: string;
  promotedAt?: string;
  source?: string;
};

export type MasterResumeState = {
  canonical: MasterResumeFile | null;
  pending: MasterResumeFile | null;
  files?: MasterResumeFile[];
};

export type ResumeLibraryFile = {
  area: string;
  name: string;
  rel: string;
  size: number;
  modified: string;
  downloadPath: string;
};

export type AssessmentItem = {
  name: string;
  path?: string;
  size?: number;
  modified?: string;
  summary?: string;
  downloadPath?: string;
};

export type BrowserStatus = {
  state?: string;
  activeSource?: string;
  sourceLabel?: string;
  currentUrl?: string;
  resultCount?: number;
  updatedAt?: string;
  screenshotUrl?: string;
  hasResults?: boolean;
  sessionLabel?: string;
  sessionReason?: string;
  logs?: Array<{ at?: string; text?: string }>;
  defaults?: { query?: string; filterSummary?: string; resultLimit?: number };
};

export type BrowserResults = {
  generatedAt?: string;
  source?: string;
  sourceLabel?: string;
  query?: string;
  consumedAt?: string;
  results?: Array<{ title?: string; company?: string; location?: string; compensation?: string; url?: string; source?: string }>;
};

export type OnboardingStatus = {
  onboarded: boolean;
  tier1Complete: boolean;
  tier2Complete: boolean;
  tier3Complete: boolean;
  scanningUnlocked: boolean;
  tailoringUnlocked: boolean;
};

export type LearningSummary = {
  generatedAt?: string;
  shortlistFloor?: number;
  tracker?: {
    totalCards?: number;
    statusCounts?: Record<string, number>;
    sourceCounts?: Array<{ name: string; count: number }>;
    positiveSources?: Array<{ name: string; count: number }>;
    rejectedSources?: Array<{ name: string; count: number }>;
    positiveRoleTerms?: Array<{ name: string; count: number }>;
  };
  scanDecisions?: {
    totalDecisions?: number;
    bySource?: Array<{ source: string; total: number; decisions: Record<string, number> }>;
    recentDecisions?: Array<{ decision: string; title: string; company: string; role: string; score: number | null; reason: string; source: string }>;
  };
  cohortConversion?: {
    staleWindowDays: number;
    recentOpen: number;
    staleNoResponse: number;
    interviewsOrOffers: number;
    bySource: Array<{
      source: string;
      totalSubmitted: number;
      recentOpen: number;
      staleNoResponse: number;
      rejected: number;
      interviewsOrOffers: number;
      matureAttempts: number;
      responseRate: number;
      silentRate: number;
    }>;
    cautions: string[];
  };
  sourceAudit?: SourceAuditSummary | null;
  guidance?: string[];
};

export type SourceAuditSummary = {
  generatedAt: string;
  scope: string;
  companiesScanned: number;
  totalFound: number;
  freshCount: number;
  totalDupes: number;
  totalFilteredTitle: number;
  totalFilteredLocation: number;
  totalFilteredComp: number;
  sourceRows: Array<{ source: string; targets: number; found: number; added: number; filtered: number; dupes: number; errors: number }>;
  freshSamples: Array<{ company: string; title: string; location: string; url: string; source: string }>;
  errors: Array<{ company: string; error: string }>;
  nextActions: Array<{ id: string; title: string; detail: string }>;
};

export type ConnectionStatus = {
  database?: { enabled: boolean; status: string; jobCount: number; applicationCount: number; captureCount: number };
  linkedin?: { enabled: boolean; status: string; dataStored: string; searchQuery?: string };
  providers?: Array<{ name: string; enabled: boolean }>;
  adzuna?: { enabled: boolean; status: string; fromEnvironment?: boolean; search?: { what: string; where: string; country: string } };
  cursor?: { configured: boolean; fromEnvironment?: boolean; hint?: string };
  customRss?: { count: number };
  targetCompanies?: { count: number; withBoards?: number; generatedBoards?: Array<{ name: string; provider: string; careersUrl: string }> };
  email?: { enabled: boolean; status: string; importedCount: number };
};

export type BootstrapPayload = {
  appName?: string;
  candidate: string;
  candidateFirst: string;
  candidateInitials: string;
  assistantName: string;
  personKey?: string;
  shortlistFloor?: number;
  lockedTarget: string;
  compSummary: string;
  compDetail: string;
  locationSummary: string;
  llm?: { provider?: string; model?: string; cursorModel?: string; permissionMode?: string };
  trackerCards: ApplicationCard[];
  files?: ResumeLibraryFile[];
  assessments?: AssessmentItem[];
  captures: Capture[];
  masterResume?: MasterResumeState;
  browser?: BrowserStatus;
  connections?: ConnectionStatus;
  learningSummary?: LearningSummary;
  chatHistory: ChatEntry[];
  resumePreview?: string;
  onboarding?: OnboardingStatus;
};

const TOKEN_KEY = 'suitorAppToken';

const CONNECTION_FAILURE_MESSAGE = 'Suitor server is offline or unreachable. Start Suitor, refresh this page, and try again.';

function friendlyConnectionError(reason: unknown, interrupted = false) {
  const message = reason instanceof Error ? reason.message : String(reason || '');
  const networkFailure = reason instanceof TypeError || /failed to fetch|network\s*error|load failed|connection.*(?:closed|reset|refused)/i.test(message);
  if (!networkFailure) return reason instanceof Error ? reason : new Error(message || 'The request failed.');
  return new Error(interrupted
    ? 'The Suitor server connection was interrupted while this action was running. Restart Suitor, refresh this page, and try again.'
    : CONNECTION_FAILURE_MESSAGE);
}

export function storedToken() {
  return localStorage.getItem(TOKEN_KEY) || '';
}

export function storeToken(token: string) {
  localStorage.setItem(TOKEN_KEY, token);
}

export async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  const token = storedToken();
  if (token) headers.set('X-Suitor-App-Token', token);
  if (options.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  let response: Response;
  try {
    response = await fetch(path, { ...options, headers, credentials: 'same-origin' });
  } catch (reason) {
    throw friendlyConnectionError(reason);
  }
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    const error = new Error(body.error || `Request failed (${response.status}).`) as Error & { status?: number };
    error.status = response.status;
    throw error;
  }
  return response.json() as Promise<T>;
}

export async function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error || new Error(`Could not read ${file.name}.`));
    reader.readAsDataURL(file);
  });
}

export async function uploadChatAttachment(file: File): Promise<ChatAttachment> {
  const dataUrl = await readFileAsDataUrl(file);
  return request<ChatAttachment>('/api/upload', {
    method: 'POST',
    body: JSON.stringify({ name: file.name, dataUrl }),
  });
}

export async function streamChat(message: string, attachments: ChatAttachment[], activeView: string, onChunk: (text: string) => void) {
  const headers = new Headers({ 'Content-Type': 'application/json' });
  const token = storedToken();
  if (token) headers.set('X-Suitor-App-Token', token);
  let response: Response;
  try {
    response = await fetch('/api/chat', {
      method: 'POST',
      headers,
      credentials: 'same-origin',
      body: JSON.stringify({ message, attachments, view: { activeView } }),
    });
  } catch (reason) {
    throw friendlyConnectionError(reason);
  }
  if (!response.ok || !response.body) {
    const payload = await response.json().catch(() => ({}));
    throw new Error(payload.error || `Assistant request failed (${response.status}).`);
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let text = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      text += decoder.decode(value, { stream: true });
      onChunk(cleanAssistantText(text));
    }
  } catch (reason) {
    throw friendlyConnectionError(reason, true);
  }
  const clean = cleanAssistantText(text);
  try {
    await applyAppActions(text);
  } catch (reason) {
    const detail = reason instanceof Error ? reason.message : 'Unknown tracker error.';
    return `${clean}\n\nTracker update failed: ${detail}`.trim();
  }
  return clean;
}

import { extractAppActions as parseAppActions } from '../../app_actions.mjs';

export function extractAppActions(value: string): AppAction[] {
  return parseAppActions(value) as AppAction[];
}

const ACTION_ENDPOINTS: Record<string, string> = {
  'application-submitted': '/api/application-submitted',
  'application-rejected': '/api/application-rejected',
  'application-stage-update': '/api/application-stage-update',
  'application-follow-up': '/api/application-follow-up',
  'application-contact': '/api/contacts',
  'scan-decision': '/api/scan-state/decision',
  'browser-results-clear': '/api/browser/results/clear',
};

export async function applyAppActions(value: string) {
  const actions = extractAppActions(value).filter(action => action.type && ACTION_ENDPOINTS[action.type]);
  for (const action of actions) {
    const endpoint = ACTION_ENDPOINTS[String(action.type)];
    const body = action.type === 'browser-results-clear'
      ? { reason: action.reason || 'Cleared from Suitor chat confirmation.' }
      : action;
    await request(endpoint, { method: 'POST', body: JSON.stringify(body) });
  }
  if (actions.length && typeof window !== 'undefined') window.dispatchEvent(new Event('suitor:data-changed'));
  return actions.length;
}

export async function streamRequest(path: string, body: unknown, onChunk: (text: string) => void) {
  const headers = new Headers({ 'Content-Type': 'application/json' });
  const token = storedToken();
  if (token) headers.set('X-Suitor-App-Token', token);
  let response: Response;
  try {
    response = await fetch(path, {
      method: 'POST',
      headers,
      credentials: 'same-origin',
      body: JSON.stringify(body),
    });
  } catch (reason) {
    throw friendlyConnectionError(reason);
  }
  if (!response.ok || !response.body) {
    const payload = await response.json().catch(() => ({}));
    throw new Error(payload.error || `Request failed (${response.status}).`);
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let text = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      text += decoder.decode(value, { stream: true });
      onChunk(text);
    }
  } catch (reason) {
    throw friendlyConnectionError(reason, true);
  }
  return text.trim();
}

export function cleanAssistantText(value: string) {
  return String(value || '')
    .replace(/(?:^|\n)\[app-action\]\s*\{[^\n]*\}\s*(?=\n|$)/gi, '\n')
    .replace(/\n\n\[process exited with code \d+\]\s*$/i, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export async function download(path: string, filename: string) {
  const headers = new Headers();
  const token = storedToken();
  if (token) headers.set('X-Suitor-App-Token', token);
  const response = await fetch(path, { headers, credentials: 'same-origin' });
  if (!response.ok) throw new Error(`Download failed (${response.status}).`);
  const objectUrl = URL.createObjectURL(await response.blob());
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = filename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}
