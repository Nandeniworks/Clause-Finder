// Deterministic local clause finder & playbook comparator.
// Quotes ONLY exact verbatim substrings from parsedDoc.pages and never fabricates quotes or pages.

function isSectionBoundaryLine(line) {
  const trimmed = line.trim();
  if (!trimmed || trimmed.length > 90) return false;
  // Numbered section heading, e.g. "2. Term and Renewal", "Section 3: Confidentiality", "6.1 Liability"
  if (/^(?:section\s+)?\d+(?:\.\d+)*[.:)\-]\s+[A-Za-z]/i.test(trimmed)) {
    return true;
  }
  // Standalone uppercase heading, e.g. "SIGNATURES", "LIMITATION OF LIABILITY"
  if (/^[A-Z0-9\s&/,-]{4,70}\.?$/.test(trimmed) && /[A-Z]{3,}/.test(trimmed)) {
    return true;
  }
  return false;
}

function splitIntoExcerpts(pageText) {
  const paragraphs = pageText
    .replace(/\r\n/g, '\n')
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean);

  const blocks = [];
  for (const para of paragraphs) {
    const lines = para.split('\n');
    let current = [];
    for (const line of lines) {
      if (current.length > 0 && isSectionBoundaryLine(line)) {
        const chunk = current.join('\n').trim();
        if (chunk) blocks.push(chunk);
        current = [line];
      } else {
        current.push(line);
      }
    }
    const tail = current.join('\n').trim();
    if (tail) blocks.push(tail);
  }
  return blocks;
}

// Detect whether an excerpt begins with a section heading (e.g. "3. Confidentiality" or "LIMITATION OF LIABILITY")
function extractHeading(excerpt) {
  const firstLine = excerpt.split('\n')[0].trim();
  const numbered = firstLine.match(/^(?:section\s+)?\d+(?:\.\d+)*[.:)\-\s]+(.+)$/i);
  if (numbered && firstLine.length <= 90) {
    return numbered[1].replace(/[.:]+$/, '').trim().toLowerCase();
  }
  if (firstLine.length <= 70 && /^[A-Z0-9\s&/,-]+\.?$/.test(firstLine) && /[A-Z]{3,}/.test(firstLine)) {
    return firstLine.replace(/[.:]+$/, '').trim().toLowerCase();
  }
  return null;
}

function headingMatchesClause(heading, clauseName, keywords) {
  if (!heading) return false;
  const normalizedHeading = heading.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const normalizedName = clauseName.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  if (normalizedHeading.includes(normalizedName)) return true;

  // Match specific whole words/phrases. Substring matches made headings such as
  // "Notices" look like the Auto-Renewal clause just because its display name
  // contains "Notice"; that cross-reference is not clause evidence.
  const headingWords = new Set(normalizedHeading.split(' '));
  const genericNameWords = new Set([
    'notice', 'notices', 'general', 'provisions', 'agreement', 'terms',
    'law', 'venue', 'section', 'clause', 'other', 'administration'
  ]);
  const distinctiveNameWord = normalizedName.split(' ').some((word) => {
    if (word.length < 5 || genericNameWords.has(word)) return false;
    return headingWords.has(word) || headingWords.has(`${word}s`);
  });
  if (distinctiveNameWord) return true;

  return keywords.some((keyword) => {
    const normalizedKeyword = keyword.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    if (!normalizedKeyword) return false;
    return ` ${normalizedHeading} `.includes(` ${normalizedKeyword} `);
  });
}

const VALID_STATUSES = new Set(['Found', 'Missing', 'Deviation', 'Needs review']);

// Cloud AI may suggest locations, but its quotes and page references
// must be verified against extracted source text before they reach the UI.
export function validateCloudEvidence(results, parsedDoc, playbook) {
  if (!Array.isArray(results)) return null;
  const enabled = playbook.filter((clause) => clause.enabled);
  if (results.length !== enabled.length) return null;
  const seen = new Set();

  for (const result of results) {
    if (!result || !enabled.some((clause) => clause.id === result.clauseId)) return null;
    if (seen.has(result.clauseId) || !VALID_STATUSES.has(result.status)) return null;
    seen.add(result.clauseId);
    if (!Array.isArray(result.evidence)) return null;
    for (const evidence of result.evidence) {
      const page = parsedDoc.pages.find((p) => p.page === evidence?.page);
      if (!page || typeof evidence.quote !== 'string' || evidence.quote.length < 10) return null;
      if (!page.text.includes(evidence.quote)) return null;
    }
    if (result.status === 'Missing' && result.evidence.length) return null;
  }

  return results;
}

export function mergeVerifiedCloudEvidence(localResults, cloudResults) {
  const cloudById = new Map(cloudResults.map((result) => [result.clauseId, result]));
  return localResults.map((local) => {
    if (local.evidence.length) return local;
    const suggested = cloudById.get(local.clauseId);
    if (!suggested?.evidence?.length) return local;
    return {
      ...local,
      status: 'Needs review',
      evidence: suggested.evidence.map((evidence) => ({ ...evidence, estimatedPage: false })),
      factualNote: 'AI suggested this exact source text, but the local checker could not confirm the clause. A qualified reviewer must verify it.',
      routedToQueue: true
    };
  });
}

export function analyzeContractLocally(parsedDoc, playbook) {
  const enabledClauses = playbook.filter((c) => c.enabled);

  return enabledClauses.map((clause) => {
    const positionPrefix =
      clause.ruleSourceType === 'counsel_approved'
        ? `Counsel-approved playbook rule (${clause.sourceDocument || 'Internal standard'}${clause.jurisdiction ? ` · ${clause.jurisdiction}` : ''})`
        : 'Illustrative sample position';

    if (!parsedDoc.extractionReliable) {
      return {
        clauseId: clause.id,
        clauseName: clause.name,
        status: 'Needs review',
        evidence: [],
        factualNote:
          parsedDoc.reliabilityReason ||
          'Source text extraction was unreliable; cannot verify clause presence locally.',
        expectedSummary: clause.expectedSummary,
        positionSource: positionPrefix,
        routedToQueue: true
      };
    }

    const keywords = clause.keywords
      .map((k) => k.trim().toLowerCase())
      .filter(Boolean);
    const deviationTerms = clause.deviationTerms
      .map((d) => d.trim().toLowerCase())
      .filter(Boolean);

    const dedicatedMatches = [];
    const unisolatedMatches = [];

    for (const pageObj of parsedDoc.pages) {
      const excerpts = splitIntoExcerpts(pageObj.text);
      for (const excerpt of excerpts) {
        const lower = excerpt.toLowerCase();
        const hitKeywords = keywords.filter((kw) => lower.includes(kw));
        if (hitKeywords.length === 0) continue;

        const heading = extractHeading(excerpt);
        const isDedicatedHeading = headingMatchesClause(heading, clause.name, keywords);

        // Check whether this excerpt's heading explicitly belongs to a DIFFERENT playbook clause
        const belongsToOtherClause =
          heading &&
          !isDedicatedHeading &&
          playbook.some(
            (other) =>
              other.id !== clause.id &&
              headingMatchesClause(
                heading,
                other.name,
                other.keywords.map((k) => k.trim().toLowerCase()).filter(Boolean)
              )
          );

        if (belongsToOtherClause) {
          // Exclude incidental cross-references inside another clause's section
          continue;
        }

        const matchObj = {
          page: pageObj.page,
          estimatedPage: !parsedDoc.pageMappingReliable,
          quote: excerpt, // Exact verbatim text from source
          hitCount: hitKeywords.length,
          hitKeywords,
          heading,
          isDedicatedHeading
        };

        if (isDedicatedHeading) {
          dedicatedMatches.push(matchObj);
        } else if (!heading || hitKeywords.length >= 2) {
          // Keep strong matches under broad headings for reviewer confirmation;
          // discard single-word cross-references under unrelated headings.
          unisolatedMatches.push(matchObj);
        }
      }
    }

    dedicatedMatches.sort((a, b) => b.hitCount - a.hitCount);
    unisolatedMatches.sort((a, b) => b.hitCount - a.hitCount);

    // Prefer dedicated section matches; fall back to unisolated matches (which will be marked Needs review)
    const isolated = dedicatedMatches.length > 0;
    const selectedMatches = isolated ? dedicatedMatches : unisolatedMatches.slice(0, 1);

    if (selectedMatches.length === 0) {
      return {
        clauseId: clause.id,
        clauseName: clause.name,
        status: 'Missing',
        evidence: [],
        factualNote:
          'No dedicated clause section matched the configured playbook keywords. Routed to reviewer queue.',
        expectedSummary: clause.expectedSummary,
        positionSource: positionPrefix,
        routedToQueue: true
      };
    }

    // Check selected excerpts for configured deviation terms
    const matchedDeviations = [];
    for (const m of selectedMatches) {
      const lowerQuote = m.quote.toLowerCase();
      for (const term of deviationTerms) {
        if (lowerQuote.includes(term) && !matchedDeviations.includes(term)) {
          matchedDeviations.push(term);
        }
      }
    }

    if (matchedDeviations.length > 0) {
      return {
        clauseId: clause.id,
        clauseName: clause.name,
        status: 'Deviation',
        evidence: selectedMatches,
        factualNote: `${clause.deviationReason} Matched wording: "${matchedDeviations.join('", "')}".`,
        expectedSummary: clause.expectedSummary,
        positionSource: positionPrefix,
        routedToQueue: true
      };
    }

    if (!isolated || !parsedDoc.pageMappingReliable || selectedMatches[0].hitCount === 1) {
      const reasons = [];
      if (!isolated) {
        reasons.push('Could not isolate a dedicated section heading for this clause.');
      }
      if (!parsedDoc.pageMappingReliable) {
        reasons.push('Page number is estimated (non-PDF source).');
      }
      if (selectedMatches[0].hitCount === 1) {
        reasons.push(`Only 1 keyword matched ("${selectedMatches[0].hitKeywords[0]}").`);
      }
      return {
        clauseId: clause.id,
        clauseName: clause.name,
        status: 'Needs review',
        evidence: selectedMatches,
        factualNote: `Verbatim text found, but flagged for human check: ${reasons.join(' ')}`,
        expectedSummary: clause.expectedSummary,
        positionSource: positionPrefix,
        routedToQueue: true
      };
    }

    return {
      clauseId: clause.id,
      clauseName: clause.name,
      status: 'Found',
      evidence: selectedMatches,
      factualNote:
        'Verbatim section matches playbook keywords; no configured deviation wording detected.',
      expectedSummary: clause.expectedSummary,
      positionSource: positionPrefix,
      routedToQueue: false
    };
  });
}
