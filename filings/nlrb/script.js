(function () {
  'use strict';

  // Served by the chomp-chomp-chomp/monitor repo's GitHub Actions pipeline —
  // see docs/search-index/nlrb.json there for how this is built.
  var INDEX_URL = 'https://raw.githubusercontent.com/chomp-chomp-chomp/monitor/main/docs/search-index/nlrb.json';
  var DIGEST_URL = 'https://raw.githubusercontent.com/chomp-chomp-chomp/monitor/main/docs/digest/nlrb.json';
  var SIGNUP_URL = 'https://nlrb-signup.logjam.workers.dev/request';
  var PAGE_SIZE = 100;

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
  var dateFromFilter = document.getElementById('dateFromFilter');
  var dateToFilter = document.getElementById('dateToFilter');
  var regionFilter = document.getElementById('regionFilter');
  var stateFilter = document.getElementById('stateFilter');
  var metaText = document.getElementById('metaText');
  var digestText = document.getElementById('digestText');
  var resultsSummary = document.getElementById('resultsSummary');
  var tbody = document.getElementById('filingsTbody');
  var copyBtn = document.getElementById('copySearchBtn');
  var exportCsvBtn = document.getElementById('exportCsvBtn');
  var prevPageBtn = document.getElementById('prevPageBtn');
  var nextPageBtn = document.getElementById('nextPageBtn');
  var pageIndicator = document.getElementById('pageIndicator');
  var openSignupBtn = document.getElementById('openSignupBtn');
  var closeSignupBtn = document.getElementById('closeSignupBtn');
  var signupOverlay = document.getElementById('signupOverlay');
  var signupForm = document.getElementById('signupForm');
  var signupName = document.getElementById('signupName');
  var signupEmail = document.getElementById('signupEmail');
  var signupStatus = document.getElementById('signupStatus');
  var signupSubmitBtn = document.getElementById('signupSubmitBtn');
  var sortableHeaders = document.querySelectorAll('th.sortable');

  var allRecords = [];
  var currentMatches = [];
  var currentPage = 1;
  var sortKey = 'dateFiled';
  var sortDir = 'desc';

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

  // "MM/DD/YYYY" -> sortable/comparable timestamp. Returns -Infinity for
  // anything unparseable so it sorts last, not first, in descending order.
  function parseDateFiled(value) {
    if (!value) return -Infinity;
    var parts = value.split('/');
    if (parts.length !== 3) return -Infinity;
    var t = new Date(Number(parts[2]), Number(parts[0]) - 1, Number(parts[1])).getTime();
    return isNaN(t) ? -Infinity : t;
  }

  function parseArchivedAt(value) {
    if (!value) return -Infinity;
    var t = new Date(value).getTime();
    return isNaN(t) ? -Infinity : t;
  }

  function stateOf(location) {
    if (!location) return '';
    var m = location.match(/,\s*([A-Z]{2})\s*$/);
    return m ? m[1] : '';
  }

  function sortValue(r, key) {
    return key === 'archivedAt' ? parseArchivedAt(r.archivedAt) : parseDateFiled(r.dateFiled);
  }

  function updateSortArrows() {
    sortableHeaders.forEach(function (th) {
      var arrow = th.querySelector('.sort-arrow');
      if (th.getAttribute('data-sort-key') === sortKey) {
        arrow.textContent = sortDir === 'desc' ? '\u25bc' : '\u25b2';
      } else {
        arrow.textContent = '';
      }
    });
  }

  function render() {
    var query = searchInput.value.trim().toLowerCase();
    var typeFilter = caseTypeFilter.value;
    var region = regionFilter.value;
    var state = stateFilter.value;
    var dateFrom = dateFromFilter.value ? new Date(dateFromFilter.value + 'T00:00:00').getTime() : null;
    var dateTo = dateToFilter.value ? new Date(dateToFilter.value + 'T23:59:59').getTime() : null;

    var matches = allRecords;
    if (typeFilter) {
      matches = matches.filter(function (r) { return r.caseType === typeFilter; });
    }
    if (region) {
      matches = matches.filter(function (r) { return r.region === region; });
    }
    if (state) {
      matches = matches.filter(function (r) { return stateOf(r.location) === state; });
    }
    if (dateFrom != null || dateTo != null) {
      matches = matches.filter(function (r) {
        var t = parseDateFiled(r.dateFiled);
        if (t === -Infinity) return false;
        if (dateFrom != null && t < dateFrom) return false;
        if (dateTo != null && t > dateTo) return false;
        return true;
      });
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

    matches = matches.slice().sort(function (a, b) {
      var diff = sortValue(a, sortKey) - sortValue(b, sortKey);
      return sortDir === 'desc' ? -diff : diff;
    });

    currentMatches = matches;
    var pageCount = Math.max(1, Math.ceil(matches.length / PAGE_SIZE));
    if (currentPage > pageCount) currentPage = pageCount;
    var start = (currentPage - 1) * PAGE_SIZE;
    var shown = matches.slice(start, start + PAGE_SIZE);

    var isFiltering = Boolean(query || typeFilter || region || state || dateFrom != null || dateTo != null);
    resultsSummary.textContent = matches.length.toLocaleString() + ' match' + (matches.length === 1 ? '' : 'es') +
      (isFiltering ? '' : ' of ' + allRecords.length.toLocaleString() + ' tracked') + '.';
    pageIndicator.textContent = 'Page ' + currentPage + ' of ' + pageCount;
    prevPageBtn.disabled = currentPage <= 1;
    nextPageBtn.disabled = currentPage >= pageCount;
    exportCsvBtn.disabled = matches.length === 0;

    copyBtn.style.display = query ? 'inline-block' : 'none';
    updateSortArrows();

    if (shown.length === 0) {
      tbody.innerHTML = '<tr><td colspan="8" class="text-muted">No matches.</td></tr>';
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
        '<td>' + escapeHtml(formatEastern(r.archivedAt, { month: '2-digit', day: '2-digit', year: 'numeric' })) + '</td>' +
        '</tr>';
    }).join('');
  }

  function csvField(value) {
    var s = String(value == null ? '' : value);
    if (/[",\n]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
    return s;
  }

  function exportCsv() {
    var header = ['Case Name', 'Case Number', 'Date Filed', 'Case Type', 'Status When Captured', 'Location', 'Region', 'Date Picked Up', 'URL'];
    var rows = currentMatches.map(function (r) {
      return [r.caseName, r.caseNumber, r.dateFiled, r.caseType, r.status, r.location, r.region, r.archivedAt, r.url]
        .map(csvField).join(',');
    });
    var csv = header.map(csvField).join(',') + '\n' + rows.join('\n') + '\n';
    var blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'nlrb-filings-' + new Date().toISOString().slice(0, 10) + '.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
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

    var html = '<strong>' + escapeHtml(start) + '\u2013' + escapeHtml(end) + ':</strong> ' +
      total.toLocaleString() + ' filing' + (total === 1 ? '' : 's') + ' picked up';
    html += breakdown.length ? ' — ' + breakdown.join(', ') + '.' : '.';

    digestText.innerHTML = html;
  }

  var debounceTimer;
  function scheduleRender() {
    currentPage = 1;
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(render, 120);
  }
  function resetAndRender() {
    currentPage = 1;
    render();
  }

  searchInput.addEventListener('input', scheduleRender);
  [caseTypeFilter, dateFromFilter, dateToFilter, regionFilter, stateFilter].forEach(function (el) {
    el.addEventListener('change', resetAndRender);
  });

  sortableHeaders.forEach(function (th) {
    th.addEventListener('click', function () {
      var key = th.getAttribute('data-sort-key');
      if (sortKey === key) {
        sortDir = sortDir === 'desc' ? 'asc' : 'desc';
      } else {
        sortKey = key;
        sortDir = 'desc';
      }
      currentPage = 1;
      render();
    });
  });

  prevPageBtn.addEventListener('click', function () {
    if (currentPage > 1) { currentPage -= 1; render(); }
  });
  nextPageBtn.addEventListener('click', function () {
    currentPage += 1;
    render();
  });

  exportCsvBtn.addEventListener('click', exportCsv);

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

  function openSignup() {
    signupOverlay.hidden = false;
    document.body.style.overflow = 'hidden';
    signupName.focus();
  }

  function closeSignup() {
    signupOverlay.hidden = true;
    document.body.style.overflow = '';
    openSignupBtn.focus();
  }

  openSignupBtn.addEventListener('click', openSignup);
  closeSignupBtn.addEventListener('click', closeSignup);
  signupOverlay.addEventListener('click', function (e) {
    if (e.target === signupOverlay) closeSignup();
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && !signupOverlay.hidden) closeSignup();
  });

  signupForm.addEventListener('submit', function (e) {
    e.preventDefault();
    signupStatus.textContent = 'Sending\u2026';
    signupSubmitBtn.disabled = true;
    fetch(SIGNUP_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: signupName.value.trim(), email: signupEmail.value.trim() }),
    })
      .then(function (res) {
        if (!res.ok) return res.json().then(function (body) { throw new Error((body && body.error) || ('HTTP ' + res.status)); });
        signupStatus.textContent = 'Request sent \u2014 we\u2019ll be in touch.';
        signupForm.reset();
        signupSubmitBtn.disabled = false;
        setTimeout(closeSignup, 1800);
      })
      .catch(function (err) {
        signupStatus.textContent = 'Something went wrong: ' + err.message + '. Please try again.';
        signupSubmitBtn.disabled = false;
      });
  });

  fetch(DIGEST_URL)
    .then(function (res) {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.json();
    })
    .then(renderDigest)
    .catch(function (err) {
      digestText.textContent = 'This digest is temporarily unavailable.';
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

      var regions = Array.from(
        new Set(allRecords.map(function (r) { return r.region; }).filter(Boolean))
      ).sort();
      regions.forEach(function (r) {
        var opt = document.createElement('option');
        opt.value = r;
        opt.textContent = r;
        regionFilter.appendChild(opt);
      });

      var states = Array.from(
        new Set(allRecords.map(function (r) { return stateOf(r.location); }).filter(Boolean))
      ).sort();
      states.forEach(function (s) {
        var opt = document.createElement('option');
        opt.value = s;
        opt.textContent = s;
        stateFilter.appendChild(opt);
      });

      var earliest = data.earliestArchivedDate
        ? formatEastern(data.earliestArchivedDate + 'T12:00:00Z', { year: 'numeric', month: 'long', day: 'numeric' })
        : null;
      var lastCheck = formatEastern(data.lastSuccessfulCheckAt, { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' });
      var generated = formatEastern(data.generatedAt, { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' });

      metaText.innerHTML = 'Tracking <strong>' + (data.recordCount || 0).toLocaleString() + '</strong> filings' +
        (earliest
          ? ' since <strong>' + escapeHtml(earliest) + '</strong>. Earlier cases aren\u2019t in this collection — use the NLRB case search link below for older or additional coverage.'
          : '.') +
        (lastCheck ? ' Last successful NLRB check: ' + escapeHtml(lastCheck) + '.' : '') +
        (generated ? ' This data file was generated ' + escapeHtml(generated) + '.' : '');

      render();
    })
    .catch(function (err) {
      metaText.textContent = 'Filings data is temporarily unavailable. Please try again later, or search NLRB directly using the link below.';
      resultsSummary.textContent = '';
      console.error('NLRB filings index fetch failed:', err);
    });
})();
