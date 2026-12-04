import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeContractLocally, mergeVerifiedCloudEvidence, validateCloudEvidence } from './analyzer.js';

const clause = {
  id: 'auto_renewal', name: 'Auto-Renewal & Notice', enabled: true,
  keywords: ['automatically renew', 'auto-renew', 'non-renewal', 'renewal'],
  expectedSummary: 'At least 30 days notice.',
  deviationTerms: ['fifteen (15) days'],
  deviationReason: 'Notice period differs from checklist.'
};

test('ignores incidental renewal reference under a general Notices heading', () => {
  const doc = {
    extractionReliable: true, pageMappingReliable: true,
    pages: [
      { page: 2, text: '4.1. Renewal and Administrative Notice\nEach order automatically renews unless either party gives non-renewal notice at least fifteen (15) days before term end.' },
      { page: 6, text: '11. Notices and Account Administration\nThe account portal may be used for routine requests and renewal notices under Section 4.1.' }
    ]
  };
  const [result] = analyzeContractLocally(doc, [clause]);
  assert.equal(result.status, 'Deviation');
  assert.deepEqual(result.evidence.map((item) => item.page), [2]);
});

test('rejects cloud quotes that are not verbatim source text', () => {
  const doc = { pages: [{ page: 1, text: 'Exact source wording appears here.' }] };
  const cloud = [{ clauseId: clause.id, status: 'Found', evidence: [{ page: 1, quote: 'Invented wording.' }] }];
  assert.equal(validateCloudEvidence(cloud, doc, [clause]), null);
});

test('keeps unconfirmed AI clause suggestions in human review', () => {
  const local = [{ clauseId: clause.id, status: 'Missing', evidence: [], factualNote: 'No local match.', routedToQueue: true }];
  const cloud = [{ clauseId: clause.id, evidence: [{ page: 1, quote: 'Exact source wording appears here.' }] }];
  const [result] = mergeVerifiedCloudEvidence(local, cloud);
  assert.equal(result.status, 'Needs review');
  assert.equal(result.routedToQueue, true);
  assert.equal(result.evidence[0].quote, 'Exact source wording appears here.');
});
