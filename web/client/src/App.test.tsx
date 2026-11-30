import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';
import { cleanAssistantText, extractAppActions } from './api';
import { applicationBucket, applicationStats, generationDownloads } from './WorkspacesWork';

function jsonResponse(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('Suitor unified React workspace', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('parses app-actions and strips action markers from assistant text', () => {
    const raw = 'Great fit.\n\n[app-action] {"type":"scan-decision","decision":"shortlisted","company":"Acme","role":"Lead","score":82}\n\n[process exited with code 0]';
    const actions = extractAppActions(raw);
    expect(actions).toHaveLength(1);
    expect(actions[0].company).toBe('Acme');
    expect(cleanAssistantText(raw)).toBe('Great fit.');
  });

  it('buckets application cards and parses download links accurately', () => {
    const cards = [
      { company: 'Alpha', role: 'Ops Lead', status: 'submitted' },
      { company: 'Beta', role: 'Chief of Staff', status: 'screen_scheduled' },
      { company: 'Gamma', role: 'Director', status: 'rejected' },
    ];
    expect(applicationBucket(cards[0])).toBe('applied');
    expect(applicationBucket(cards[1])).toBe('interviews');
    expect(applicationBucket(cards[2])).toBe('rejected');
    const stats = applicationStats(cards);
    expect(stats.applied).toBe(3);
    expect(stats.stillAlive).toBe(2);
    expect(stats.interviews).toBe(1);

    const dl = generationDownloads('Done\nDownload: Resume.docx | /api/download?path=Applications%2FResume.docx\n');
    expect(dl).toEqual([{ name: 'Resume.docx', path: '/api/download?path=Applications%2FResume.docx' }]);
  });

  it('renders login dialog referencing local.app-token when /api/bootstrap returns 401', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(jsonResponse({ error: 'Authentication required' }, 401));
    render(<App />);
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Unlock Suitor' })).toBeInTheDocument();
    });
    expect(screen.getByText(/local\.app-token/)).toBeInTheDocument();
  });

  it('renders OnboardingWizard seamlessly when profile is not yet onboarded', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async input => {
      const url = String(input);
      if (url.includes('/api/bootstrap')) {
        return jsonResponse({
          candidate: 'Alex Rivera',
          candidateFirst: 'Alex',
          candidateInitials: 'AR',
          assistantName: 'Scout',
          lockedTarget: 'Operations Lead',
          compSummary: '$160,000 floor',
          compDetail: '',
          locationSummary: 'Remote',
          trackerCards: [],
          captures: [],
          chatHistory: [],
          onboarding: {
            onboarded: false,
            tier1Complete: false,
            tier2Complete: false,
            tier3Complete: false,
            scanningUnlocked: false,
            tailoringUnlocked: false,
          },
        });
      }
      if (url.includes('/api/env-check')) {
        return jsonResponse({
          node: { version: 'v22.14.0', ok: true },
          codex: { installed: true, path: 'codex', version: '1.0' },
          claude: { installed: false, path: '', version: '' },
          cursor: { configured: false },
          profileRoot: '/tmp/profile',
          runtimeRoot: '/tmp/profile/.suitor-runtime',
        });
      }
      if (url.includes('/api/onboarding')) {
        return jsonResponse({
          config: { candidateName: 'Alex Rivera', assistantName: 'Scout' },
          status: { onboarded: false, tier1Complete: false, tier2Complete: false, tier3Complete: false, scanningUnlocked: false, tailoringUnlocked: false },
          stages: [{ key: 'baseline', title: 'Baseline', questions: ['Current title?'] }],
        });
      }
      return jsonResponse({});
    });

    render(<App />);
    await waitFor(() => {
      expect(screen.getByText('Configure Suitor')).toBeInTheDocument();
    });
  });

  it('switches across unified workspaces and preserves unsaved application notes when adding a timeline event', async () => {
    let timelineRows = [{ id: 1, happened_at: '2026-05-01', kind: 'applied', note: 'Submitted online' }];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.includes('/api/bootstrap')) {
        return jsonResponse({
          candidate: 'Sample Candidate',
          candidateFirst: 'Sample',
          candidateInitials: 'SC',
          assistantName: 'Scout',
          lockedTarget: 'Director of Operations',
          compSummary: '$165,000 floor',
          compDetail: '',
          locationSummary: 'Remote',
          trackerCards: [{ company: 'Example Corp', role: 'Ops Director', status: 'submitted', score: 84 }],
          captures: [],
          chatHistory: [],
          learningSummary: {
            shortlistFloor: 75,
            tracker: { totalCards: 1, sourceCounts: [{ name: 'Referral', count: 1 }] },
          },
          onboarding: {
            onboarded: true,
            tier1Complete: true,
            tier2Complete: true,
            tier3Complete: false,
            scanningUnlocked: true,
            tailoringUnlocked: true,
          },
        });
      }
      if (url.includes('/api/application-notes')) {
        return jsonResponse({
          ok: true,
          notes: { salary_asked: '$180k', contact: '', applied_via: 'Referral', notes: '' },
          timeline: timelineRows,
        });
      }
      if (url.includes('/api/application-timeline') && init?.method === 'POST') {
        timelineRows = [...timelineRows, { id: 2, happened_at: '2026-05-04', kind: 'screen', note: 'Recruiter call booked' }];
        return jsonResponse({ ok: true, timeline: timelineRows });
      }
      if (url.includes('/api/board')) {
        return jsonResponse({
          roles: [{ identity: 'example corp::ops director', title: 'Ops Director', company: 'Example Corp', role: 'Ops Director', link: 'https://example.com/1', source: 'Greenhouse', location: 'Remote', comp: '$180k', score: 88, scoreText: '', action: 'Apply', applyType: '', verification: 'verified', reportFile: '', reportDate: '', needsDetails: false, passed: false, timesSeen: 1 }],
          shortlistFloor: 75,
        });
      }
      if (url.includes('/api/jd-jobs')) return jsonResponse({ jobs: [] });
      if (url.includes('/api/learning-summary')) {
        return jsonResponse({
          shortlistFloor: 75,
          tracker: { totalCards: 1, sourceCounts: [{ name: 'Referral', count: 1 }] },
        });
      }
      if (url.includes('/api/source-tuning/audit')) return jsonResponse({ audit: null });
      return jsonResponse({});
    });

    render(<App />);
    await waitFor(() => {
      expect(screen.getByText('Example Corp')).toBeInTheDocument();
    });

    // Open Notes & Timeline drawer and verify unsaved edits stay intact when adding a timeline event
    fireEvent.click(screen.getByRole('button', { name: /Notes & Timeline/i }));
    const contactInput = await screen.findByPlaceholderText(/Jordan Lee/i);
    fireEvent.change(contactInput, { target: { value: 'Taylor Morgan (Unsaved Draft)' } });
    fireEvent.change(screen.getByLabelText('Timeline note'), { target: { value: 'Recruiter call booked' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));

    await waitFor(() => {
      expect(screen.getByText('Recruiter call booked')).toBeInTheDocument();
    });
    expect((contactInput as HTMLInputElement).value).toBe('Taylor Morgan (Unsaved Draft)');

    fireEvent.click(screen.getByRole('button', { name: /Close/i }));

    // Navigate to Job Board and Learning workspaces
    fireEvent.click(screen.getByRole('button', { name: /Job Board/i }));
    await waitFor(() => {
      expect(screen.getByText(/Scored Roles & JD Queue/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Learning/i }));
    await waitFor(() => {
      expect(screen.getByText('Referral')).toBeInTheDocument();
    });
  });
});
