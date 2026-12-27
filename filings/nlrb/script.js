(function () {
  'use strict';

  // Served by the chomp-chomp-chomp/monitor repo's GitHub Actions pipeline —
  // see docs/search-index/nlrb.json there for how this is built.
  var INDEX_URL = 'https://raw.githubusercontent.com/chomp-chomp-chomp/monitor/main/docs/search-index/nlrb.json';
  var DIGEST_URL = 'https://raw.githubusercontent.com/chomp-chomp-chomp/monitor/main/docs/digest/nlrb.json';
  var MAX_RESULTS = 100;
  var DEFAULT_SHOWN = 50;

  // Only well-established NLRB case-type codes; left out if we're not
  // confident of the definition rather than guess and risk being wrong.
  var CASE_TYPE_SHORT = {
    CA: 'Unfair labor practice charge against an employer',
    CB: 'Unfair labor practice charge against a union',
    RC: 'Petition for certification of representative',
    RD: 'Petition for decertification of representative',
    RM: 'Petition filed by an employer for an election',
    UD: 'Union-shop deauthorization petition',
    UC: 'Unit clarification petition',
    AC: 'Amendment of certification petition',
  };

  var searchInput = document.getElementById('searchInput');
  var caseTypeFilter = document.getElementById('caseTypeFilter');
  var metaText = document.getElementById('metaText');
  var digestText = document.getElementById('digestText');
  var resultsSummary = document.getElementById('resultsSummary');
  var tbody = document.getElementById('filingsTbody');
  var copyBtn = document.getElementById('copySearchBtn');

  var allRecords = [];

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function formatEastern(iso, opts) {
    if (!iso) return '';
    try {
      return new Intl.DateTimeFormat('en-US', Object.assign({ timeZone: 'America/New_York' }, opts)).format(new Date(iso));
    } catch (e) {
      return iso;
    }
  }

  function render() {
    var query = searchInput.value.trim().toLowerCase();
    var typeFilter = caseTypeFilter.value;

    var matches = allRecords;
    if (typeFilter) {
      matches = matches.filter(function (r) { return r.caseType === typeFilter; });
    }
    if (query) {
      matches = matches.filter(function (r) {
        return (
          (r.caseName && r.caseName.toLowerCase().indexOf(query) !== -1) ||
          (r.caseNumber && r.caseNumber.toLowerCase().indexOf(query) !== -1) ||
          (r.location && r.location.toLowerCase().indexOf(query) !== -1) ||
          (r.region && r.region.toLowerCase().indexOf(query) !== -1)
        );
      });
    }

    var isFiltering = Boolean(query || typeFilter);
    var limit = isFiltering ? MAX_RESULTS : DEFAULT_SHOWN;
    var shown = matches.slice(0, limit);

    if (!isFiltering) {
      resultsSummary.textContent = 'Showing the ' + shown.length + ' most recently filed cases of ' +
        allRecords.length.toLocaleString() + ' tracked.';
    } else if (matches.length > shown.length) {
      resultsSummary.textContent = 'Showing ' + shown.length + ' of ' + matches.length.toLocaleString() +
        ' matches — refine your search to narrow further.';
    } else {
      resultsSummary.textContent = matches.length.toLocaleString() + ' match' + (matches.length === 1 ? '' : 'es') + '.';
    }

    copyBtn.style.display = query ? 'inline-block' : 'none';

    if (shown.length === 0) {
      tbody.innerHTML = '<tr><td colspan="7" class="text-muted">No matches.</td></tr>';
      return;
    }

    tbody.innerHTML = shown.map(function (r) {
      var typeTitle = CASE_TYPE_SHORT[r.caseType] || '';
      return '<tr>' +
        '<td>' + escapeHtml(r.caseName) + '</td>' +
        '<td><a href="' + escapeHtml(r.url) + '" target="_blank" rel="noopener">' + escapeHtml(r.caseNumber) + '</a></td>' +
        '<td>' + escapeHtml(r.dateFiled) + '</td>' +
        '<td' + (typeTitle ? ' title="' + escapeHtml(typeTitle) + '"' : '') + '>' + escapeHtml(r.caseType) + '</td>' +
        '<td>' + escapeHtml(r.status) + '</td>' +
        '<td>' + escapeHtml(r.location) + '</td>' +
        '<td>' + escapeHtml(r.region) + '</td>' +
        '</tr>';
    }).join('');
  }

  // Short, pluralization-safe phrasing for the digest summary (the fuller
  // CASE_TYPE_SHORT descriptions above read awkwardly at arbitrary counts).
  var CASE_TYPE_PLURAL = {
    CA: 'employer unfair labor practice charges',
    CB: 'union unfair labor practice charges',
    RC: 'certification petitions',
    RD: 'decertification petitions',
    RM: 'employer election petitions',
    UD: 'deauthorization petitions',
    UC: 'unit clarification petitions',
    AC: 'certification amendment petitions',
  };

  function renderDigest(data) {
    var start = formatEastern(data.periodStart, { month: 'short', day: 'numeric' });
    var end = formatEastern(data.periodEnd, { month: 'short', day: 'numeric', year: 'numeric' });
    var total = data.totalCount || 0;

    var breakdown = Object.keys(data.byCaseType || {})
      .sort(function (a, b) { return data.byCaseType[b] - data.byCaseType[a]; })
      .map(function (t) {
        var label = CASE_TYPE_PLURAL[t];
        var text = data.byCaseType[t].toLocaleString() + ' ' + (label || t) + (label ? ' (' + t + ')' : '');
        return escapeHtml(text);
      });

    var html = '<strong>This week (' + escapeHtml(start) + '\u2013' + escapeHtml(end) + '):</strong> ' +
      total.toLocaleString() + ' new filing' + (total === 1 ? '' : 's');
    html += breakdown.length ? ' — ' + breakdown.join(', ') + '.' : '.';

    digestText.innerHTML = html;
  }

  var debounceTimer;
  function scheduleRender() {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(render, 120);
  }

  searchInput.addEventListener('input', scheduleRender);
  caseTypeFilter.addEventListener('change', render);

  copyBtn.addEventListener('click', function () {
    var text = searchInput.value.trim();
    if (!text || !navigator.clipboard) return;
    navigator.clipboard.writeText(text).then(function () {
      var original = copyBtn.textContent;
      copyBtn.textContent = 'Copied!';
      setTimeout(function () { copyBtn.textContent = original; }, 1500);
    }).catch(function () {
      // Clipboard API unavailable/blocked — user can still select the text manually.
    });
  });

  fetch(DIGEST_URL)
    .then(function (res) {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.json();
    })
    .then(renderDigest)
    .catch(function (err) {
      digestText.textContent = 'This week\u2019s digest is temporarily unavailable.';
      console.error('NLRB digest fetch failed:', err);
    });

  fetch(INDEX_URL)
    .then(function (res) {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.json();
    })
    .then(function (data) {
      allRecords = data.records || [];

      var types = Array.from(
        new Set(allRecords.map(function (r) { return r.caseType; }).filter(Boolean))
      ).sort();
      types.forEach(function (t) {
        var opt = document.createElement('option');
        opt.value = t;
        opt.textContent = CASE_TYPE_SHORT[t] ? t + ' — ' + CASE_TYPE_SHORT[t] : t;
        caseTypeFilter.appendChild(opt);
      });

      var earliest = data.earliestArchivedDate
        ? formatEastern(data.earliestArchivedDate + 'T12:00:00Z', { year: 'numeric', month: 'long', day: 'numeric' })
        : null;
      var updated = formatEastern(data.generatedAt, { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' });

      metaText.innerHTML = 'Tracking <strong>' + (data.recordCount || 0).toLocaleString() + '</strong> filings' +
        (earliest
          ? ' since <strong>' + escapeHtml(earliest) + '</strong>. Earlier cases aren\u2019t in this collection — use the NLRB case search link below for older or additional coverage.'
          : '.') +
        (updated ? ' Last updated ' + escapeHtml(updated) + '.' : '');

      render();
    })
    .catch(function (err) {
      metaText.textContent = 'Filings data is temporarily unavailable. Please try again later, or search NLRB directly using the link below.';
      resultsSummary.textContent = '';
      console.error('NLRB filings index fetch failed:', err);
    });
})();
