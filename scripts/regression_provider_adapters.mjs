#!/usr/bin/env node

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const tempConfigDir = mkdtempSync(join(tmpdir(), 'suitor-provider-regression-'));
process.env.SUITOR_CONFIG_DIR = tempConfigDir;
process.env.SUITOR_WEBSEARCH_DELAY_MS = process.env.SUITOR_WEBSEARCH_DELAY_MS || '5';
process.on('exit', () => {
  try { rmSync(tempConfigDir, { recursive: true, force: true }); } catch {}
});

import adzuna from '../providers/adzuna.mjs';
import apple from '../providers/apple.mjs';
import ashby from '../providers/ashby.mjs';
import avature from '../providers/avature.mjs';
import bamboohr from '../providers/bamboohr.mjs';
import breezy from '../providers/breezy.mjs';
import builtin from '../providers/builtin.mjs';
import comeet from '../providers/comeet.mjs';
import chiefofstaffjob from '../providers/chiefofstaffjob.mjs';
import consider from '../providers/consider.mjs';
import cosnetwork from '../providers/cosnetwork.mjs';
import getro from '../providers/getro.mjs';
import google from '../providers/google.mjs';
import greenhouse from '../providers/greenhouse.mjs';
import healthtechnerds from '../providers/healthtechnerds.mjs';
import himalayas, { himalayasApiUrl } from '../providers/himalayas.mjs';
import jobboardly from '../providers/jobboardly.mjs';
import jboard from '../providers/jboard.mjs';
import lever from '../providers/lever.mjs';
import muse from '../providers/muse.mjs';
import niceboard from '../providers/niceboard.mjs';
import paylocity from '../providers/paylocity.mjs';
import personio from '../providers/personio.mjs';
import pinpoint from '../providers/pinpoint.mjs';
import recruitee from '../providers/recruitee.mjs';
import rippling from '../providers/rippling.mjs';
import rockhealth from '../providers/rockhealth.mjs';
import rss from '../providers/rss.mjs';
import sage from '../providers/sage.mjs';
import smartrecruiters from '../providers/smartrecruiters.mjs';
import websearch from '../providers/websearch.mjs';
import workable from '../providers/workable.mjs';
import workday from '../providers/workday.mjs';
import ycombinator from '../providers/ycombinator.mjs';
import { salaryFromText } from '../providers/_compensation.mjs';
import { makeHttpCtx } from '../providers/_http.mjs';

function fakeCtx({ json = {}, text = {} } = {}) {
  return {
    transport: 'http',
    async fetchJson(url) {
      if (!(url in json)) throw new Error(`unexpected JSON URL: ${url}`);
      return json[url];
    },
    async fetchText(url) {
      if (!(url in text)) throw new Error(`unexpected text URL: ${url}`);
      return text[url];
    },
  };
}

assert.equal(salaryFromText('Compensation: $9'), '', 'salary extraction should ignore tiny orphaned currency fragments');
assert.equal(salaryFromText('Compensation: $90K - $120K'), '$90K - $120K', 'salary extraction should keep real K ranges');
assert.equal(salaryFromText('Base salary range: $185,000 - $225,000'), '$185,000 - $225,000', 'salary extraction should keep full salary ranges');

const himalayasEntry = {
  name: 'Himalayas - Chief of Staff',
  provider: 'himalayas',
  himalayas_query: 'chief of staff',
  himalayas_country: 'US',
  himalayas_seniority: ['Director', 'Executive'],
  himalayas_include_terms: ['Chief of Staff', 'Strategic Operations'],
  himalayas_exclude_terms: ['Technical Chief of Staff', 'Engineering'],
  limit: 5,
};
const himalayasUrl = himalayasApiUrl(himalayasEntry, 1);
assert.deepEqual(himalayas.detect(himalayasEntry), { url: himalayasUrl });
assert.deepEqual(await himalayas.fetch(himalayasEntry, fakeCtx({
  json: {
    [himalayasUrl]: {
      totalCount: 2,
      jobs: [{
        guid: 'himalayas-101',
        title: 'Director, Chief of Staff & Business Operations',
        companyName: 'Operator AI',
        applicationLink: 'https://himalayas.app/companies/operator-ai/jobs/director-chief-of-staff',
        description: '<p>Run strategic operations, executive cadence, and decision follow-through.</p>',
        minSalary: 185000,
        maxSalary: 225000,
        currency: 'USD',
        salaryPeriod: 'annual',
        locationRestrictions: [{ alpha2: 'US', name: 'United States' }],
        pubDate: Date.parse('2026-07-10T00:00:00Z'),
      }, {
        guid: 'himalayas-102',
        title: 'Technical Chief of Staff, Engineering',
        companyName: 'Code AI',
        applicationLink: 'https://himalayas.app/companies/code-ai/jobs/technical-chief-of-staff',
        description: '<p>Lead engineering architecture.</p>',
      }, {
        guid: 'himalayas-103',
        title: 'Director, Strategic Operations',
        companyName: 'Metadata Conflict Co',
        applicationLink: 'https://himalayas.app/companies/metadata-conflict/jobs/director-strategic-operations',
        description: '<h3>LOCATION: Remote, Philippines</h3><h3>Company Overview:</h3><p>Lead strategic operations and executive cadence.</p>',
        locationRestrictions: [{ alpha2: 'US', name: 'United States' }],
      }],
    },
  },
})), [{
  title: 'Director, Chief of Staff & Business Operations',
  company: 'Operator AI',
  url: 'https://himalayas.app/companies/operator-ai/jobs/director-chief-of-staff',
  location: 'Remote - United States',
  compensation: '$185,000 - $225,000 per year',
  description: 'Run strategic operations, executive cadence, and decision follow-through.',
  datePosted: '2026-07-10',
}, {
  title: 'Director, Strategic Operations',
  company: 'Metadata Conflict Co',
  url: 'https://himalayas.app/companies/metadata-conflict/jobs/director-strategic-operations',
  location: 'Philippines',
  compensation: '',
  description: 'LOCATION: Remote, Philippines Company Overview: Lead strategic operations and executive cadence.',
  datePosted: '',
}], 'Himalayas provider should retain direct attribution URL, full metadata, salary, remote restrictions, and source-specific filters');

const providerCoverage = spawnSync(process.execPath, ['scripts/provider_smoke.mjs', '--coverage'], { encoding: 'utf-8' });
assert.equal(providerCoverage.status, 0, 'provider smoke coverage command should run cleanly');
const providerCoverageJson = JSON.parse(providerCoverage.stdout);
assert.ok(
  !providerCoverageJson.criticalDirectProvidersWithoutLiveSmoke.includes('greenhouse')
    && !providerCoverageJson.criticalDirectProvidersWithoutLiveSmoke.includes('ashby')
    && !providerCoverageJson.criticalDirectProvidersWithoutLiveSmoke.includes('lever')
    && !providerCoverageJson.criticalDirectProvidersWithoutLiveSmoke.includes('builtin'),
  'provider coverage should remove live-smoked critical ATS and curated adapters from the critical gap list',
);
assert.deepEqual(
  providerCoverageJson.criticalDirectProvidersWithoutLiveSmoke,
  [],
  'all critical source-net providers should now have live smoke entries as well as regression coverage',
);
assert.equal(
  providerCoverageJson.criticalDirectProvidersWithoutLiveSmokeCount,
  providerCoverageJson.criticalDirectProvidersWithoutLiveSmoke.length,
  'provider coverage should expose a matching critical live-smoke gap count',
);

const appleState = {
  loaderData: {
    search: {
      searchResults: [{
        positionId: '200111111',
        postingTitle: 'Strategic Operations Lead, AI Programs',
        transformedPostingTitle: 'strategic-operations-lead-ai-programs',
        jobSummary: 'Lead executive operating cadence and cross-functional AI program rhythm.',
        locations: [{ name: 'Cupertino' }, { name: 'San Francisco' }],
        team: { teamName: 'Machine Learning and AI', teamCode: 'MLAI' },
      }, {
        positionId: '200222222',
        postingTitle: 'Product Design Engineer',
        transformedPostingTitle: 'product-design-engineer',
        jobSummary: 'Hardware engineering role.',
        locations: [{ name: 'Cupertino' }],
        team: { teamName: 'Hardware', teamCode: 'HRDWR' },
      }, {
        positionId: '200333333',
        postingTitle: 'Executive Administrative Assistant',
        transformedPostingTitle: 'executive-administrative-assistant',
        jobSummary: 'Administrative support for engineering leaders.',
        locations: [{ name: 'Cupertino' }],
        team: { teamName: 'Hardware', teamCode: 'HRDWR' },
      }],
    },
  },
};
const appleSearchUrl = 'https://jobs.apple.com/en-us/search?search=Strategic+Operations&location=united-states-USA';
assert.deepEqual(apple.detect({ name: 'Apple', provider: 'apple', careers_url: 'https://jobs.apple.com/en-us/search?location=united-states-USA' }), { url: 'https://jobs.apple.com/en-us/search?search=Chief+of+Staff&location=united-states-USA' });
assert.deepEqual(await apple.fetch({
  name: 'Apple',
  provider: 'apple',
  careers_url: 'https://jobs.apple.com/en-us/search?location=united-states-USA',
  apple_search_texts: ['Strategic Operations'],
  apple_include_terms: ['Strategic Operations', 'AI Programs'],
  apple_exclude_terms: ['Engineer', 'Assistant'],
}, fakeCtx({
  text: {
    [appleSearchUrl]: `<script>window.__staticRouterHydrationData = JSON.parse(${JSON.stringify(JSON.stringify(appleState))});</script>`,
  },
})), [{
  title: 'Strategic Operations Lead, AI Programs',
  url: 'https://jobs.apple.com/en-us/details/200111111/strategic-operations-lead-ai-programs?team=MLAI',
  company: 'Apple',
  location: 'Cupertino | San Francisco',
}], 'Apple provider should parse static router hydration data and apply include/exclude terms before scan filtering');

const googleSearchUrl = 'https://www.google.com/about/careers/applications/jobs/results/?q=Chief+of+Staff&location=United+States';
const googleChunk = JSON.parse(readFileSync(new URL('./fixtures/google-careers-ds1.json', import.meta.url), 'utf8'));
assert.deepEqual(google.detect({
  name: 'Google',
  provider: 'google',
  careers_url: 'https://www.google.com/about/careers/applications/jobs/results/',
}), { url: 'https://www.google.com/about/careers/applications/jobs/results/?q=Chief+of+Staff&location=United+States' });
assert.deepEqual(await google.fetch({
  name: 'Google',
  provider: 'google',
  careers_url: 'https://www.google.com/about/careers/applications/jobs/results/',
  google_search_texts: ['Chief of Staff'],
  google_title_include_terms: ['Chief of Staff', 'Strategy and Operations'],
  google_title_exclude_terms: ['Engineer'],
}, fakeCtx({
  text: {
    [googleSearchUrl]: `<script class="ds:1">AF_initDataCallback(${JSON.stringify(googleChunk)});</script>`,
  },
})), [{
  title: 'Chief of Staff, YouTube',
  url: 'https://www.google.com/about/careers/applications/jobs/results/107877739452605126-chief-of-staff-youtube/',
  applyUrl: 'https://www.google.com/about/careers/applications/signin?jobId=107877739452605126',
  jobId: '107877739452605126',
  company: 'YouTube',
  location: 'San Bruno, CA, USA',
  compensation: '$222000 - $309000',
  datePosted: '2026-08-18',
  responsibilities: 'Drive strategy and operations for YouTube. Build executive operating cadence.',
  qualifications: 'Minimum qualifications: 15 years of experience. Executive operations and cross-functional leadership. Experience advising senior executives is preferred.',
  aboutJob: 'Run operating cadence and executive decision support. US: $222000 - $309000 (USD) + 25% bonus target + equity + benefits',
  description: 'Drive strategy and operations for YouTube. Build executive operating cadence.\n\nMinimum qualifications: 15 years of experience. Executive operations and cross-functional leadership. Experience advising senior executives is preferred.\n\nRun operating cadence and executive decision support. US: $222000 - $309000 (USD) + 25% bonus target + equity + benefits',
}], 'Google provider should preserve the current embedded JD payload while title admission blocks body-only false positives');

const sageEndpoint = 'https://www.sage.com/api/sagedotcom/CareerSearch/GetCareerSearchData/';
assert.deepEqual(sage.detect({
  name: 'Sage',
  provider: 'sage',
  careers_url: 'https://www.sage.com/en-us/company/careers/career-search/',
}), { url: sageEndpoint });
assert.deepEqual(await sage.fetch({
  name: 'Sage',
  provider: 'sage',
  careers_url: 'https://www.sage.com/en-us/company/careers/career-search/',
  sage_countries: ['United States'],
  sage_include_terms: ['Chief of Staff', 'Strategic Operations'],
  sage_exclude_terms: ['Intern', 'Engineer'],
}, fakeCtx({
  json: {
    [sageEndpoint]: {
      vacancies: {
        TotalSize: 3,
        Records: [{
          Id: 'VN50000',
          Name: 'Chief of Staff, Product Strategy',
          Function: 'Strategy',
          Description: 'Run operating cadence, strategic operations, and executive decision support.',
          Url: 'https://sagehr.my.salesforce-sites.com/careers/fRecruit__ApplyJob?vacancyNo=VN50000',
          OfficeLocation: 'Atlanta',
          Country: 'United States',
          ActiveDate: '2026-07-01',
        }, {
          Id: 'VN50001',
          Name: 'Strategic Operations Intern',
          Function: 'Operations',
          Description: 'Intern role.',
          Url: 'https://sagehr.my.salesforce-sites.com/careers/fRecruit__ApplyJob?vacancyNo=VN50001',
          OfficeLocation: 'Atlanta',
          Country: 'United States',
          ActiveDate: '2026-07-02',
        }, {
          Id: 'VN50002',
          Name: 'Chief of Staff',
          Function: 'Strategy',
          Description: 'Founder-adjacent operating role.',
          Url: 'https://sagehr.my.salesforce-sites.com/careers/fRecruit__ApplyJob?vacancyNo=VN50002',
          OfficeLocation: 'London',
          Country: 'United Kingdom',
          ActiveDate: '2026-07-03',
        }],
      },
    },
  },
})), [{
  title: 'Chief of Staff, Product Strategy',
  url: 'https://sagehr.my.salesforce-sites.com/careers/fRecruit__ApplyJob?vacancyNo=VN50000',
  company: 'Sage',
  location: 'Atlanta, United States',
  datePosted: '2026-07-01',
}], 'Sage provider should read the official Sage careers JSON and filter country plus include/exclude terms before scan filtering');

const pinpointEndpoint = 'https://operatorco.pinpointhq.com/postings.json';
assert.deepEqual(pinpoint.detect({
  name: 'OperatorCo',
  provider: 'pinpoint',
  careers_url: 'https://operatorco.pinpointhq.com/',
}), { url: pinpointEndpoint });
assert.deepEqual(await pinpoint.fetch({
  name: 'OperatorCo',
  provider: 'pinpoint',
  careers_url: 'https://operatorco.pinpointhq.com/',
  pinpoint_include_terms: ['Chief of Staff', 'Strategic Operations'],
  pinpoint_exclude_terms: ['Engineer', 'Intern'],
}, fakeCtx({
  json: {
    [pinpointEndpoint]: {
      data: [{
        id: '101',
        title: 'Chief of Staff to the CEO',
        url: 'https://operatorco.pinpointhq.com/en/postings/chief-of-staff',
        compensation: '$190,000 - $230,000 / year',
        compensation_visible: true,
        description: '<p>Build executive cadence and strategic operations for the CEO.</p>',
        key_responsibilities: '<ul><li>Run decision follow-through.</li></ul>',
        workplace_type_text: 'Fully remote',
        location: { name: 'Remote', city: 'Atlanta', province: 'Georgia', country: 'United States' },
        job: { department: { name: 'Executive Office' } },
      }, {
        id: '102',
        title: 'Senior Product Engineer',
        url: 'https://operatorco.pinpointhq.com/en/postings/product-engineer',
        description: '<p>Engineering role.</p>',
        workplace_type_text: 'Fully remote',
        location: { name: 'Remote' },
      }, {
        id: '103',
        title: 'Strategic Operations Intern',
        path: '/en/postings/strategic-operations-intern',
        description: '<p>Intern role.</p>',
        workplace_type_text: 'Hybrid',
        location: { city: 'New York', country: 'United States' },
      }],
    },
  },
})), [{
  title: 'Chief of Staff to the CEO',
  url: 'https://operatorco.pinpointhq.com/en/postings/chief-of-staff',
  company: 'OperatorCo',
  location: 'Remote, Atlanta, Georgia, United States, Fully remote',
  compensation: '$190,000 - $230,000 / year',
}], 'Pinpoint provider should read postings.json, retain compensation/location, and apply include/exclude terms before scan filtering');

const avatureBase = 'https://apply.deloitte.com/en_US/careers';
const avatureSearchUrl = (() => {
  const url = new URL(`${avatureBase}/SearchJobs`);
  url.searchParams.set('search', 'AI Operations');
  url.searchParams.set('sort', 'relevancy');
  url.searchParams.set('jobRecordsPerPage', '10');
  return url.toString();
})();
assert.deepEqual(avature.detect({ name: 'Deloitte US', provider: 'avature', careers_url: `${avatureBase}/SearchJobs` }), { url: `${avatureBase}/SearchJobs` });
assert.deepEqual(await avature.fetch({
  name: 'Deloitte US',
  provider: 'avature',
  careers_url: `${avatureBase}/SearchJobs`,
  avature_search_texts: ['AI Operations'],
  avature_include_terms: ['AI Program Lead', 'Strategic Operations'],
  avature_exclude_terms: ['Consultant', 'Architect'],
}, fakeCtx({
  text: {
    [avatureSearchUrl]: `
      <section>
        <span class="jobListTotalRecords">3</span>
        <article class="article--result">
          <div class="article__header__text">
            <h3><a href="https://apply.deloitte.com/en_US/careers/JobDetail/AI-Program-Lead/358408" class="link">AI Program Lead</a></h3>
            <div class="article__header__text__subtitle">
              <span>Deloitte US</span><span>Deloitte Consulting LLP</span><span>Arlington/Rosslyn, Virginia, United States</span>
            </div>
          </div>
        </article>
        <article class="article--result">
          <h3><a href="https://apply.deloitte.com/en_US/careers/JobDetail/AI-Strategy-Consultant/357938" class="link">AI Strategy Consultant</a></h3>
          <span>Deloitte US</span><span>Deloitte Consulting LLP</span><span>Atlanta, Georgia, United States</span>
        </article>
        <article class="article--result">
          <h3><a href="/en_US/careers/JobDetail/AI-Solutions-Architect/351750" class="link">AI Solutions Architect</a></h3>
          <span>Deloitte US</span><span>Deloitte Consulting LLP</span><span>Remote, United States</span>
        </article>
      </section>
    `,
  },
})), [{
  title: 'AI Program Lead',
  url: 'https://apply.deloitte.com/en_US/careers/JobDetail/AI-Program-Lead/358408',
  company: 'Deloitte US',
  location: 'Arlington/Rosslyn, Virginia, United States',
}], 'Avature provider should parse Deloitte-style result cards and apply profile include/exclude terms before scan filtering');

const recruiteeUrl = 'https://acme.recruitee.com/api/offers/';
assert.deepEqual(recruitee.detect({ name: 'Acme', careers_url: 'https://acme.recruitee.com/' }), { url: recruiteeUrl });
assert.deepEqual(await recruitee.fetch({
  name: 'Acme',
  careers_url: 'https://acme.recruitee.com/',
  recruitee_include_terms: ['Chief of Staff'],
  recruitee_exclude_terms: ['Assistant'],
}, fakeCtx({
  json: {
    [recruiteeUrl]: {
      offers: [{
        title: 'Chief of Staff',
        careers_url: 'https://acme.recruitee.com/o/chief-of-staff',
        location: { city: 'Atlanta', country: 'United States' },
        remote: true,
      }, {
        title: 'Executive Assistant, Chief of Staff Office',
        careers_url: 'https://acme.recruitee.com/o/executive-assistant',
        location: { city: 'Atlanta', country: 'United States' },
        remote: true,
      }, {
        title: 'Account Executive',
        careers_url: 'https://acme.recruitee.com/o/account-executive',
        location: { city: 'Atlanta', country: 'United States' },
        remote: true,
      }],
    },
  },
})), [{
  title: 'Chief of Staff',
  url: 'https://acme.recruitee.com/o/chief-of-staff',
  company: 'Acme',
  location: 'Atlanta, United States, Remote',
}]);

const breezyUrl = 'https://acme.breezy.hr/json';
assert.deepEqual(breezy.detect({ name: 'Acme', careers_url: 'https://acme.breezy.hr/' }), { url: breezyUrl });
assert.deepEqual(await breezy.fetch({
  name: 'Acme',
  careers_url: 'https://acme.breezy.hr/',
  breezy_include_terms: ['Strategic Operations'],
  breezy_exclude_terms: ['Associate'],
}, fakeCtx({
  json: {
    [breezyUrl]: [{
      id: 'abc123',
      name: 'Director of Strategic Operations',
      location: { name: 'Remote - US' },
    }, {
      id: 'def456',
      name: 'Strategic Operations Associate',
      location: { name: 'Remote - US' },
    }, {
      id: 'ghi789',
      name: 'Customer Success Manager',
      location: { name: 'Remote - US' },
    }],
  },
})), [{
  title: 'Director of Strategic Operations',
  url: 'https://acme.breezy.hr/p/abc123',
  company: 'Acme',
  location: 'Remote - US',
}]);

const bambooUrl = 'https://acme.bamboohr.com/careers/list';
assert.deepEqual(bamboohr.detect({ name: 'Acme', careers_url: 'https://acme.bamboohr.com/careers' }), { url: bambooUrl });
assert.deepEqual(await bamboohr.fetch({
  name: 'Acme',
  careers_url: 'https://acme.bamboohr.com/careers',
  bamboohr_include_terms: ['Office of the CEO'],
  bamboohr_exclude_terms: ['Product Manager'],
}, fakeCtx({
  json: {
    [bambooUrl]: {
      result: [{
        id: 42,
        jobOpeningName: 'Office of the CEO',
        location: { city: 'San Francisco', state: 'CA' },
      }, {
        id: 43,
        jobOpeningName: 'Senior Product Manager',
        location: { city: 'Remote', country: 'United States' },
      }],
    },
  },
})), [{
  title: 'Office of the CEO',
  url: 'https://acme.bamboohr.com/careers/42',
  company: 'Acme',
  location: 'San Francisco, CA',
}]);

const ripplingUrl = 'https://ats.rippling.com/api/v2/board/acme-ai/jobs';
assert.deepEqual(rippling.detect({ name: 'Acme AI', careers_url: 'https://ats.rippling.com/acme-ai/jobs' }), { url: ripplingUrl });
assert.deepEqual(await rippling.fetch({
  name: 'Acme AI',
  careers_url: 'https://ats.rippling.com/acme-ai/jobs',
  rippling_include_terms: ['Chief of Staff', 'Strategic Operations'],
  rippling_exclude_terms: ['Assistant'],
}, fakeCtx({
  json: {
    [ripplingUrl]: {
      items: [{
        id: 'abc123',
        name: 'Chief of Staff to the CEO',
        url: 'https://ats.rippling.com/acme-ai/jobs/abc123',
        department: { name: 'Operations' },
        locations: [{ name: 'Remote - US', country: 'United States', workplaceType: 'REMOTE' }],
        description: 'Base salary range: $185,000 - $225,000 per year.',
      }, {
        id: 'def456',
        name: 'Strategic Operations Assistant',
        url: 'https://ats.rippling.com/acme-ai/jobs/def456',
        locations: [{ name: 'Remote - US' }],
      }, {
        id: 'ghi789',
        name: 'Senior Product Manager',
        url: 'https://ats.rippling.com/acme-ai/jobs/ghi789',
        locations: [{ name: 'Remote - US' }],
      }],
    },
  },
})), [{
  title: 'Chief of Staff to the CEO',
  url: 'https://ats.rippling.com/acme-ai/jobs/abc123',
  company: 'Acme AI',
  location: 'Remote - US',
  compensation: '$185,000 - $225,000 per year',
}], 'profile-configured Rippling include terms should reduce noisy target boards before scan filtering');

const personioUrl = 'https://acme.jobs.personio.com/xml';
assert.deepEqual(personio.detect({ name: 'Acme', careers_url: 'https://acme.jobs.personio.com/' }), { url: personioUrl });
assert.deepEqual(await personio.fetch({
  name: 'Acme',
  careers_url: 'https://acme.jobs.personio.com/',
  personio_include_terms: ['Strategic Initiatives'],
  personio_exclude_terms: ['Intern'],
}, fakeCtx({
  text: {
    [personioUrl]: `
      <workzag-jobs>
        <position>
          <name><![CDATA[Strategic Initiatives Lead]]></name>
          <jobUrl>https://acme.jobs.personio.com/job/123</jobUrl>
          <office>Remote</office>
          <country>United States</country>
        </position>
        <position>
          <name><![CDATA[Strategic Initiatives Intern]]></name>
          <jobUrl>https://acme.jobs.personio.com/job/124</jobUrl>
          <office>Remote</office>
          <country>United States</country>
        </position>
        <position>
          <name><![CDATA[Backend Engineer]]></name>
          <jobUrl>https://acme.jobs.personio.com/job/125</jobUrl>
          <office>Remote</office>
          <country>United States</country>
        </position>
      </workzag-jobs>
    `,
  },
})), [{
  title: 'Strategic Initiatives Lead',
  url: 'https://acme.jobs.personio.com/job/123',
  company: 'Acme',
  location: 'Remote, United States',
}]);

const comeetUrl = 'https://www.comeet.com/jobs-api/2.0/company/acme-uid/positions?details=true';
assert.deepEqual(comeet.detect({ name: 'Acme', comeet_uid: 'acme-uid' }), { url: comeetUrl });
assert.deepEqual(await comeet.fetch({
  name: 'Acme',
  comeet_uid: 'acme-uid',
  comeet_include_terms: ['Founder Office'],
  comeet_exclude_terms: ['Coordinator'],
}, fakeCtx({
  json: {
    [comeetUrl]: {
      positions: [{
        name: 'Founder Office Lead',
        url: 'https://www.comeet.com/jobs/acme/12',
        location: { name: 'Remote' },
      }, {
        name: 'Founder Office Coordinator',
        url: 'https://www.comeet.com/jobs/acme/13',
        location: { name: 'Remote' },
      }, {
        name: 'Customer Success Manager',
        url: 'https://www.comeet.com/jobs/acme/14',
        location: { name: 'Remote' },
      }],
    },
  },
})), [{
  title: 'Founder Office Lead',
  url: 'https://www.comeet.com/jobs/acme/12',
  company: 'Acme',
  location: 'Remote',
}]);

const paylocityUrl = 'https://recruiting.paylocity.com/recruiting/jobs/All/abc123/ProgenyHealth-LLC';
assert.deepEqual(paylocity.detect({ name: 'ProgenyHealth', provider: 'paylocity', careers_url: paylocityUrl }), { url: paylocityUrl });
assert.deepEqual(await paylocity.fetch({
  name: 'ProgenyHealth',
  provider: 'paylocity',
  careers_url: paylocityUrl,
  paylocity_include_terms: ['Chief of Staff', 'Strategic Operations'],
  paylocity_exclude_terms: ['Architect', 'Economics'],
  paylocity_location_terms: ['Remote', 'United States'],
}, fakeCtx({
  text: {
    [paylocityUrl]: `
      <script>
        window.pageData = {"Jobs":[
          {"JobId":4268738,"JobTitle":"Chief of Staff","LocationName":"Remote","PublishedDate":"2026-06-26T11:22:28-05:00","Description":"","HiringDepartment":null,"JobLocation":{"Name":"Remote","Country":"USA"},"IsRemote":true},
          {"JobId":4112198,"JobTitle":"Interoperability Solutions Architect (Remote)","LocationName":"Remote","Description":"","HiringDepartment":"Interoperability Team","JobLocation":{"Name":"Remote","Country":"USA"},"IsRemote":true},
          {"JobId":4126599,"JobTitle":"Director of Healthcare Economics (Remote)","LocationName":"Remote","Description":"","HiringDepartment":"Healthcare Economics","JobLocation":{"Name":"Remote","Country":"USA"},"IsRemote":true}
        ]};
      </script>
    `,
  },
})), [{
  title: 'Chief of Staff',
  url: 'https://recruiting.paylocity.com/recruiting/jobs/Details/4268738/ProgenyHealth-LLC/Chief-of-Staff',
  company: 'ProgenyHealth',
  location: 'Remote; USA',
  description: 'Published 2026-06-26',
}], 'Paylocity provider should parse pageData jobs and apply configured include/exclude terms before scan filtering');

const rssUrl = 'https://example.com/operator-feed.xml';
assert.deepEqual(rss.detect({ name: 'Operator Feed', provider: 'rss', url: rssUrl }), { url: rssUrl });
assert.deepEqual(await rss.fetch({
  name: 'Operator Feed',
  provider: 'rss',
  url: rssUrl,
  rss_include_terms: ['Chief of Staff'],
  rss_exclude_terms: ['Assistant'],
}, fakeCtx({
  text: {
    [rssUrl]: `
      <rss><channel>
        <item>
          <title>Acme AI - Chief of Staff</title>
          <link>https://example.com/chief-of-staff</link>
          <description>Founder-adjacent operating role. Base salary range: $185,000 - $225,000 per year.</description>
          <location>Remote</location>
        </item>
        <item>
          <title>Acme AI - Executive Assistant to the CEO</title>
          <link>https://example.com/executive-assistant</link>
          <description>Support the CEO calendar.</description>
          <location>Remote</location>
        </item>
      </channel></rss>
    `,
  },
})), [{
  title: 'Chief of Staff',
  url: 'https://example.com/chief-of-staff',
  company: 'Acme AI',
  location: 'Remote',
  compensation: '$185,000 - $225,000 per year',
  description: 'Founder-adjacent operating role. Base salary range: $185,000 - $225,000 per year.',
}]);

const atomFeedUrl = 'https://example.com/operator-feed.atom';
assert.deepEqual(await rss.fetch({
  name: 'Operator Atom Feed',
  provider: 'rss',
  url: atomFeedUrl,
  rss_include_terms: ['Strategic Operations'],
}, fakeCtx({
  text: {
    [atomFeedUrl]: `
      <feed>
        <entry>
          <title>Operator AI – Director of Strategic Operations</title>
          <link href="https://example.com/strategic-operations" rel="alternate" />
          <summary>Own operating cadence and executive follow-through.</summary>
          <region>Remote - US</region>
        </entry>
      </feed>
    `,
  },
})), [{
  title: 'Director of Strategic Operations',
  url: 'https://example.com/strategic-operations',
  company: 'Operator AI',
  location: 'Remote - US',
  compensation: '',
  description: 'Own operating cadence and executive follow-through.',
}], 'RSS provider should parse Atom link href values and Unicode dash title splits');

const museUrl = 'https://www.themuse.com/api/public/jobs?page=1&category=Operations&level=Senior+Level';
assert.deepEqual(muse.detect({ name: 'Muse Ops', provider: 'muse', category: 'Operations', level: 'Senior Level' }), { url: museUrl });
const museFetches = [];
assert.deepEqual(await muse.fetch({
  name: 'Muse Ops',
  provider: 'muse',
  category: 'Operations',
  level: 'Senior Level',
  muse_include_terms: ['Strategic Operations'],
  muse_exclude_terms: ['Coordinator'],
}, {
  transport: 'http',
  async fetchJson(url, opts = {}) {
    museFetches.push({ url, opts });
    if (url !== museUrl) throw new Error(`unexpected Muse URL: ${url}`);
    return {
      page_count: 1,
      results: [{
        id: 1,
        name: 'Director of Strategic Operations',
        refs: { landing_page: 'https://www.themuse.com/jobs/acme/director-strategic-operations' },
        company: { name: 'Acme AI' },
        locations: [{ name: 'Remote' }],
        contents: '<p>Own strategic operating cadence.</p>',
      }, {
        id: 2,
        name: 'Strategic Operations Coordinator',
        refs: { landing_page: 'https://www.themuse.com/jobs/acme/strategic-operations-coordinator' },
        company: { name: 'Acme AI' },
        locations: [{ name: 'Remote' }],
        contents: '<p>Coordinate calendars and meetings.</p>',
      }],
    };
  },
}), [{
  title: 'Director of Strategic Operations',
  url: 'https://www.themuse.com/jobs/acme/director-strategic-operations',
  company: 'Acme AI',
  location: 'Remote',
  description: 'Own strategic operating cadence.',
}]);
assert.match(museFetches[0]?.opts?.headers?.['user-agent'] || '', /Mozilla\/5\.0/, 'Muse adapter should use browser-like UA to avoid public API 403 blocks');

const museAbortCalls = [];
assert.deepEqual(await muse.fetch({
  name: 'Muse Retry Ops',
  provider: 'muse',
  category: 'Operations',
  level: 'Senior Level',
  muse_include_terms: ['Chief of Staff'],
}, {
  transport: 'http',
  async fetchJson(url, opts = {}) {
    museAbortCalls.push({ url, timeoutMs: opts.timeoutMs });
    if (museAbortCalls.length === 1) {
      const err = new Error('This operation was aborted');
      err.name = 'AbortError';
      throw err;
    }
    if (url !== museUrl) throw new Error(`unexpected Muse URL after retry: ${url}`);
    return {
      page_count: 1,
      results: [{
        id: 3,
        name: 'Chief of Staff',
        refs: { landing_page: 'https://www.themuse.com/jobs/acme/chief-of-staff' },
        company: { name: 'Acme AI' },
        locations: [{ name: 'Remote' }],
        contents: '<p>Run the operating cadence.</p>',
      }],
    };
  },
}), [{
  title: 'Chief of Staff',
  url: 'https://www.themuse.com/jobs/acme/chief-of-staff',
  company: 'Acme AI',
  location: 'Remote',
  description: 'Run the operating cadence.',
}], 'Muse adapter should retry transient aborts once before surfacing a provider error');
assert.equal(museAbortCalls.length, 2, 'Muse abort retry should make exactly one retry');
assert.equal(museAbortCalls[0]?.timeoutMs, 25_000);
assert.equal(museAbortCalls[1]?.timeoutMs, 45_000);

process.env.ADZUNA_APP_ID = process.env.ADZUNA_APP_ID || 'test-app';
process.env.ADZUNA_APP_KEY = process.env.ADZUNA_APP_KEY || 'test-key';
const adzunaEntry = {
  name: 'Adzuna CoS',
  scan_method: 'adzuna',
  adzuna_country: 'us',
  adzuna_what: 'Chief of Staff',
  adzuna_where: 'Remote',
  adzuna_results_per_page: 2,
  adzuna_include_terms: ['Chief of Staff'],
  adzuna_exclude_terms: ['Assistant'],
};
const adzunaUrl = 'https://api.adzuna.com/v1/api/jobs/us/search/1?app_id=test-app&app_key=test-key&results_per_page=2&what=Chief+of+Staff&where=Remote&content-type=application%2Fjson';
assert.deepEqual(adzuna.detect(adzunaEntry), { url: 'https://api.adzuna.com/' });
assert.deepEqual(await adzuna.fetch(adzunaEntry, fakeCtx({
  json: {
    [adzunaUrl]: {
      results: [{
        title: 'Chief of Staff to the CEO',
        redirect_url: 'https://example.com/adzuna-chief-of-staff',
        company: { display_name: 'Acme AI' },
        location: { display_name: 'Remote' },
        salary_min: 180000,
        salary_max: 220000,
        description: 'Work with the CEO on strategic operations.',
      }, {
        title: 'Executive Assistant to the CEO',
        redirect_url: 'https://example.com/adzuna-assistant',
        company: { display_name: 'Acme AI' },
        location: { display_name: 'Remote' },
        salary_min: 90000,
        salary_max: 120000,
        description: 'Calendar and inbox support.',
      }],
    },
  },
})), [{
  title: 'Chief of Staff to the CEO',
  url: 'https://example.com/adzuna-chief-of-staff',
  company: 'Acme AI',
  location: 'Remote',
  compensation: '$180,000 - $220,000',
  description: 'Work with the CEO on strategic operations.',
}]);

const smartRecruitersUrl = 'https://api.smartrecruiters.com/v1/companies/Acme/postings?limit=100&offset=0';
assert.deepEqual(smartrecruiters.detect({
  name: 'Acme',
  careers_url: 'https://jobs.smartrecruiters.com/Acme',
}), { url: smartRecruitersUrl });
assert.deepEqual(await smartrecruiters.fetch({
  name: 'Acme',
  careers_url: 'https://jobs.smartrecruiters.com/Acme',
  smartrecruiters_include_terms: ['Chief of Staff', 'Strategic Operations'],
  smartrecruiters_exclude_terms: ['Associate'],
}, fakeCtx({
  json: {
    [smartRecruitersUrl]: {
      totalFound: 3,
      content: [{
        id: 'one',
        name: 'Chief of Staff to the CEO',
        postingUrl: 'https://jobs.smartrecruiters.com/Acme/one',
        company: { name: 'Acme' },
        location: { fullLocation: 'Remote - US', remote: true },
      }, {
        id: 'two',
        name: 'Strategic Operations Associate',
        postingUrl: 'https://jobs.smartrecruiters.com/Acme/two',
        company: { name: 'Acme' },
        location: { fullLocation: 'Remote - US', remote: true },
      }, {
        id: 'three',
        name: 'Senior Product Manager',
        postingUrl: 'https://jobs.smartrecruiters.com/Acme/three',
        company: { name: 'Acme' },
        location: { fullLocation: 'Remote - US', remote: true },
      }],
    },
  },
})), [{
  title: 'Chief of Staff to the CEO',
  url: 'https://jobs.smartrecruiters.com/Acme/one',
  company: 'Acme',
  location: 'Remote - US - Remote',
}], 'profile-configured SmartRecruiters include/exclude terms should reduce noisy target boards before scan filtering');

const workableUrl = 'https://apply.workable.com/api/v3/accounts/acme/jobs';
assert.deepEqual(workable.detect({
  name: 'Acme',
  careers_url: 'https://apply.workable.com/acme/',
}), { url: workableUrl });
assert.deepEqual(await workable.fetch({
  name: 'Acme',
  careers_url: 'https://apply.workable.com/acme/',
  workable_include_terms: ['Office of the CEO', 'Strategic Initiatives'],
  workable_exclude_terms: ['Account Executive'],
}, fakeCtx({
  json: {
    [workableUrl]: {
      results: [{
        title: 'Office of the CEO Lead',
        shortcode: 'ABC123',
        location: { location_str: 'Remote - US' },
      }, {
        title: 'Strategic Initiatives Account Executive',
        shortcode: 'DEF456',
        location: { location_str: 'Remote - US' },
      }, {
        title: 'Backend Engineer',
        shortcode: 'GHI789',
        location: { location_str: 'Remote - US' },
      }],
    },
  },
})), [{
  title: 'Office of the CEO Lead',
  url: 'https://apply.workable.com/acme/j/ABC123/',
  company: 'Acme',
  location: 'Remote - US',
}], 'profile-configured Workable include/exclude terms should reduce noisy target boards before scan filtering');

const workdayUrl = 'https://acme.wd1.myworkdayjobs.com/wday/cxs/acme/acme/jobs';
assert.deepEqual(workday.detect({
  name: 'Acme',
  careers_url: 'https://acme.wd1.myworkdayjobs.com/acme',
}), { url: workdayUrl });
assert.deepEqual(await workday.fetch({
  name: 'Acme',
  careers_url: 'https://acme.wd1.myworkdayjobs.com/acme',
  workday_search_texts: ['Chief of Staff'],
  workday_include_terms: ['Chief of Staff', 'Executive Operations'],
  workday_exclude_terms: ['Clinical'],
}, fakeCtx({
  json: {
    [workdayUrl]: {
      total: 3,
      jobPostings: [{
        title: 'Chief of Staff to the CEO',
        externalPath: '/job/Remote/Chief-of-Staff_JR1',
        locationsText: 'Remote - US',
      }, {
        title: 'Executive Operations, Clinical',
        externalPath: '/job/Remote/Executive-Operations-Clinical_JR2',
        locationsText: 'Remote - US',
      }, {
        title: 'Nurse Manager',
        externalPath: '/job/Remote/Nurse-Manager_JR3',
        locationsText: 'Remote - US',
      }],
    },
  },
})), [{
  title: 'Chief of Staff to the CEO',
  url: 'https://acme.wd1.myworkdayjobs.com/en-US/acme/job/Remote/Chief-of-Staff_JR1',
  company: 'Acme',
  location: 'Remote - US',
}], 'profile-configured Workday include/exclude terms should reduce noisy target boards before scan filtering');

const cosNetworkHtml = `
  <a href="/jobs/chief-of-staff-acme-abc" class="card is-jobs w-inline-block">
    <div fs-list-field="company" class="jobs_company is-desk">Acme AI</div>
    <h2 fs-list-field="title" class="jobs__title">Chief of Staff to the CEO</h2>
    <div fs-list-field="workplace" class="workplace-tag">Remote</div>
    <div class="job-meta-item"><div>$190k - $230k</div></div>
    <div fs-list-field="location">United States</div>
    <div fs-list-field="type">Full-time</div>
    <div fs-list-field="size">51-200</div>
    <div fs-list-field="funding">Series B</div>
  </a>
`;
assert.deepEqual(cosnetwork.detect({ name: 'Chief of Staff Network', provider: 'cosnetwork' }), { url: 'https://www.chiefofstaff.network/jobs' });
assert.deepEqual(await cosnetwork.fetch({ name: 'Chief of Staff Network', provider: 'cosnetwork', limit: 5 }, fakeCtx({
  text: {
    'https://www.chiefofstaff.network/jobs': cosNetworkHtml,
  },
})), [{
  title: 'Chief of Staff to the CEO',
  url: 'https://www.chiefofstaff.network/jobs/chief-of-staff-acme-abc',
  company: 'Acme AI',
  location: 'Remote; United States; Full-time; 51-200; Series B',
  compensation: '$190k - $230k',
}]);
const cosNetworkLocationHtml = `${cosNetworkHtml}
  <a href="/jobs/chief-of-staff-local-nyc" class="card is-jobs w-inline-block">
    <div fs-list-field="company" class="jobs_company is-desk">LocalCo</div>
    <h2 fs-list-field="title" class="jobs__title">Chief of Staff</h2>
    <div fs-list-field="workplace" class="workplace-tag">Onsite</div>
    <div fs-list-field="location">New York, NY</div>
    <div fs-list-field="type">Full-time</div>
  </a>
`;
assert.deepEqual(await cosnetwork.fetch({
  name: 'Chief of Staff Network',
  provider: 'cosnetwork',
  limit: 5,
  cosnetwork_include_terms: ['Chief of Staff'],
  cosnetwork_location_terms: ['Remote', 'United States', 'California'],
}, fakeCtx({
  text: {
    'https://www.chiefofstaff.network/jobs': cosNetworkLocationHtml,
  },
})), [{
  title: 'Chief of Staff to the CEO',
  url: 'https://www.chiefofstaff.network/jobs/chief-of-staff-acme-abc',
  company: 'Acme AI',
  location: 'Remote; United States; Full-time; 51-200; Series B',
  compensation: '$190k - $230k',
}]);

const chiefOfStaffJobHtml = `
  <div role="listitem" class="jobs-list_item w-dyn-item">
    <a href="/jobs/chief-of-staff-acme-ai" class="jobs-list_item-link w-inline-block">
      <div class="jobs-list_item-top">
        <h3 fs-cmsfilter-field="name" class="jobs-list_item-title">Chief of Staff to the CEO</h3>
        <div fs-cmsfilter-field="workplace" class="jobs-list_job-workplace">Remote</div>
      </div>
      <div class="jobs-list_company-info">
        <div class="text-color-black">Acme AI</div>
        <span fs-cmsfilter-field="city">United States - Remote</span>
        <span>, </span>
        <span fs-cmsfilter-field="country">United States</span>
        <div fs-cmsfilter-field="type">Full-Time</div>
      </div>
      <div class="date">7.4.26</div>
    </a>
    <a href="/jobs/chief-of-staff-acme-ai" class="jobs-list_item-link is-featured w-inline-block">
      <h3 fs-cmsfilter-field="name" class="jobs-list_item-title">Chief of Staff to the CEO</h3>
    </a>
  </div>
  <div role="listitem" class="jobs-list_item w-dyn-item">
    <a href="/jobs/chief-of-staff-mojibake-ai" class="jobs-list_item-link w-inline-block">
      <h3 fs-cmsfilter-field="name" class="jobs-list_item-title">Chief of Staff</h3>
      <div class="text-color-black">Mojibake AI</div>
      <span fs-cmsfilter-field="city">United States â€“ Remote</span>
      <span fs-cmsfilter-field="country">United States</span>
      <div fs-cmsfilter-field="workplace">Remote</div>
      <div fs-cmsfilter-field="type">Full-Time</div>
    </a>
  </div>
  <div role="listitem" class="jobs-list_item w-dyn-item">
    <a href="/jobs/chief-of-staff-germany" class="jobs-list_item-link w-inline-block">
      <h3 fs-cmsfilter-field="name" class="jobs-list_item-title">Chief of Staff</h3>
      <div class="text-color-black">GermanyCo</div>
      <span fs-cmsfilter-field="city">Germany - Remote</span>
      <span fs-cmsfilter-field="country">Germany</span>
    </a>
  </div>
`;
assert.deepEqual(chiefofstaffjob.detect({ name: 'Chief of Staff Job', provider: 'chiefofstaffjob', careers_url: 'https://www.chiefofstaffjob.com/' }), { url: 'https://www.chiefofstaffjob.com/' });
assert.deepEqual(await chiefofstaffjob.fetch({
  name: 'Chief of Staff Job',
  provider: 'chiefofstaffjob',
  limit: 5,
  chiefofstaffjob_include_terms: ['Chief of Staff'],
  chiefofstaffjob_location_terms: ['United States', 'California'],
  chiefofstaffjob_require_remote_or_allowed_location: true,
  chiefofstaffjob_in_person_location_terms: ['California', 'Atlanta', 'Georgia'],
}, fakeCtx({
  text: {
    'https://www.chiefofstaffjob.com/': chiefOfStaffJobHtml,
  },
})), [{
  title: 'Chief of Staff to the CEO',
  url: 'https://www.chiefofstaffjob.com/jobs/chief-of-staff-acme-ai',
  company: 'Acme AI',
  location: 'United States - Remote; Remote; Full-Time',
  compensation: '',
  description: 'Posted 7.4.26',
}, {
  title: 'Chief of Staff',
  url: 'https://www.chiefofstaffjob.com/jobs/chief-of-staff-mojibake-ai',
  company: 'Mojibake AI',
  location: 'United States - Remote; Remote; Full-Time',
  compensation: '',
  description: '',
}]);

const getroUrl = 'https://jobs.reachcapital.com/jobs';
const getroHtml = `
  <script id="__NEXT_DATA__" type="application/json">
    {"props":{"pageProps":{"initialState":{"jobs":{"found":[{
      "id":123,
      "organization":{"name":"PortfolioCo","stage":"series_b","headCount":85,"industryTags":["Artificial Intelligence (AI)","Education","Software"]},
      "compensationAmountMinCents":18500000,
      "compensationAmountMaxCents":22500000,
      "compensationCurrency":"USD",
      "searchableLocations":["Remote","United States"],
      "title":"Chief of Staff to the CEO",
      "workMode":"remote",
      "url":"https://portfolio.example/jobs/chief-of-staff"
    }]}}}}}
  </script>
`;
assert.deepEqual(getro.detect({ name: 'Reach Capital Jobs', provider: 'getro', careers_url: getroUrl }), { url: getroUrl });
assert.deepEqual(await getro.fetch({ name: 'Reach Capital Jobs', provider: 'getro', careers_url: getroUrl, limit: 5 }, fakeCtx({
  text: {
    [getroUrl]: getroHtml,
  },
})), [{
  title: 'Chief of Staff to the CEO',
  url: 'https://portfolio.example/jobs/chief-of-staff',
  company: 'PortfolioCo',
  location: 'Remote; United States; remote; Stage: series_b; 85 employees',
  compensation: '$185,000 - $225,000',
  description: 'PortfolioCo / Artificial Intelligence (AI), Education, Software',
}]);

let getroAbortAttempts = 0;
assert.deepEqual(await getro.fetch({ name: 'Reach Capital Jobs', provider: 'getro', careers_url: getroUrl, limit: 5 }, {
  transport: 'http',
  async fetchText(url, opts = {}) {
    assert.equal(url, getroUrl);
    getroAbortAttempts += 1;
    if (getroAbortAttempts === 1) {
      const err = new Error('This operation was aborted');
      err.name = 'AbortError';
      throw err;
    }
    assert(opts.timeoutMs >= 40_000, 'Getro retry should extend timeout after abort');
    return getroHtml;
  },
}), [{
  title: 'Chief of Staff to the CEO',
  url: 'https://portfolio.example/jobs/chief-of-staff',
  company: 'PortfolioCo',
  location: 'Remote; United States; remote; Stage: series_b; 85 employees',
  compensation: '$185,000 - $225,000',
  description: 'PortfolioCo / Artificial Intelligence (AI), Education, Software',
}], 'Getro should retry once when the first portfolio-board fetch aborts');
assert.equal(getroAbortAttempts, 2);

const getroIntentUrl = 'https://jobs.intentcapital.com/jobs';
const getroIntentHtml = `
  <script id="__NEXT_DATA__" type="application/json">
    {"props":{"pageProps":{"initialState":{"jobs":{"found":[{
      "id":111,
      "organization":{"name":"NoiseCo","stage":"series_b","headCount":300,"industryTags":["Retail"]},
      "searchableLocations":["Remote","United States"],
      "title":"Customer Support Specialist",
      "workMode":"remote",
      "url":"https://noise.example/jobs/support"
    },{
      "id":222,
      "organization":{"name":"OperatorCo","stage":"series_a","headCount":75,"industryTags":["Artificial Intelligence (AI)","Software"]},
      "searchableLocations":["Remote","United States"],
      "title":"Director of Strategic Operations",
      "workMode":"remote",
      "url":"https://operator.example/jobs/strategic-operations"
    }]}}}}}
  </script>
`;
assert.deepEqual(await getro.fetch({
  name: 'Intent Capital Jobs',
  provider: 'getro',
  careers_url: getroIntentUrl,
  getro_limit: 5,
  getro_include_terms: ['Chief of Staff', 'Strategic Operations'],
}, fakeCtx({
  text: {
    [getroIntentUrl]: getroIntentHtml,
  },
})), [{
  title: 'Director of Strategic Operations',
  url: 'https://operator.example/jobs/strategic-operations',
  company: 'OperatorCo',
  location: 'Remote; United States; remote; Stage: series_a; 75 employees',
  compensation: '',
  description: 'OperatorCo / Artificial Intelligence (AI), Software',
}]);

const considerUrl = 'https://jobs.a16z.com/jobs';
const considerEndpoint = 'https://jobs.a16z.com/api-boards/search-jobs';
const considerHtml = `
  <script>
    window.serverInitialData = {"fixedBoard":"andreessen-horowitz","board":{"id":"andreessen-horowitz","isParent":true}};
  </script>
`;
const considerResponses = [];
assert.deepEqual(consider.detect({ name: 'a16z Portfolio Jobs', provider: 'consider', careers_url: considerUrl }), { url: considerUrl });
assert.deepEqual(await consider.fetch({
  name: 'a16z Portfolio Jobs',
  provider: 'consider',
  careers_url: considerUrl,
  consider_limit: 5,
  consider_page_size: 2,
  consider_pages: 2,
  consider_include_terms: ['Chief of Staff', 'Strategic Operations'],
}, {
  transport: 'http',
  async fetchText(url) {
    if (url !== considerUrl) throw new Error(`unexpected Consider text URL: ${url}`);
    return considerHtml;
  },
  async fetchJson(url, opts = {}) {
    if (url !== considerEndpoint) throw new Error(`unexpected Consider JSON URL: ${url}`);
    const payload = JSON.parse(String(opts.body || '{}'));
    considerResponses.push(payload);
    assert.equal(payload.board.id, 'andreessen-horowitz');
    assert.equal(payload.board.isParent, true);
    assert.equal(payload.query.remoteOnly, true);
    if (considerResponses.length === 1) {
      return {
        jobs: [{
          title: 'Backend Engineer',
          applyUrl: 'https://noise.example/jobs/backend',
          companyName: 'NoiseCo',
          remote: true,
          locations: [{ name: 'Remote' }],
        }, {
          title: 'Chief of Staff to the CEO',
          applyUrl: 'https://operator.example/jobs/chief-of-staff',
          companyName: 'OperatorCo',
          remote: true,
          locations: [{ name: 'Remote' }, { name: 'United States' }],
          salary: {
            minValue: 185000,
            maxValue: 225000,
            period: { label: 'Year', value: 'year' },
            currency: { label: 'USD', value: 'USD' },
          },
          companyStaffCount: 90,
          stages: [{ name: 'Series B' }],
          markets: [{ name: 'AI' }, { name: 'SaaS' }],
          jobFunctions: [{ name: 'Operations' }],
        }],
        meta: { size: 2, sequence: 'next-page' },
      };
    }
    return {
      jobs: [{
        title: 'Director of Strategic Operations',
        applyUrl: 'https://operator.example/jobs/strategic-operations',
        companyName: 'SecondCo',
        remote: true,
        normalizedLocations: [{ name: 'United States' }],
        salary: '$190,000 - $230,000',
      }],
      meta: { size: 2 },
    };
  },
}), [{
  title: 'Chief of Staff to the CEO',
  url: 'https://operator.example/jobs/chief-of-staff',
  company: 'OperatorCo',
  location: 'Remote; United States; Remote; Series B; 90 employees',
  compensation: '$185,000 - $225,000 annual',
  description: 'OperatorCo / AI; SaaS / Operations',
}, {
  title: 'Director of Strategic Operations',
  url: 'https://operator.example/jobs/strategic-operations',
  company: 'SecondCo',
  location: 'United States; Remote',
  compensation: '$190,000 - $230,000',
  description: 'SecondCo',
}]);

let considerAbortAttempts = 0;
assert.deepEqual(await consider.fetch({
  name: 'a16z Portfolio Jobs',
  provider: 'consider',
  careers_url: considerUrl,
  consider_limit: 5,
  consider_page_size: 2,
  consider_pages: 1,
  consider_include_terms: ['Chief of Staff'],
}, {
  transport: 'http',
  async fetchText(url) {
    if (url !== considerUrl) throw new Error(`unexpected Consider text URL: ${url}`);
    return considerHtml;
  },
  async fetchJson(url, opts = {}) {
    if (url !== considerEndpoint) throw new Error(`unexpected Consider JSON URL: ${url}`);
    considerAbortAttempts += 1;
    if (considerAbortAttempts === 1) {
      const err = new Error('This operation was aborted');
      err.name = 'AbortError';
      throw err;
    }
    assert(opts.timeoutMs >= 45_000, 'Consider retry should extend timeout after abort');
    return {
      jobs: [{
        title: 'Chief of Staff',
        applyUrl: 'https://operator.example/jobs/chief-of-staff-consider-retry',
        companyName: 'RetryCo',
        remote: true,
        normalizedLocations: [{ name: 'United States' }],
      }],
      meta: { size: 2 },
    };
  },
}), [{
  title: 'Chief of Staff',
  url: 'https://operator.example/jobs/chief-of-staff-consider-retry',
  company: 'RetryCo',
  location: 'United States; Remote',
  compensation: '',
  description: 'RetryCo',
}], 'Consider should retry transient aborts before reporting provider failure');
assert.equal(considerAbortAttempts, 2);

assert.deepEqual(await consider.fetch({
  name: 'a16z Portfolio Jobs',
  provider: 'consider',
  careers_url: considerUrl,
  consider_limit: 5,
  consider_page_size: 2,
  consider_pages: 1,
  consider_include_terms: ['Chief of Staff'],
}, {
  transport: 'http',
  async fetchText(url) {
    if (url !== considerUrl) throw new Error(`unexpected Consider text URL: ${url}`);
    return considerHtml;
  },
  async fetchJson(url) {
    if (url !== considerEndpoint) throw new Error(`unexpected Consider JSON URL: ${url}`);
    const err = new Error('HTTP 500: {"version":{"server":{"git":"abc"}},"jobs":[]}');
    err.status = 500;
    err.body = '{"version":{"server":{"git":"abc"}},"jobs":[]}';
    throw err;
  },
}), [], 'Consider should treat HTTP 500 empty-jobs payloads as quiet empty boards instead of broken sources');

const considerTitleOnlyResponses = [];
assert.deepEqual(await consider.fetch({
  name: 'a16z Portfolio Jobs',
  provider: 'consider',
  careers_url: considerUrl,
  consider_limit: 5,
  consider_page_size: 3,
  consider_pages: 1,
  consider_include_terms: ['Chief of Staff'],
  consider_match_title_only: true,
}, {
  transport: 'http',
  async fetchText(url) {
    if (url !== considerUrl) throw new Error(`unexpected Consider text URL: ${url}`);
    return considerHtml;
  },
  async fetchJson(url, opts = {}) {
    if (url !== considerEndpoint) throw new Error(`unexpected Consider JSON URL: ${url}`);
    considerTitleOnlyResponses.push(JSON.parse(String(opts.body || '{}')));
    return {
      jobs: [{
        title: 'Backend Engineer',
        applyUrl: 'https://noise.example/jobs/backend-chief-of-staff-market',
        companyName: 'NoiseCo',
        remote: true,
        locations: [{ name: 'Remote' }],
        markets: [{ name: 'Chief of Staff tools' }],
        description: 'Build internal tools for Chief of Staff users.',
      }, {
        title: 'Chief of Staff',
        applyUrl: 'https://operator.example/jobs/chief-of-staff-title-only',
        companyName: 'TitleCo',
        remote: true,
        locations: [{ name: 'Remote' }],
      }],
      meta: { size: 3 },
    };
  },
}), [{
  title: 'Chief of Staff',
  url: 'https://operator.example/jobs/chief-of-staff-title-only',
  company: 'TitleCo',
  location: 'Remote; Remote',
  compensation: '',
  description: 'TitleCo',
}], 'Consider title-only matching should not keep rows where the include term only appears in markets or description');
assert.equal(considerTitleOnlyResponses.length, 1);

const rockHealthUrl = 'https://rockhealthcapital.com/job-board/';
const rockHealthHtml = `
  <div class="company">
    <div class="details">
      <div class="dp_field_title"><img src="logo.png">Equip</div>
      <div class="dp_field_description"><p>Eating disorder treatment delivered at home.</p></div>
    </div>
    <div class="jobs">
      <div class="jobs-container">
        <a target="_blank" href="https://jobs.ashbyhq.com/equip/d9ca14d8-b88b-4dda-8847-fd5f68a48758" class="job et_pb_column et_pb_column_1_2">
          <div class="dp_field_job_location">Remote</div>
          <div class="dp_field_job_title">Chief of Staff, Clinical</div>
        </a>
        <a target="_blank" href="https://jobs.ashbyhq.com/equip/c7a8579e-a1f9-4e41-a8ff-3ff7e5a76d77" class="job et_pb_column et_pb_column_1_2">
          <div class="dp_field_job_location">Remote</div>
          <div class="dp_field_job_title">Therapist, Eating Disorder &#8211; Remote (California)</div>
        </a>
      </div>
    </div>
  </div>
`;
assert.deepEqual(rockhealth.detect({ name: 'Rock Health Portfolio Jobs', provider: 'rockhealth', careers_url: rockHealthUrl }), { url: rockHealthUrl });
assert.deepEqual(await rockhealth.fetch({
  name: 'Rock Health Portfolio Jobs',
  provider: 'rockhealth',
  careers_url: rockHealthUrl,
  limit: 5,
  rockhealth_include_terms: ['Chief of Staff'],
  rockhealth_exclude_terms: ['Therapist'],
}, fakeCtx({
  text: {
    [rockHealthUrl]: rockHealthHtml,
  },
})), [{
  title: 'Chief of Staff, Clinical',
  url: 'https://jobs.ashbyhq.com/equip/d9ca14d8-b88b-4dda-8847-fd5f68a48758',
  company: 'Equip',
  location: 'Remote',
  description: 'Eating disorder treatment delivered at home.',
}]);

assert.deepEqual(await rockhealth.fetch({ name: 'Rock Health Portfolio Jobs', provider: 'rockhealth', careers_url: rockHealthUrl }, {
  async fetchText() {
    const err = new Error('HTTP 504: upstream timeout');
    err.status = 504;
    throw err;
  },
}), [], 'Rock Health transient 5xx responses should not fail an otherwise useful scan');

const partnershipLeadersUrl = 'https://jobs.partnershipleaders.com/category/alliances-strategic-partnerships';
const partnershipLeadersParams = new URLSearchParams({
  jobtype: '[]',
  category: '["alliances-strategic-partnerships"]',
  secondary_category: '[]',
  company: 'all',
  city: '[]',
  state: '[]',
  country: '[]',
  remote_ok: 'false',
  remote_only: 'false',
  tags: '[]',
  salary_timeframe: '',
  salary_min: '',
  salary_max: '',
  custom_fields: '{}',
  keyword: '',
  limit: '5',
  page: '1',
  sortby: '',
});
const partnershipLeadersApiUrl = `https://jobs.partnershipleaders.com/api/jobs?${partnershipLeadersParams.toString()}`;
assert.deepEqual(niceboard.detect({ name: 'Partnership Leaders - Alliances', provider: 'niceboard', careers_url: partnershipLeadersUrl, niceboard_limit: 5 }), { url: partnershipLeadersApiUrl });
assert.deepEqual(await niceboard.fetch({
  name: 'Partnership Leaders - Alliances',
  provider: 'niceboard',
  careers_url: partnershipLeadersUrl,
  niceboard_limit: 5,
  niceboard_include_terms: ['Partnership Director'],
  niceboard_exclude_terms: ['Manager'],
}, fakeCtx({
  json: {
    [partnershipLeadersApiUrl]: {
      jobs: [{
        id: 2259980,
        title: 'Enterprise Partnership Director',
        slug: 'enterprise-partnership-director',
        company_name: 'PosterElite',
        company_slug: 'posterelite',
        is_remote: true,
        remote_only: true,
        remote_required_location: null,
        salary_min: '200000.00',
        salary_max: '300000.00',
        salary_currency: 'USD',
        salary_timeframe: 'annually',
        description_html: '<p>Build enterprise partner ecosystems.</p>',
        jobtype: { name: 'Full time' },
      }, {
        id: 2259981,
        title: 'Partner Marketing Manager',
        slug: 'partner-marketing-manager',
        company_name: 'NoiseCo',
        company_slug: 'noiseco',
        is_remote: true,
        remote_only: true,
        remote_required_location: null,
        salary_min: '120000.00',
        salary_max: '140000.00',
        salary_currency: 'USD',
        salary_timeframe: 'annually',
        description_html: '<p>Manage partner campaigns.</p>',
        jobtype: { name: 'Full time' },
      }],
    },
  },
})), [{
  title: 'Enterprise Partnership Director',
  url: 'https://jobs.partnershipleaders.com/job/2259980-enterprise-partnership-director-posterelite',
  company: 'PosterElite',
  location: 'Remote only; Full time',
  compensation: '$200,000 - $300,000 annual',
  description: 'Build enterprise partner ecosystems.',
}]);

const heyHealthTechUrl = 'https://jobs.heyhealthtech.com/';
const heyHealthTechHtml = `
  <a class="block rounded-xl border" href="/jobs/director-application-support-operations-remote-c8b259be">
    <img alt="Aledade logo" src="aledade.png" />
    <h3 class="text-lg font-medium truncate">Director - Application Support Operations, Remote</h3>
    <p>Aledade</p>
    <p>Full-time</p>
    <p>On-site</p>
    <p>Remote, United States</p>
    <p>6 days</p>
  </a>
  <a class="block rounded-xl border" href="/jobs/chief-of-staff-to-the-ceo-07cad9d8">
    <img alt="Fay  logo" src="fay.png" />
    <h3 class="text-lg font-medium truncate">Chief of Staff to the CEO</h3>
    <p>Fay </p>
    <p>On-site</p>
    <p>NYC</p>
    <p>$180,000 - $220,000 USD yearly</p>
    <p>8 days</p>
  </a>
`;
assert.deepEqual(jobboardly.detect({ name: 'Hey Health Tech Job Board', provider: 'jobboardly', careers_url: heyHealthTechUrl }), { url: heyHealthTechUrl });
assert.deepEqual(await jobboardly.fetch({
  name: 'Hey Health Tech Job Board',
  provider: 'jobboardly',
  careers_url: heyHealthTechUrl,
  jobboardly_limit: 5,
  jobboardly_include_terms: ['Chief of Staff'],
  jobboardly_exclude_terms: ['Application Support'],
}, fakeCtx({
  text: {
    [heyHealthTechUrl]: heyHealthTechHtml,
  },
})), [{
  title: 'Chief of Staff to the CEO',
  url: 'https://jobs.heyhealthtech.com/jobs/chief-of-staff-to-the-ceo-07cad9d8',
  company: 'Fay',
  location: 'On-site; NYC',
  compensation: '$180,000 - $220,000 USD yearly',
}]);

const healthTechNerdsDataUrl = 'https://jobs.healthtechnerds.com/data/transformed_job_data.json';
assert.deepEqual(healthtechnerds.detect({ name: 'Health Tech Nerds Jobs', provider: 'healthtechnerds' }), { url: healthTechNerdsDataUrl });
assert.deepEqual(await healthtechnerds.fetch({
  name: 'Health Tech Nerds Jobs',
  provider: 'healthtechnerds',
  healthtechnerds_limit: 5,
  healthtechnerds_include_terms: ['Strategic Operations'],
  healthtechnerds_exclude_terms: ['Clinical Operations'],
}, fakeCtx({
  json: {
    [healthTechNerdsDataUrl]: {
      job_postings: [{
        message_date: 'Jun 13',
        job_url: 'https://www.linkedin.com/jobs/view/4417984603',
        job_data: {
          job_title: 'Director of Strategic Operations',
          company_name: 'Curana Health',
          location: 'Remote',
          state: '',
          country: 'USA',
          location_type: 'Remote',
          role_type: 'Full-time',
          experience_level: '10+ years',
          salary: '$180,000 - $220,000',
          company_description: 'Healthcare company.',
          job_description: 'Run strategic operating initiatives.',
          function: 'Operations',
          keywords_list: 'Strategic Operations, healthcare, remote',
        },
      }, {
        message_date: 'Jun 14',
        job_url: 'https://example.com/jobs/head-clinical-operations',
        job_data: {
          job_title: 'Head of Clinical Operations',
          company_name: 'Onsite Health',
          location: 'New York, NY',
          location_type: 'On-site',
          role_type: 'Full-time',
        },
      }, {
        message_date: 'Jun 14',
        job_url: 'https://healthtechnerds.slack.com/archives/C0141KBTS57/p123',
        job_data: {
          job_title: 'AI Operations',
          company_name: 'Private Slack Lead',
        },
      }],
    },
  },
})), [{
  title: 'Director of Strategic Operations',
  url: 'https://www.linkedin.com/jobs/view/4417984603',
  company: 'Curana Health',
  location: 'Remote; USA; Full-time; 10+ years experience',
  compensation: '$180,000 - $220,000',
  description: 'Healthcare company. / Run strategic operating initiatives. / Function: Operations / Keywords: Strategic Operations, healthcare, remote / Shared: Jun 13',
}]);
assert.deepEqual(await healthtechnerds.fetch({ name: 'Health Tech Nerds Jobs', provider: 'healthtechnerds', healthtechnerds_limit: 5, healthtechnerds_remote_only: true }, fakeCtx({
  json: {
    [healthTechNerdsDataUrl]: {
      job_postings: [{
        message_date: 'Jun 13',
        job_url: 'https://www.linkedin.com/jobs/view/4417984603',
        job_data: {
          job_title: 'Director of Strategic Operations',
          company_name: 'Curana Health',
          location: 'Remote',
          country: 'USA',
          location_type: 'Remote',
          role_type: 'Full-time',
          experience_level: '10+ years',
          salary: '$180,000 - $220,000',
          company_description: 'Healthcare company.',
          job_description: 'Run strategic operating initiatives.',
          function: 'Operations',
          keywords_list: 'Strategic Operations, healthcare, remote',
        },
      }, {
        message_date: 'Jun 14',
        job_url: 'https://example.com/jobs/head-clinical-operations',
        job_data: {
          job_title: 'Head of Clinical Operations',
          company_name: 'Onsite Health',
          location: 'New York, NY',
          location_type: 'On-site',
          role_type: 'Full-time',
        },
      }],
    },
  },
})), [{
  title: 'Director of Strategic Operations',
  url: 'https://www.linkedin.com/jobs/view/4417984603',
  company: 'Curana Health',
  location: 'Remote; USA; Full-time; 10+ years experience',
  compensation: '$180,000 - $220,000',
  description: 'Healthcare company. / Run strategic operating initiatives. / Function: Operations / Keywords: Strategic Operations, healthcare, remote / Shared: Jun 13',
}]);

const revPathUrl = 'https://revpath.dealhub.io/jobs/revenue-operations';
const revPathHtml = `
  <script>
    window.jobsList = window.jobsList || [];
    window.jobsList = window.jobsList.concat([{
      "id":503648807,
      "title":"Director, Revenue Operations and Systems",
      "description":"<p>Own revenue systems and executive reporting.</p>",
      "location":"Atlanta, GA, US",
      "remote":true,
      "min_compensation":"185000.00",
      "max_compensation":"225000.00",
      "compensation_time_frame":"annually",
      "compensation_currency":"usd",
      "job_details_path":"/jobs/503648807-director-revenue-operations-and-systems",
      "apply_to":"https://www.linkedin.com/jobs/view/director-revenue-operations-and-systems-at-onpay-4433276704",
      "employer":{"name":"OnPay","description":"Payroll and HR software."},
      "job_location":{"name":"Atlanta, Georgia, United States"},
      "job_type":{"title":"Full-time"},
      "category":{"name":"Revenue Operations"}
    },{
      "id":504444444,
      "title":"Director, Revenue Operations and Systems",
      "description":"<p>Location & Compensation</p><p>Remote (U.S.) | Atlanta HQ Optional</p><p>Compensation includes a base salary range of ($170-200k).</p>",
      "location":"Atlanta, GA, US",
      "remote":true,
      "min_compensation":"",
      "max_compensation":"",
      "compensation_time_frame":"annually",
      "compensation_currency":"usd",
      "job_details_path":"/jobs/504444444-director-revenue-operations-and-systems",
      "employer":{"name":"OnPay","description":"Payroll and HR software."},
      "job_location":{"name":"Atlanta, Georgia, United States"},
      "job_type":{"title":"Full-time"},
      "category":{"name":"Revenue Operations"}
    },{
      "id":502087684,
      "title":"Business Operations & Strategy Associate ($110k-$140k + Equity) at Alternative Payments",
      "description":"<p>Job Title</p><p>Business Operations & Strategy Associate</p><p>Salary</p><p>$110k-$140k + Equity</p><p>Company Description</p><p>Alternative Payments is a fintech.</p>",
      "location":"New York, United States, US",
      "remote":false,
      "job_details_path":"/jobs/502087684-business-operations-strategy-associate-$110k-$140k-+-equity-at-alternative-payments",
      "employer":{"name":"Jack & Jill","description":""},
      "job_location":{"name":"New York, United States"},
      "job_type":{"title":"Full-time"},
      "category":{"name":"Business Operations"}
    }]);
  </script>
`;
assert.deepEqual(jboard.detect({ name: 'RevPath - Revenue Operations', provider: 'jboard', careers_url: revPathUrl }), { url: revPathUrl });
assert.deepEqual(await jboard.fetch({ name: 'RevPath - Revenue Operations', provider: 'jboard', careers_url: revPathUrl, jboard_limit: 5 }, fakeCtx({
  text: {
    [revPathUrl]: revPathHtml,
  },
})), [{
  title: 'Director, Revenue Operations and Systems',
  url: 'https://revpath.dealhub.io/jobs/503648807-director-revenue-operations-and-systems',
  company: 'OnPay',
  location: 'Remote; Atlanta, Georgia, United States; Full-time; Revenue Operations',
  compensation: '$185,000 - $225,000 annually',
  description: 'Own revenue systems and executive reporting. / Payroll and HR software. / Apply URL: https://www.linkedin.com/jobs/view/director-revenue-operations-and-systems-at-onpay-4433276704',
}, {
  title: 'Director, Revenue Operations and Systems',
  url: 'https://revpath.dealhub.io/jobs/504444444-director-revenue-operations-and-systems',
  company: 'OnPay',
  location: 'Remote; Atlanta, Georgia, United States; Full-time; Revenue Operations',
  compensation: '$170-200k',
  description: 'Location & Compensation Remote (U.S.) | Atlanta HQ Optional Compensation includes a base salary range of ($170-200k). / Payroll and HR software.',
}, {
  title: 'Business Operations & Strategy Associate',
  url: 'https://revpath.dealhub.io/jobs/502087684-business-operations-strategy-associate-$110k-$140k-+-equity-at-alternative-payments',
  company: 'Alternative Payments',
  location: 'New York, United States; Full-time; Business Operations',
  compensation: '$110k-$140k + Equity',
  description: 'Job Title Business Operations & Strategy Associate Salary $110k-$140k + Equity Company Description Alternative Payments is a fintech.',
}]);
assert.deepEqual(await jboard.fetch({
  name: 'RevPath - Revenue Operations',
  provider: 'jboard',
  careers_url: revPathUrl,
  jboard_limit: 5,
  jboard_include_terms: ['Director'],
  jboard_exclude_terms: ['Associate'],
}, fakeCtx({
  text: {
    [revPathUrl]: revPathHtml,
  },
})), [{
  title: 'Director, Revenue Operations and Systems',
  url: 'https://revpath.dealhub.io/jobs/503648807-director-revenue-operations-and-systems',
  company: 'OnPay',
  location: 'Remote; Atlanta, Georgia, United States; Full-time; Revenue Operations',
  compensation: '$185,000 - $225,000 annually',
  description: 'Own revenue systems and executive reporting. / Payroll and HR software. / Apply URL: https://www.linkedin.com/jobs/view/director-revenue-operations-and-systems-at-onpay-4433276704',
}, {
  title: 'Director, Revenue Operations and Systems',
  url: 'https://revpath.dealhub.io/jobs/504444444-director-revenue-operations-and-systems',
  company: 'OnPay',
  location: 'Remote; Atlanta, Georgia, United States; Full-time; Revenue Operations',
  compensation: '$170-200k',
  description: 'Location & Compensation Remote (U.S.) | Atlanta HQ Optional Compensation includes a base salary range of ($170-200k). / Payroll and HR software.',
}]);
const jboardTitleFiltered = await jboard.fetch({
  name: 'RevPath - Revenue Operations',
  provider: 'jboard',
  careers_url: revPathUrl,
  jboard_include_terms: ['Director', 'Revenue Operations'],
  jboard_title_include_terms: ['Revenue Operations and Systems'],
}, fakeCtx({
  text: {
    [revPathUrl]: revPathHtml,
  },
}));
assert.deepEqual(jboardTitleFiltered.map(job => job.title), [
  'Director, Revenue Operations and Systems',
  'Director, Revenue Operations and Systems',
], 'jBoard title-specific include terms should suppress generic board matches while keeping title-shape matches');
assert.deepEqual(await jboard.fetch({
  name: 'RevPath - Revenue Operations',
  provider: 'jboard',
  careers_url: revPathUrl,
  jboard_include_terms: ['Director', 'Revenue Operations'],
  jboard_title_include_terms: ['Office of the CEO'],
}, fakeCtx({
  text: {
    [revPathUrl]: revPathHtml,
  },
})), [], 'jBoard title-specific include terms should be allowed to filter all broad RevOps matches');

const revPathLocationHtml = `
  <script>
    window.jobsList = window.jobsList || [];
    window.jobsList = window.jobsList.concat([{
      "id":600000001,
      "title":"Director, Revenue Operations",
      "description":"<p>Lead revenue operations.</p>",
      "remote":true,
      "job_details_path":"/jobs/600000001-director-revenue-operations",
      "employer":{"name":"USCo","description":""},
      "job_location":{"name":"United States"},
      "job_type":{"title":"Full-time"},
      "category":{"name":"Revenue Operations"}
    },{
      "id":600000002,
      "title":"Director, Revenue Operations",
      "description":"<p>Lead revenue operations.</p>",
      "remote":true,
      "job_details_path":"/jobs/600000002-director-revenue-operations",
      "employer":{"name":"UKCo","description":""},
      "job_location":{"name":"London, England, United Kingdom"},
      "job_type":{"title":"Full-time"},
      "category":{"name":"Revenue Operations"}
    }]);
  </script>
`;
assert.deepEqual(await jboard.fetch({
  name: 'RevPath - Revenue Operations',
  provider: 'jboard',
  careers_url: revPathUrl,
  jboard_include_terms: ['Director'],
  jboard_location_exclude_terms: ['United Kingdom', 'London'],
}, fakeCtx({
  text: {
    [revPathUrl]: revPathLocationHtml,
  },
})), [{
  title: 'Director, Revenue Operations',
  url: 'https://revpath.dealhub.io/jobs/600000001-director-revenue-operations',
  company: 'USCo',
  location: 'Remote; United States; Full-time; Revenue Operations',
  compensation: '',
  description: 'Lead revenue operations.',
}], 'jBoard location exclusions should suppress international remote variants before scan filtering');

const builtinUrl = 'https://builtin.com/jobs?search=Chief+of+Staff';
const builtinHtml = `
  <script type="application/ld&#x2B;json">
    {"@context":"https://schema.org","@graph":[{"@type":"ItemList","itemListElement":[
      {"@type":"ListItem","name":"Chief of Staff","url":"https://builtin.com/job/chief-staff/123","description":"Serve as Chief of Staff."}
    ]}]}
  </script>
  <div id="job-card-123" data-id="job-card">
    <a href="/company/capital-one" data-id="company-title"><span>Capital One</span></a>
    <a href="/job/chief-staff/123" data-id="job-card-title">Chief of Staff</a>
    <span>Remote - US</span>
    <span>$180K/yr - $220K/yr</span>
  </div>
`;
assert.deepEqual(builtin.detect({ name: 'BuiltIn CoS', scan_method: 'builtin', search: 'Chief of Staff' }), { url: builtinUrl });
assert.deepEqual(await builtin.fetch({ name: 'BuiltIn CoS', scan_method: 'builtin', search: 'Chief of Staff', limit: 5 }, fakeCtx({
  text: {
    [builtinUrl]: builtinHtml,
  },
})), [{
  title: 'Chief of Staff',
  url: 'https://builtin.com/job/chief-staff/123',
  company: 'Capital One',
  location: 'Remote - US',
  compensation: '$180K/yr - $220K/yr',
  snippet: 'Capital One Chief of Staff Remote - US $180K/yr - $220K/yr',
}]);

const builtinFilteredUrl = 'https://builtin.com/jobs?search=Strategic+Operations';
const builtinFilteredHtml = `
  <div id="job-card-456" data-id="job-card">
    <a href="/company/operator-ai" data-id="company-title"><span>Operator AI</span></a>
    <a href="/job/strategic-operations/456" data-id="job-card-title">Director of Strategic Operations</a>
    <span>Santa Monica, CA</span>
    <span>$230,000 &ndash; $275,000 OTE</span>
  </div>
  <div id="job-card-789" data-id="job-card">
    <a href="/company/noisyco" data-id="company-title"><span>NoisyCo</span></a>
    <a href="/job/account-executive/789" data-id="job-card-title">Account Executive</a>
    <span>Remote - US</span>
    <span>$90K/yr - $120K/yr</span>
  </div>
`;
assert.deepEqual(await builtin.fetch({
  name: 'BuiltIn Strategic Ops',
  scan_method: 'builtin',
  search: 'Strategic Operations',
  limit: 5,
  builtin_include_terms: ['Strategic Operations'],
  builtin_exclude_terms: ['Account Executive'],
}, fakeCtx({
  text: {
    [builtinFilteredUrl]: builtinFilteredHtml,
  },
})), [{
  title: 'Director of Strategic Operations',
  url: 'https://builtin.com/job/strategic-operations/456',
  company: 'Operator AI',
  location: 'Santa Monica, CA',
  compensation: '$230,000 - $275,000 OTE',
  snippet: 'Operator AI Director of Strategic Operations Santa Monica, CA $230,000 - $275,000 OTE',
}], 'BuiltIn include/exclude filters should reduce noisy rows while preserving salary and location metadata');

const builtinJobPostingUrl = 'https://builtin.com/jobs?search=Office+of+the+CEO';
const builtinJobPostingHtml = `
  <script type="application/ld+json">
    {
      "@context": "https://schema.org",
      "@type": "JobPosting",
      "title": "Chief of Staff to the CEO",
      "url": "https://builtin.com/job/chief-of-staff-ceo/999",
      "hiringOrganization": { "@type": "Organization", "name": "OperatorOS" },
      "jobLocation": {
        "@type": "Place",
        "address": {
          "@type": "PostalAddress",
          "addressLocality": "Los Angeles",
          "addressRegion": "CA",
          "addressCountry": "US"
        }
      },
      "baseSalary": {
        "@type": "MonetaryAmount",
        "currency": "USD",
        "value": {
          "@type": "QuantitativeValue",
          "minValue": 185000,
          "maxValue": 230000,
          "unitText": "YEAR"
        }
      },
      "description": "Work directly with the CEO on strategic operations and operating cadence."
    }
  </script>
`;
assert.deepEqual(await builtin.fetch({
  name: 'BuiltIn Office of CEO',
  scan_method: 'builtin',
  search: 'Office of the CEO',
  limit: 5,
}, fakeCtx({
  text: {
    [builtinJobPostingUrl]: builtinJobPostingHtml,
  },
})), [{
  title: 'Chief of Staff to the CEO',
  url: 'https://builtin.com/job/chief-of-staff-ceo/999',
  company: 'OperatorOS',
  location: 'Los Angeles, CA, US',
  compensation: '$185,000 - $230,000 year',
  snippet: 'Work directly with the CEO on strategic operations and operating cadence.',
}], 'BuiltIn JobPosting JSON-LD should preserve real company, location, and compensation metadata');

const leverIntentUrl = 'https://api.lever.co/v0/postings/noisyco';
assert.deepEqual(await lever.fetch({
  name: 'NoisyCo',
  careers_url: 'https://jobs.lever.co/noisyco',
  lever_include_terms: ['Chief of Staff', 'Strategic Operations'],
  lever_exclude_terms: ['Assistant'],
}, fakeCtx({
  json: {
    [leverIntentUrl]: [{
      text: 'Chief of Staff to the CEO',
      hostedUrl: 'https://jobs.lever.co/noisyco/1',
      categories: { location: 'Remote - US' },
      descriptionPlain: 'Compensation range: $185,000 - $225,000 base salary.',
    }, {
      text: 'Enterprise Account Executive',
      hostedUrl: 'https://jobs.lever.co/noisyco/2',
      categories: { location: 'Remote - US' },
    }, {
      text: 'Chief of Staff Assistant',
      hostedUrl: 'https://jobs.lever.co/noisyco/3',
      categories: { location: 'Remote - US' },
    }],
  },
})), [{
  title: 'Chief of Staff to the CEO',
  url: 'https://jobs.lever.co/noisyco/1',
  company: 'NoisyCo',
  location: 'Remote - US',
  compensation: '$185,000 - $225,000 base salary',
}], 'profile-configured Lever include terms should reduce noisy target boards before scan filtering');

assert.deepEqual(await lever.fetch({
  name: 'ValuationAI',
  careers_url: 'https://jobs.lever.co/valuationai',
}, fakeCtx({
  json: {
    'https://api.lever.co/v0/postings/valuationai': [{
      text: 'Chief of Staff to the CEO',
      hostedUrl: 'https://jobs.lever.co/valuationai/noise123',
      categories: { location: 'San Francisco' },
      descriptionPlain: 'ValuationAI has raised at a $1B valuation. Compensation will be discussed with finalists.',
    }],
  },
})), [{
  title: 'Chief of Staff to the CEO',
  url: 'https://jobs.lever.co/valuationai/noise123',
  company: 'ValuationAI',
  location: 'San Francisco',
  compensation: '',
}], 'direct Lever compensation parsing should not treat valuation or funding amounts as salary');

const websearchEntry = {
  name: 'Lever - Chief of Staff',
  scan_method: 'websearch',
  scan_query: 'site:jobs.lever.co "Chief of Staff"',
  websearch_limit: 5,
};
const websearchUrl = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(websearchEntry.scan_query)}`;
const websearchHtml = `
  <a class="result__a" href="https://jobs.lever.co/catalant/abc123">Catalant - Chief of Staff</a>
  <a class="result__a" href="https://jobs.lever.co/jobgether/def456">Remote Chief of Staff (CEO) at Jobgether</a>
`;
assert.deepEqual(await websearch.fetch(websearchEntry, fakeCtx({
  text: {
    [websearchUrl]: websearchHtml,
  },
})), [{
  title: 'Chief of Staff',
  url: 'https://jobs.lever.co/catalant/abc123',
  company: 'Catalant',
  location: '',
}, {
  title: 'Remote Chief of Staff (CEO)',
  url: 'https://jobs.lever.co/jobgether/def456',
  company: 'Jobgether',
  location: '',
}]);

const websearchLeverEnrichEntry = {
  name: 'Lever - Enriched Chief of Staff',
  scan_method: 'websearch',
  scan_query: 'site:jobs.lever.co "Chief of Staff" "Remote"',
  websearch_limit: 5,
};
const websearchLeverEnrichUrl = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(websearchLeverEnrichEntry.scan_query)}`;
const leverPostingApiUrl = 'https://api.lever.co/v0/postings/operatorai/abc123';
const websearchLeverEnrichJsonCalls = [];
assert.deepEqual(await websearch.fetch(websearchLeverEnrichEntry, fakeCtx({
  text: {
    [websearchLeverEnrichUrl]: '<a class="result__a" href="https://jobs.lever.co/operatorai/abc123">OperatorAI - Chief of Staff</a>',
  },
  json: {
    [leverPostingApiUrl]: {
      text: 'Chief of Staff to the CEO',
      categories: { location: 'Remote - US' },
      descriptionPlain: 'Compensation range: $185,000 - $225,000 base salary.',
    },
  },
})), [{
  title: 'Chief of Staff to the CEO',
  url: 'https://jobs.lever.co/operatorai/abc123',
  company: 'OperatorAI',
  location: 'Remote - US',
  compensation: '$185,000 - $225,000 base salary',
}], 'websearch should enrich direct Lever posting results with canonical title, location, and compensation when the public posting API is available');
assert.deepEqual(await websearch.fetch(websearchLeverEnrichEntry, {
  transport: 'http',
  async fetchText(url) {
    if (url === websearchLeverEnrichUrl) return '<a class="result__a" href="https://jobs.lever.co/operatorai/abc123">OperatorAI - Chief of Staff</a>';
    throw new Error(`unexpected text URL: ${url}`);
  },
  async fetchJson(url, opts = {}) {
    websearchLeverEnrichJsonCalls.push({ url, timeoutMs: opts.timeoutMs, retry: opts.retry });
    if (url !== leverPostingApiUrl) throw new Error(`unexpected JSON URL: ${url}`);
    return {
      text: 'Chief of Staff to the CEO',
      categories: { location: 'Remote - US' },
      descriptionPlain: 'Compensation range: $185,000 - $225,000 base salary.',
    };
  },
}), [{
  title: 'Chief of Staff to the CEO',
  url: 'https://jobs.lever.co/operatorai/abc123',
  company: 'OperatorAI',
  location: 'Remote - US',
  compensation: '$185,000 - $225,000 base salary',
}], 'websearch enrichment should still work with bounded JSON fetch options');
assert.equal(websearchLeverEnrichJsonCalls[0]?.timeoutMs, 8000, 'websearch enrichment should keep fallback timeout');
assert.equal(websearchLeverEnrichJsonCalls[0]?.retry, false, 'websearch enrichment should not inherit the shared long retry');

const websearchLeverCompactRangeEntry = {
  name: 'Lever - Compact Salary Range',
  scan_method: 'websearch',
  scan_query: 'site:jobs.lever.co "Chief of Staff" "$160-230K"',
  websearch_limit: 5,
};
const websearchLeverCompactRangeUrl = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(websearchLeverCompactRangeEntry.scan_query)}`;
const leverCompactRangeApiUrl = 'https://api.lever.co/v0/postings/compactai/range123';
assert.deepEqual(await websearch.fetch(websearchLeverCompactRangeEntry, fakeCtx({
  text: {
    [websearchLeverCompactRangeUrl]: '<a class="result__a" href="https://jobs.lever.co/compactai/range123">CompactAI - Chief of Staff</a>',
  },
  json: {
    [leverCompactRangeApiUrl]: {
      text: 'Chief of Staff to the CEO',
      categories: { location: 'Remote' },
      descriptionPlain: 'Compensation range: $160-230K base salary plus equity.',
    },
  },
})), [{
  title: 'Chief of Staff to the CEO',
  url: 'https://jobs.lever.co/compactai/range123',
  company: 'CompactAI',
  location: 'Remote',
  compensation: '$160-230K base salary plus equity',
}], 'websearch compensation enrichment should preserve compact salary ranges where the second amount omits the dollar sign');

const websearchLeverValuationEntry = {
  name: 'Lever - Valuation Noise',
  scan_method: 'websearch',
  scan_query: 'site:jobs.lever.co "Chief of Staff" "AI"',
  websearch_limit: 5,
};
const websearchLeverValuationUrl = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(websearchLeverValuationEntry.scan_query)}`;
const leverValuationApiUrl = 'https://api.lever.co/v0/postings/valuationai/noise123';
assert.deepEqual(await websearch.fetch(websearchLeverValuationEntry, fakeCtx({
  text: {
    [websearchLeverValuationUrl]: '<a class="result__a" href="https://jobs.lever.co/valuationai/noise123">ValuationAI - Chief of Staff</a>',
  },
  json: {
    [leverValuationApiUrl]: {
      text: 'Chief of Staff to the CEO',
      categories: { location: 'San Francisco' },
      descriptionPlain: 'ValuationAI has a $1B valuation and is hiring a strategic operator. Compensation will be discussed with finalists.',
    },
  },
})), [{
  title: 'Chief of Staff to the CEO',
  url: 'https://jobs.lever.co/valuationai/noise123',
  company: 'ValuationAI',
  location: 'San Francisco',
  compensation: '',
}], 'websearch compensation enrichment should not treat valuation or funding amounts as salary');

const websearchGreenhouseEnrichEntry = {
  name: 'Greenhouse - Enriched Strategic Ops',
  scan_method: 'websearch',
  scan_query: 'site:job-boards.greenhouse.io "Strategic Operations" "Remote"',
  websearch_limit: 5,
};
const websearchGreenhouseEnrichUrl = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(websearchGreenhouseEnrichEntry.scan_query)}`;
const greenhousePostingApiUrl = 'https://boards-api.greenhouse.io/v1/boards/operatorco/jobs/987654';
assert.deepEqual(await websearch.fetch(websearchGreenhouseEnrichEntry, fakeCtx({
  text: {
    [websearchGreenhouseEnrichUrl]: '<a class="result__a" href="https://job-boards.greenhouse.io/operatorco/jobs/987654">OperatorCo - Strategic Operations Lead</a>',
  },
  json: {
    [greenhousePostingApiUrl]: {
      title: 'Director of Strategic Operations',
      location: { name: 'Remote - United States' },
      content: '<p>Base salary range: $190,000 - $220,000 per year.</p>',
    },
  },
})), [{
  title: 'Director of Strategic Operations',
  url: 'https://job-boards.greenhouse.io/operatorco/jobs/987654',
  company: 'OperatorCo',
  location: 'Remote - United States',
  compensation: '$190,000 - $220,000 per year',
}], 'websearch should enrich direct Greenhouse posting results with canonical title, location, and compensation when the public posting API is available');

const websearchAshbyEnrichEntry = {
  name: 'Ashby - Enriched Chief of Staff',
  scan_method: 'websearch',
  scan_query: 'site:jobs.ashbyhq.com "Chief of Staff" "Remote"',
  websearch_limit: 5,
};
const websearchAshbyEnrichUrl = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(websearchAshbyEnrichEntry.scan_query)}`;
const ashbyBoardApiUrl = 'https://api.ashbyhq.com/posting-api/job-board/founderco?includeCompensation=true';
assert.deepEqual(await websearch.fetch(websearchAshbyEnrichEntry, fakeCtx({
  text: {
    [websearchAshbyEnrichUrl]: '<a class="result__a" href="https://jobs.ashbyhq.com/founderco/ashby-job-123">FounderCo - Chief of Staff</a>',
  },
  json: {
    [ashbyBoardApiUrl]: {
      jobs: [{
        id: 'ashby-job-123',
        title: 'Chief of Staff to the CEO',
        jobUrl: 'https://jobs.ashbyhq.com/founderco/ashby-job-123',
        location: 'Remote - US',
        descriptionPlain: 'The base salary range for this role is $185,000 to $235,000 annually.',
      }],
    },
  },
})), [{
  title: 'Chief of Staff to the CEO',
  url: 'https://jobs.ashbyhq.com/founderco/ashby-job-123',
  company: 'FounderCo',
  location: 'Remote - US',
  compensation: '$185,000 to $235,000 annually',
}], 'websearch should enrich direct Ashby posting results with canonical title, location, and compensation when the public posting API is available');

const websearchAshbyKnownSlugEntry = {
  name: 'Ashby - Known Compact Company Slug',
  scan_method: 'websearch',
  scan_query: 'site:jobs.ashbyhq.com "Chief of Staff" "Ambience"',
  websearch_limit: 5,
};
const websearchAshbyKnownSlugUrl = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(websearchAshbyKnownSlugEntry.scan_query)}`;
assert.deepEqual(await websearch.fetch(websearchAshbyKnownSlugEntry, fakeCtx({
  text: {
    [websearchAshbyKnownSlugUrl]: '<a class="result__a" href="https://jobs.ashbyhq.com/ambiencehealthcare/ashby-job-456">Chief of Staff, Care Transformation & Customer Enablement</a>',
  },
})), [{
  title: 'Chief of Staff, Care Transformation & Customer Enablement',
  url: 'https://jobs.ashbyhq.com/ambiencehealthcare/ashby-job-456',
  company: 'Ambience Healthcare',
  location: '',
}], 'websearch should normalize known compact ATS slugs so durable company-role suppression can match prior decisions');

const websearchRipplingEnrichEntry = {
  name: 'Rippling - Enriched Strategic Ops',
  scan_method: 'websearch',
  scan_query: 'site:ats.rippling.com "Strategic Operations" "Remote"',
  websearch_limit: 5,
};
const websearchRipplingEnrichUrl = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(websearchRipplingEnrichEntry.scan_query)}`;
const ripplingPostingApiUrl = 'https://ats.rippling.com/api/v2/board/operatorco/jobs/rippling-job-123';
assert.deepEqual(await websearch.fetch(websearchRipplingEnrichEntry, fakeCtx({
  text: {
    [websearchRipplingEnrichUrl]: '<a class="result__a" href="https://ats.rippling.com/operatorco/jobs/rippling-job-123">OperatorCo - Strategic Operations Lead | Rippling</a>',
  },
  json: {
    [ripplingPostingApiUrl]: {
      uuid: 'rippling-job-123',
      name: 'Director of Strategic Operations',
      locations: [{ name: 'Remote - US', workplaceType: 'REMOTE' }],
      description: {
        role: '<p>Base salary range: $190,000 - $230,000 per year.</p>',
      },
    },
  },
})), [{
  title: 'Director of Strategic Operations',
  url: 'https://ats.rippling.com/operatorco/jobs/rippling-job-123',
  company: 'OperatorCo',
  location: 'Remote - US',
  compensation: '$190,000 - $230,000 per year',
}], 'websearch should enrich direct Rippling posting results with canonical title, location, and compensation when the public posting API is available');

const websearchSmartRecruitersEnrichEntry = {
  name: 'SmartRecruiters - Enriched Chief of Staff',
  scan_method: 'websearch',
  scan_query: 'site:jobs.smartrecruiters.com "Chief of Staff" "Remote"',
  websearch_limit: 5,
};
const websearchSmartRecruitersEnrichUrl = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(websearchSmartRecruitersEnrichEntry.scan_query)}`;
const smartRecruitersPostingApiUrl = 'https://api.smartrecruiters.com/v1/companies/operatorco/postings/smart-job-123';
assert.deepEqual(await websearch.fetch(websearchSmartRecruitersEnrichEntry, fakeCtx({
  text: {
    [websearchSmartRecruitersEnrichUrl]: '<a class="result__a" href="https://jobs.smartrecruiters.com/operatorco/smart-job-123">OperatorCo - Chief of Staff | SmartRecruiters</a>',
  },
  json: {
    [smartRecruitersPostingApiUrl]: {
      name: 'Chief of Staff to the CEO',
      company: { name: 'OperatorCo' },
      location: { fullLocation: 'Remote - US', remote: true },
      jobAd: {
        sections: {
          jobDescription: { text: 'Base salary range: $185,000 - $225,000 per year.' },
          qualifications: { text: 'Executive operating rhythm and strategic planning.' },
        },
      },
    },
  },
})), [{
  title: 'Chief of Staff to the CEO',
  url: 'https://jobs.smartrecruiters.com/operatorco/smart-job-123',
  company: 'OperatorCo',
  location: 'Remote - US',
  compensation: '$185,000 - $225,000 per year',
}], 'websearch should enrich direct SmartRecruiters posting results with canonical title, company, location, and compensation when the public posting API is available');

const websearchWorkableEnrichEntry = {
  name: 'Workable - Enriched Strategic Initiatives',
  scan_method: 'websearch',
  scan_query: 'site:apply.workable.com "Strategic Initiatives" "Remote"',
  websearch_limit: 5,
};
const websearchWorkableEnrichUrl = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(websearchWorkableEnrichEntry.scan_query)}`;
const workableJobsApiUrl = 'https://apply.workable.com/api/v3/accounts/operatorco/jobs';
const workableJsonCalls = [];
assert.deepEqual(await websearch.fetch(websearchWorkableEnrichEntry, {
  transport: 'http',
  async fetchText(url) {
    if (url === websearchWorkableEnrichUrl) return '<a class="result__a" href="https://apply.workable.com/operatorco/j/WORK123/">OperatorCo - Strategic Initiatives Lead | Workable</a>';
    throw new Error(`unexpected text URL: ${url}`);
  },
  async fetchJson(url, opts = {}) {
    workableJsonCalls.push({ url, method: opts.method, timeoutMs: opts.timeoutMs, retry: opts.retry });
    if (url !== workableJobsApiUrl) throw new Error(`unexpected JSON URL: ${url}`);
    return {
      results: [{
        title: 'Director of Strategic Initiatives',
        shortcode: 'WORK123',
        location: { location_str: 'Remote - United States' },
        description: 'The expected base salary range is $190,000 - $230,000 annually.',
      }],
    };
  },
}), [{
  title: 'Director of Strategic Initiatives',
  url: 'https://apply.workable.com/operatorco/j/WORK123/',
  company: 'OperatorCo',
  location: 'Remote - United States',
  compensation: '$190,000 - $230,000 annually',
}], 'websearch should enrich direct Workable posting results with canonical title, location, and compensation when the public jobs API is available');
assert.equal(workableJsonCalls[0]?.method, 'POST', 'Workable enrichment should use the public jobs POST endpoint');
assert.equal(workableJsonCalls[0]?.timeoutMs, 8000, 'Workable enrichment should keep fallback timeout');
assert.equal(workableJsonCalls[0]?.retry, false, 'Workable enrichment should not inherit the shared long retry');

const unrestrictedWebsearchEntry = {
  name: 'AI Operator Discovery',
  scan_method: 'websearch',
  scan_query: '"Chief of Staff" "AI" founder-led remote',
  websearch_limit: 5,
};
const unrestrictedWebsearchUrl = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(unrestrictedWebsearchEntry.scan_query)}`;
assert.deepEqual(await websearch.fetch(unrestrictedWebsearchEntry, fakeCtx({
  text: {
    [unrestrictedWebsearchUrl]: `
      <a class="result__a" href="https://example.com/blog/chief-of-staff-ai-hiring-guide">Chief of Staff AI Hiring Guide</a>
      <a class="result__a" href="https://operatorco.com/careers/chief-of-staff">OperatorCo - Chief of Staff to the CEO</a>
      <a class="result__a" href="https://role.com/jobs/director-senior-director-strategic-alliances-management-consulting-42730793">Director / Senior Director, Strategic Alliances</a>
      <a class="result__a" href="https://canonical.com/careers/4517179">Careers | Global Head of GSI Alliances</a>
      <a class="result__a" href="https://wellfound.com/jobs/4050689-chief-of-staff">Chief of Staff at StartupCo</a>
      <a class="result__a" href="https://www.ziprecruiter.com/Jobs/Director-Of-Strategic-Partnerships">$93k-$185k Director Of Strategic Partnerships Jobs</a>
      <a class="result__a" href="https://example.com/company/operatorco">OperatorCo company profile</a>
    `,
  },
})), [{
  title: 'Chief of Staff to the CEO',
  url: 'https://operatorco.com/careers/chief-of-staff',
  company: 'OperatorCo',
  location: '',
}, {
  title: 'Global Head of GSI Alliances',
  url: 'https://canonical.com/careers/4517179',
  company: 'Canonical',
  location: '',
}], 'unrestricted websearch should keep likely job URLs and drop articles or company/profile pages');

const explicitWellfoundEntry = {
  name: 'Wellfound explicit operator search',
  scan_method: 'websearch',
  scan_query: 'site:wellfound.com/jobs "Chief of Staff"',
  websearch_limit: 5,
};
const explicitWellfoundUrl = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(explicitWellfoundEntry.scan_query)}`;
assert.deepEqual(await websearch.fetch(explicitWellfoundEntry, fakeCtx({
  text: {
    [explicitWellfoundUrl]: '<a class="result__a" href="https://wellfound.com/jobs/4050689-chief-of-staff">Chief of Staff at StartupCo</a>',
  },
})), [{
  title: 'Chief of Staff',
  url: 'https://wellfound.com/jobs/4050689-chief-of-staff',
  company: 'StartupCo',
  location: '',
}], 'explicit site-restricted Wellfound searches should remain possible even though broad websearch skips Wellfound by default');

const websearchFallbackEntry = {
  name: 'Ashby - Chief of Staff',
  scan_method: 'websearch',
  scan_query: 'site:jobs.ashbyhq.com "Chief of Staff"',
  websearch_limit: 5,
};
const websearchFallbackDdgUrl = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(websearchFallbackEntry.scan_query)}`;
const websearchFallbackJinaUrl = `https://r.jina.ai/${websearchFallbackDdgUrl}`;
assert.deepEqual(await websearch.fetch(websearchFallbackEntry, fakeCtx({
  text: {
    [websearchFallbackDdgUrl]: '<html><body>No direct results in this test.</body></html>',
    [websearchFallbackJinaUrl]: `
## [ProductAI - Chief of Staff to the CEO](https://jobs.ashbyhq.com/productai/abc)
## [Remote Chief of Staff at Acme AI](https://jobs.ashbyhq.com/acme-ai/def)
    `,
  },
})), [{
  title: 'Chief of Staff to the CEO',
  url: 'https://jobs.ashbyhq.com/productai/abc',
  company: 'ProductAI',
  location: '',
}, {
  title: 'Remote Chief of Staff',
  url: 'https://jobs.ashbyhq.com/acme-ai/def',
  company: 'Acme AI',
  location: '',
}]);

assert.deepEqual(await websearch.fetch(websearchFallbackEntry, fakeCtx({
  text: {
    [websearchFallbackJinaUrl]: '## [FallbackCo - Chief of Staff](https://jobs.ashbyhq.com/fallbackco/recovered)',
  },
})), [{
  title: 'Chief of Staff',
  url: 'https://jobs.ashbyhq.com/fallbackco/recovered',
  company: 'FallbackCo',
  location: '',
}], 'websearch should try fallback search when direct DuckDuckGo fetch fails');

const originalDirectTimeout = process.env.SUITOR_WEBSEARCH_DIRECT_TIMEOUT_MS;
const originalFallbackTimeout = process.env.SUITOR_WEBSEARCH_FALLBACK_TIMEOUT_MS;
delete process.env.SUITOR_WEBSEARCH_DIRECT_TIMEOUT_MS;
delete process.env.SUITOR_WEBSEARCH_FALLBACK_TIMEOUT_MS;
const websearchTimeoutCalls = [];
try {
  await websearch.fetch(websearchFallbackEntry, {
    transport: 'http',
    async fetchText(url, opts = {}) {
      websearchTimeoutCalls.push({ url, timeoutMs: opts.timeoutMs, retry: opts.retry });
      if (url === websearchFallbackDdgUrl) return '<html><body>No direct results in this test.</body></html>';
      if (url === websearchFallbackJinaUrl) return '## [ProductAI - Chief of Staff to the CEO](https://jobs.ashbyhq.com/productai/abc)';
      throw new Error(`unexpected text URL: ${url}`);
    },
  });
  assert.equal(websearchTimeoutCalls[0]?.timeoutMs, 3000);
  assert.equal(websearchTimeoutCalls[1]?.timeoutMs, 8000);
  assert.equal(websearchTimeoutCalls[0]?.retry, false, 'direct websearch fetch should not inherit the shared long retry');
  assert.equal(websearchTimeoutCalls[1]?.retry, false, 'fallback websearch fetch should not inherit the shared long retry');
} finally {
  if (originalDirectTimeout === undefined) delete process.env.SUITOR_WEBSEARCH_DIRECT_TIMEOUT_MS;
  else process.env.SUITOR_WEBSEARCH_DIRECT_TIMEOUT_MS = originalDirectTimeout;
  if (originalFallbackTimeout === undefined) delete process.env.SUITOR_WEBSEARCH_FALLBACK_TIMEOUT_MS;
  else process.env.SUITOR_WEBSEARCH_FALLBACK_TIMEOUT_MS = originalFallbackTimeout;
}

const originalDebugWebsearch = process.env.SUITOR_DEBUG_WEBSEARCH;
const originalConsoleWarn = console.warn;
const websearchWarnings = [];
console.warn = message => websearchWarnings.push(String(message));
delete process.env.SUITOR_DEBUG_WEBSEARCH;
try {
assert.deepEqual(await websearch.fetch({
    name: 'Rate Limited Search',
    scan_method: 'websearch',
    scan_query: 'site:jobs.ashbyhq.com "Founder Office"',
  }, fakeCtx()), []);
  assert.equal(websearchWarnings.length, 0);

  process.env.SUITOR_DEBUG_WEBSEARCH = '1';
  assert.deepEqual(await websearch.fetch({
    name: 'Rate Limited Search',
    scan_method: 'websearch',
    scan_query: 'site:jobs.ashbyhq.com "Founder Office"',
  }, fakeCtx()), []);
  assert.equal(websearchWarnings.length, 2);
  assert.match(websearchWarnings[0], /websearch warning: direct search failed for Rate Limited Search/);
  assert.match(websearchWarnings[1], /websearch warning: fallback search failed for Rate Limited Search/);
} finally {
  console.warn = originalConsoleWarn;
  if (originalDebugWebsearch === undefined) delete process.env.SUITOR_DEBUG_WEBSEARCH;
  else process.env.SUITOR_DEBUG_WEBSEARCH = originalDebugWebsearch;
}

const greenhouseIntentUrl = 'https://boards-api.greenhouse.io/v1/boards/noisyboard/jobs';
assert.deepEqual(await greenhouse.fetch({
  name: 'NoisyCo',
  api: greenhouseIntentUrl,
  greenhouse_include_terms: ['Chief of Staff', 'Strategic Operations'],
  greenhouse_exclude_terms: ['Assistant'],
}, fakeCtx({
  json: {
    [greenhouseIntentUrl]: {
      jobs: [{
        title: 'Chief of Staff to the CEO',
        absolute_url: 'https://job-boards.greenhouse.io/noisyboard/jobs/1',
        location: { name: 'Remote - US' },
        content: '<p>Base salary range: $190,000 - $230,000 per year.</p>',
      }, {
        title: 'Senior Product Manager',
        absolute_url: 'https://job-boards.greenhouse.io/noisyboard/jobs/2',
        location: { name: 'Remote - US' },
      }, {
        title: 'Strategic Operations Assistant',
        absolute_url: 'https://job-boards.greenhouse.io/noisyboard/jobs/3',
        location: { name: 'Remote - US' },
      }],
    },
  },
})), [{
  title: 'Chief of Staff to the CEO',
  url: 'https://job-boards.greenhouse.io/noisyboard/jobs/1',
  company: 'NoisyCo',
  location: 'Remote - US',
  compensation: '$190,000 - $230,000 per year',
}], 'profile-configured Greenhouse include terms should reduce noisy target boards before scan filtering');

const ashbyIntentUrl = 'https://api.ashbyhq.com/posting-api/job-board/noisyco?includeCompensation=true';
assert.deepEqual(await ashby.fetch({
  name: 'NoisyCo',
  careers_url: 'https://jobs.ashbyhq.com/noisyco',
  ashby_include_terms: ['Chief of Staff', 'Strategic Operations'],
  ashby_exclude_terms: ['Assistant'],
}, fakeCtx({
  json: {
    [ashbyIntentUrl]: {
      jobs: [{
        title: 'Strategic Operations Lead',
        jobUrl: 'https://jobs.ashbyhq.com/noisyco/1',
        location: 'Remote - US',
        descriptionPlain: 'Base salary range for this role is $180,000 to $220,000 annually.',
      }, {
        title: 'Senior Product Manager',
        jobUrl: 'https://jobs.ashbyhq.com/noisyco/2',
        location: 'Remote - US',
      }, {
        title: 'Chief of Staff Assistant',
        jobUrl: 'https://jobs.ashbyhq.com/noisyco/3',
        location: 'Remote - US',
      }],
    },
  },
})), [{
  title: 'Strategic Operations Lead',
  url: 'https://jobs.ashbyhq.com/noisyco/1',
  company: 'NoisyCo',
  location: 'Remote - US',
  compensation: '$180,000 to $220,000 annually',
}], 'profile-configured Ashby include terms should reduce noisy target boards before scan filtering');

const greenhouseUrl = 'https://boards-api.greenhouse.io/v1/boards/staleboard/jobs';
const missingGreenhouseCtx = {
  async fetchJson() {
    const err = new Error('HTTP 404: {"status":404,"error":"Job not found"}');
    err.status = 404;
    throw err;
  },
};
assert.deepEqual(greenhouse.detect({ name: 'Stale', api: greenhouseUrl }), { url: greenhouseUrl });
assert.deepEqual(await greenhouse.fetch({ name: 'Stale', api: greenhouseUrl, allow_missing_board: true }, missingGreenhouseCtx), []);
await assert.rejects(
  () => greenhouse.fetch({ name: 'Stale', api: greenhouseUrl }, missingGreenhouseCtx),
  /HTTP 404/,
);

const ycUrl = 'https://www.ycombinator.com/jobs/role/operations/remote';
const ycHtml = `
  <script>
    window.__DATA__ = [{"id":90943,"title":"Chief of Staff","url":"/companies/acme/jobs/abc-chief-of-staff","applyUrl":"https://account.ycombinator.com/authenticate","location":"US / Remote (US)","askUs":false,"type":"Full-time","role":"operations","prettyRole":"Operations","salaryRange":"$180K - $220K","equityRange":"","minExperience":"6+ years","skills":[],"isIncomplete":false,"companyUrl":"/companies/acme","companyLogoUrl":"https://example.com/logo.png","companyName":"Acme AI","companyBatchName":"W25","companyOneLiner":"AI operating layer for finance teams.","hiringManager":null,"createdAt":"12 days","lastActive":"2 days","ctaText":"Apply","ctaUrl":"https://account.ycombinator.com/authenticate"}];
  </script>
`;
assert.deepEqual(ycombinator.detect({ name: 'YC Operations', provider: 'ycombinator', url: ycUrl }), { url: ycUrl });
assert.deepEqual(await ycombinator.fetch({ name: 'YC Operations', provider: 'ycombinator', url: ycUrl, limit: 5 }, fakeCtx({
  text: {
    [ycUrl]: ycHtml,
  },
})), [{
  title: 'Chief of Staff',
  url: 'https://www.ycombinator.com/companies/acme/jobs/abc-chief-of-staff',
  company: 'Acme AI',
  location: 'US / Remote (US); Full-time; 6+ years experience; YC W25',
  compensation: '$180K - $220K',
  description: 'AI operating layer for finance teams. / Operations',
}]);
const ycFilterHtml = `
  <script>
    window.__DATA__ = [
      {"id":90943,"title":"Chief of Staff","url":"/companies/acme/jobs/abc-chief-of-staff","location":"US / Remote (US)","type":"Full-time","prettyRole":"Operations","salaryRange":"$180K - $220K","minExperience":"6+ years","companyName":"Acme AI","companyBatchName":"W25","companyOneLiner":"AI operating layer for finance teams.","ctaUrl":"https://account.ycombinator.com/authenticate"},
      {"id":90944,"title":"Backend Engineer","url":"/companies/noise/jobs/backend-engineer","location":"US / Remote (US)","type":"Full-time","prettyRole":"Engineering","salaryRange":"$160K - $220K","companyName":"NoiseCo","companyOneLiner":"Developer tools."}
    ];
  </script>
`;
assert.deepEqual(await ycombinator.fetch({
  name: 'YC Operations',
  provider: 'ycombinator',
  url: ycUrl,
  limit: 5,
  yc_include_terms: ['Chief of Staff'],
  yc_exclude_terms: ['Engineer'],
}, fakeCtx({
  text: {
    [ycUrl]: ycFilterHtml,
  },
})), [{
  title: 'Chief of Staff',
  url: 'https://www.ycombinator.com/companies/acme/jobs/abc-chief-of-staff',
  company: 'Acme AI',
  location: 'US / Remote (US); Full-time; 6+ years experience; YC W25',
  compensation: '$180K - $220K',
  description: 'AI operating layer for finance teams. / Operations',
}]);

const originalFetch = globalThis.fetch;
const sharedHttpRetryCalls = [];
try {
  globalThis.fetch = async (url, opts = {}) => {
    sharedHttpRetryCalls.push({ url: String(url), hasSignal: Boolean(opts.signal) });
    if (sharedHttpRetryCalls.length === 1) {
      const err = new Error('This operation was aborted');
      err.name = 'AbortError';
      throw err;
    }
    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  };
  assert.deepEqual(await makeHttpCtx().fetchJson('https://example.com/jobs.json', { timeoutMs: 5000 }), { ok: true });
  assert.equal(sharedHttpRetryCalls.length, 2, 'shared HTTP transport should retry transient aborts once');
  assert.equal(sharedHttpRetryCalls[0]?.hasSignal, true, 'first shared HTTP attempt should use abort signal');
  assert.equal(sharedHttpRetryCalls[1]?.hasSignal, true, 'retry shared HTTP attempt should use abort signal');
} finally {
  globalThis.fetch = originalFetch;
}

assert.equal(
  greenhouse.detect({ name: 'Acme', careers_url: 'https://boards.greenhouse.io/acme' })?.url,
  'https://boards-api.greenhouse.io/v1/boards/acme/jobs',
  'classic boards.greenhouse.io URLs should resolve to the public jobs API',
);
assert.equal(
  greenhouse.detect({ name: 'Acme', careers_url: 'https://boards.greenhouse.io/acme/jobs/1' })?.url,
  'https://boards-api.greenhouse.io/v1/boards/acme/jobs',
  'job detail URLs under boards.greenhouse.io should still resolve to the board API',
);
assert.equal(
  greenhouse.detect({ name: 'Acme EU', careers_url: 'https://job-boards.eu.greenhouse.io/acme' })?.url,
  'https://boards-api.greenhouse.io/v1/boards/acme/jobs',
  'EU Greenhouse job-board URLs should resolve to the public jobs API',
);

assert.equal(
  pinpoint.detect({ name: 'Workday Co', careers_url: 'https://acme.wd1.myworkdayjobs.com/acme' }),
  null,
  'Pinpoint detect() must not throw on non-Pinpoint careers URLs',
);
assert.equal(
  rippling.detect({ name: 'Workday Co', careers_url: 'https://acme.wd1.myworkdayjobs.com/acme' }),
  null,
  'Rippling detect() must not throw on non-Rippling careers URLs',
);

const googleWizHtml = `<script class="ds:1">AF_initDataCallback({key: 'ds:1', hash: '2', data: [[['999', 'Strategy and Operations Lead', '/about/careers/applications/signin?jobId=999', [null, '<p>Lead cross-functional initiatives.</p>'], [null, '<p>8 years experience.</p>'], null, null, 'Google', 'en-US', [['Austin, TX, USA']], [null, '<p>Base salary: $180,000 - $240,000</p>'], null, 1787011200000]]], sideChannel: {}});</script>`;
assert.equal(
  (await google.fetch({
    name: 'Google',
    provider: 'google',
    careers_url: 'https://www.google.com/about/careers/applications/jobs/results/',
    google_search_texts: ['Chief of Staff'],
    google_title_include_terms: ['Strategy and Operations'],
  }, fakeCtx({ text: { [googleSearchUrl]: googleWizHtml } }))).length,
  1,
  'Google provider should parse single-quoted / unquoted-key AF_initDataCallback payloads safely without vm',
);

assert.equal(providerCoverageJson.providerCount, 34, 'all 34 provider adapters should be present in providers/');
assert.equal(providerCoverageJson.regressionCoveredProviderCount, 34, 'all 34 provider adapters should be covered by regression_provider_adapters.mjs');
assert.deepEqual(providerCoverageJson.notCoveredByAnyCheck, [], 'every provider adapter should be covered');

console.log('provider adapter regression passed');
