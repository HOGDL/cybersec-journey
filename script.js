(() => {
  'use strict';

  const STORAGE_KEYS = {
    DRAFT: 'hlc_data_draft_v1',
    DIRTY: 'hlc_dirty_v1',
    GITHUB: 'hlc_github_config_v1',
    ACTIVE_TAB: 'hlc_active_tab_v1'
  };

  const FALLBACK_DATA = {
    meta: {
      version: '1.0.0',
      operator: 'Hogdel',
      role: 'SOC Analyst — Tier 1',
      lastUpdated: new Date().toISOString()
    },
    studyLogs: [],
    roadmap: [
      {
        id: 'track-networking',
        title: 'Networking & Traffic Analysis',
        description: 'Core protocols, packet capture dissection, and network security monitoring (NSM).',
        topics: [
          { id: 'topic-tcpip', title: 'TCP/IP', status: 'Not Started', resourceUrl: '', notes: '' },
          { id: 'topic-osi', title: 'OSI Model', status: 'Not Started', resourceUrl: '', notes: '' },
          { id: 'topic-dns-http', title: 'DNS/HTTP', status: 'Not Started', resourceUrl: '', notes: '' },
          { id: 'topic-wireshark', title: 'Wireshark', status: 'Not Started', resourceUrl: '', notes: '' },
          { id: 'topic-zeek-suricata', title: 'Zeek/Suricata', status: 'Not Started', resourceUrl: '', notes: '' }
        ]
      }
    ],
    labs: [],
    playlists: [],
    notes: []
  };

  let appData = structuredClone(FALLBACK_DATA);
  let isDirty = false;
  let collapsedTracks = new Set();
  let pendingDeleteFn = null;

  // ---------- Utility Helpers ----------
  function $(id) {
    return document.getElementById(id);
  }

  function uid(prefix = 'id') {
    return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function safeUrl(url) {
    if (!url || typeof url !== 'string') return '';
    const trimmed = url.trim();
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return parsed.href;
      }
    } catch {
      return '';
    }
    return '';
  }

  function toLocalDateStr(date = new Date()) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function parseLocalDate(dateStr) {
    const [y, m, d] = dateStr.split('-').map(Number);
    return new Date(y, m - 1, d);
  }

  function formatDisplayDate(dateStr) {
    if (!dateStr) return 'N/A';
    const dt = parseLocalDate(dateStr);
    if (Number.isNaN(dt.getTime())) return dateStr;
    return dt.toLocaleDateString('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    });
  }

  function showToast(message, type = 'info') {
    const container = $('toast-container');
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    const icon = type === 'success' ? '✓' : type === 'error' ? '!' : 'ℹ';
    toast.innerHTML = `<span class="mono" style="font-weight:700">${icon}</span><span>${escapeHtml(message)}</span>`;
    container.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateY(8px)';
      toast.style.transition = 'all 0.2s ease';
      setTimeout(() => toast.remove(), 220);
    }, 3400);
  }

  // ---------- Persistence & Startup ----------
  function setSyncPill(state, text) {
    const pill = $('sync-status-pill');
    const label = $('sync-status-text');
    pill.className = `sync-pill ${state}`;
    label.textContent = text;
  }

  function saveLocalDraft(markDirty = true) {
    appData.meta = appData.meta || {};
    appData.meta.operator = 'Hogdel';
    appData.meta.role = 'SOC Analyst — Tier 1';
    appData.meta.lastUpdated = new Date().toISOString();
    try {
      localStorage.setItem(STORAGE_KEYS.DRAFT, JSON.stringify(appData));
      if (markDirty) {
        isDirty = true;
        localStorage.setItem(STORAGE_KEYS.DIRTY, 'true');
        setSyncPill('dirty', 'Unsaved local changes');
      }
    } catch (err) {
      console.error('LocalStorage save failed:', err);
    }
  }

  function normalizeData(raw) {
    const data = raw && typeof raw === 'object' ? raw : {};
    return {
      meta: {
        version: data.meta?.version || '1.0.0',
        operator: data.meta?.operator || 'Hogdel',
        role: data.meta?.role || 'SOC Analyst — Tier 1',
        lastUpdated: data.meta?.lastUpdated || new Date().toISOString()
      },
      studyLogs: Array.isArray(data.studyLogs) ? data.studyLogs : [],
      roadmap: Array.isArray(data.roadmap) ? data.roadmap : [],
      labs: Array.isArray(data.labs) ? data.labs : [],
      playlists: Array.isArray(data.playlists) ? data.playlists : [],
      notes: Array.isArray(data.notes) ? data.notes : []
    };
  }

  async function loadInitialData() {
    const dirtyFlag = localStorage.getItem(STORAGE_KEYS.DIRTY) === 'true';
    const localDraftRaw = localStorage.getItem(STORAGE_KEYS.DRAFT);

    if (dirtyFlag && localDraftRaw) {
      try {
        appData = normalizeData(JSON.parse(localDraftRaw));
        isDirty = true;
        setSyncPill('dirty', 'Unsaved local changes');
        renderAll();
        return;
      } catch {
        // Fall through to fetch data.json
      }
    }

    try {
      const response = await fetch(`./data.json?t=${Date.now()}`, { cache: 'no-store' });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const json = await response.json();
      appData = normalizeData(json);
      isDirty = false;
      localStorage.setItem(STORAGE_KEYS.DRAFT, JSON.stringify(appData));
      localStorage.setItem(STORAGE_KEYS.DIRTY, 'false');
      setSyncPill('synced', 'Loaded data.json');
    } catch (err) {
      if (localDraftRaw) {
        try {
          appData = normalizeData(JSON.parse(localDraftRaw));
          setSyncPill('dirty', 'Offline local cache');
          showToast('Loaded cached local progress (data.json unavailable over current origin).', 'info');
        } catch {
          appData = structuredClone(FALLBACK_DATA);
          setSyncPill('error', 'Using starter fallback');
        }
      } else {
        appData = structuredClone(FALLBACK_DATA);
        setSyncPill('error', 'Starter fallback mode');
        showToast('Could not fetch data.json. Serve via HTTP or GitHub Pages for auto-loading.', 'info');
      }
    }

    renderAll();
  }

  // ---------- Streak & Metrics ----------
  function computeStreaks(studyLogs) {
    const uniqueDates = Array.from(new Set(studyLogs.map((l) => l.date).filter(Boolean))).sort();
    const dateSet = new Set(uniqueDates);

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayStr = toLocalDateStr(today);

    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);
    const yesterdayStr = toLocalDateStr(yesterday);

    const loggedToday = dateSet.has(todayStr);

    let currentStreak = 0;
    let cursor = null;
    if (loggedToday) {
      cursor = new Date(today);
    } else if (dateSet.has(yesterdayStr)) {
      cursor = new Date(yesterday);
    }

    while (cursor) {
      const key = toLocalDateStr(cursor);
      if (dateSet.has(key)) {
        currentStreak += 1;
        cursor.setDate(cursor.getDate() - 1);
      } else {
        break;
      }
    }

    let bestStreak = 0;
    let run = 0;
    let prevDate = null;

    for (const dStr of uniqueDates) {
      const curDate = parseLocalDate(dStr);
      if (prevDate) {
        const diffDays = Math.round((curDate - prevDate) / 86400000);
        run = diffDays === 1 ? run + 1 : 1;
      } else {
        run = 1;
      }
      if (run > bestStreak) bestStreak = run;
      prevDate = curDate;
    }

    return {
      currentStreak,
      bestStreak,
      loggedToday,
      uniqueDaysCount: uniqueDates.length
    };
  }

  function renderMetrics() {
    const { currentStreak, bestStreak, loggedToday, uniqueDaysCount } = computeStreaks(appData.studyLogs);

    $('metric-streak').textContent = String(currentStreak);
    $('metric-best-streak').textContent = String(bestStreak);

    const todayPill = $('streak-today-pill');
    const subtext = $('streak-subtext');
    if (loggedToday) {
      todayPill.className = 'today-pill logged';
      todayPill.textContent = 'Today: Logged';
      subtext.textContent = currentStreak > 1
        ? `Momentum locked — ${currentStreak} consecutive days active`
        : 'Great start — today is logged on the board';
    } else {
      todayPill.className = 'today-pill pending';
      todayPill.textContent = 'Today: Pending';
      subtext.textContent = currentStreak > 0
        ? "Log today's study to extend your active streak"
        : 'Log a session today to ignite a new streak';
    }

    // Roadmap completion
    let totalTopics = 0;
    let completedTopics = 0;
    for (const track of appData.roadmap) {
      const topics = track.topics || [];
      totalTopics += topics.length;
      completedTopics += topics.filter((t) => t.status === 'Completed').length;
    }
    const roadmapPct = totalTopics ? Math.round((completedTopics / totalTopics) * 100) : 0;
    $('metric-roadmap-pct').textContent = `${roadmapPct}%`;
    $('metric-roadmap-bar').style.width = `${roadmapPct}%`;
    $('metric-roadmap-sub').textContent = `${completedTopics} / ${totalTopics} topics completed`;

    // Labs
    const labsCount = appData.labs.length;
    $('metric-labs-count').textContent = String(labsCount);
    const platformCounts = appData.labs.reduce((acc, lab) => {
      acc[lab.platform] = (acc[lab.platform] || 0) + 1;
      return acc;
    }, {});
    const platformSummary = Object.entries(platformCounts)
      .map(([k, v]) => `${k}: ${v}`)
      .join(' · ');
    $('metric-labs-sub').textContent = platformSummary || 'THM · LetsDefend · CD · BTLO';

    // Playlists
    const activePlaylists = appData.playlists.filter((p) => p.status === 'Watching').length;
    const totalWatched = appData.playlists.reduce((s, p) => s + (Number(p.watched) || 0), 0);
    const totalVideos = appData.playlists.reduce((s, p) => s + (Number(p.total) || 0), 0);
    $('metric-playlists-count').textContent = String(activePlaylists);
    $('metric-playlists-sub').textContent = `${appData.playlists.length} saved · ${totalWatched}/${totalVideos} modules`;

    // Study days
    $('metric-study-days').textContent = String(uniqueDaysCount);
    const totalMinutes = appData.studyLogs.reduce((s, l) => s + (Number(l.durationMinutes) || 0), 0);
    const totalHours = (totalMinutes / 60).toFixed(1);
    $('metric-study-sub').textContent = `${appData.studyLogs.length} sessions · ${totalHours}h logged`;

    // Tab counts
    $('tab-count-roadmap').textContent = String(totalTopics);
    $('tab-count-labs').textContent = String(labsCount);
    $('tab-count-playlists').textContent = String(appData.playlists.length);
    $('tab-count-notes').textContent = String(appData.notes.length);
  }

  // ---------- 365-Day Heatmap ----------
  function renderHeatmap() {
    const grid = $('heatmap-grid');
    const monthsRow = $('heatmap-months');
    grid.innerHTML = '';
    monthsRow.innerHTML = '';

    const logsByDate = new Map();
    for (const log of appData.studyLogs) {
      if (!log.date) continue;
      if (!logsByDate.has(log.date)) logsByDate.set(log.date, []);
      logsByDate.get(log.date).push(log);
    }

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayStr = toLocalDateStr(today);

    const startWindow = new Date(today);
    startWindow.setDate(startWindow.getDate() - 364);

    // Align grid start to Sunday of startWindow's week
    const gridStart = new Date(startWindow);
    gridStart.setDate(gridStart.getDate() - gridStart.getDay());

    // Align grid end to Saturday of today's week
    const gridEnd = new Date(today);
    gridEnd.setDate(gridEnd.getDate() + (6 - gridEnd.getDay()));

    const totalDaysSpan = Math.round((gridEnd - gridStart) / 86400000) + 1;
    const totalWeeks = Math.ceil(totalDaysSpan / 7);

    let sessionsInWindow = 0;
    const monthLabelsByWeek = new Map();
    let lastMonth = -1;

    for (let i = 0; i < totalDaysSpan; i++) {
      const cellDate = new Date(gridStart);
      cellDate.setDate(gridStart.getDate() + i);
      const weekIndex = Math.floor(i / 7);
      const dateStr = toLocalDateStr(cellDate);
      const inWindow = cellDate >= startWindow && cellDate <= today;

      if (inWindow && cellDate.getDay() === 0 && cellDate.getMonth() !== lastMonth) {
        monthLabelsByWeek.set(
          weekIndex,
          cellDate.toLocaleDateString('en-US', { month: 'short' })
        );
        lastMonth = cellDate.getMonth();
      } else if (inWindow && i === 0) {
        monthLabelsByWeek.set(
          weekIndex,
          cellDate.toLocaleDateString('en-US', { month: 'short' })
        );
        lastMonth = cellDate.getMonth();
      }

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'heat-cell level-0';

      if (!inWindow) {
        btn.classList.add('outside');
        btn.tabIndex = -1;
        btn.setAttribute('aria-hidden', 'true');
      } else {
        const dayLogs = logsByDate.get(dateStr) || [];
        sessionsInWindow += dayLogs.length;

        let level = 0;
        if (dayLogs.length > 0) {
          const totalScore = dayLogs.reduce((sum, item) => sum + (Number(item.intensity) || 1), 0);
          level = Math.min(4, Math.max(1, totalScore));
        }

        btn.className = `heat-cell level-${level}`;
        if (dateStr === todayStr) btn.classList.add('today-ring');

        btn.dataset.date = dateStr;
        btn.setAttribute(
          'aria-label',
          `${formatDisplayDate(dateStr)}: ${dayLogs.length} study session(s)`
        );

        btn.addEventListener('mouseenter', (e) => showHeatmapTooltip(e.currentTarget, dateStr, dayLogs));
        btn.addEventListener('focus', (e) => showHeatmapTooltip(e.currentTarget, dateStr, dayLogs));
        btn.addEventListener('mouseleave', hideHeatmapTooltip);
        btn.addEventListener('blur', hideHeatmapTooltip);
        btn.addEventListener('click', () => openStudyModal(dateStr));
      }

      grid.appendChild(btn);
    }

    // Build month labels aligned to columns
    monthsRow.style.gridTemplateColumns = `repeat(${totalWeeks}, minmax(9px, 1fr))`;
    for (let w = 0; w < totalWeeks; w++) {
      const span = document.createElement('span');
      span.textContent = monthLabelsByWeek.get(w) || '';
      monthsRow.appendChild(span);
    }

    $('heatmap-total-badge').textContent = `${sessionsInWindow} session${sessionsInWindow === 1 ? '' : 's'} (365d)`;

    // Update latest study strip
    const sortedLogs = [...appData.studyLogs].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    if (sortedLogs.length > 0) {
      const latest = sortedLogs[0];
      $('latest-log-text').textContent = `${latest.date} — ${latest.summary}`;
    } else {
      $('latest-log-text').textContent = 'No study sessions logged yet.';
    }
  }

  function showHeatmapTooltip(targetEl, dateStr, dayLogs) {
    const tt = $('heatmap-tooltip');
    const dateLabel = formatDisplayDate(dateStr);

    if (!dayLogs || dayLogs.length === 0) {
      tt.innerHTML = `
        <div class="tt-date">${escapeHtml(dateLabel)}</div>
        <div class="tt-summary">No study logged — click to add session</div>
      `;
    } else {
      const totalMins = dayLogs.reduce((s, l) => s + (Number(l.durationMinutes) || 0), 0);
      const summaries = dayLogs
        .map((l) => `• ${escapeHtml(l.summary)}`)
        .join('<br>');
      tt.innerHTML = `
        <div class="tt-date">${escapeHtml(dateLabel)} · ${dayLogs.length} log${dayLogs.length > 1 ? 's' : ''} (${totalMins}m)</div>
        <div class="tt-summary">${summaries}</div>
      `;
    }

    tt.hidden = false;
    const rect = targetEl.getBoundingClientRect();
    const ttRect = tt.getBoundingClientRect();

    let left = rect.left + rect.width / 2 - ttRect.width / 2;
    let top = rect.top - ttRect.height - 10;

    if (left < 10) left = 10;
    if (left + ttRect.width > window.innerWidth - 10) {
      left = window.innerWidth - ttRect.width - 10;
    }
    if (top < 10) {
      top = rect.bottom + 10;
    }

    tt.style.left = `${left}px`;
    tt.style.top = `${top}px`;
  }

  function hideHeatmapTooltip() {
    $('heatmap-tooltip').hidden = true;
  }

  // ---------- Tab 1: Roadmap ----------
  function statusToClass(status) {
    switch (status) {
      case 'Completed': return 'status-completed';
      case 'In Progress': return 'status-in-progress';
      case 'Planned Next': return 'status-planned-next';
      default: return 'status-not-started';
    }
  }

  function renderRoadmap() {
    const container = $('roadmap-container');
    const query = $('roadmap-search').value.trim().toLowerCase();
    const statusFilter = $('roadmap-status-filter').value;

    container.innerHTML = '';
    let renderedAny = false;

    for (const track of appData.roadmap) {
      const allTopics = track.topics || [];
      const filteredTopics = allTopics.filter((topic) => {
        const matchesStatus = statusFilter === 'All' || topic.status === statusFilter;
        const matchesQuery =
          !query ||
          track.title.toLowerCase().includes(query) ||
          topic.title.toLowerCase().includes(query) ||
          (topic.notes || '').toLowerCase().includes(query);
        return matchesStatus && matchesQuery;
      });

      if ((query || statusFilter !== 'All') && filteredTopics.length === 0) {
        continue;
      }

      renderedAny = true;
      const doneCount = allTopics.filter((t) => t.status === 'Completed').length;
      const pct = allTopics.length ? Math.round((doneCount / allTopics.length) * 100) : 0;
      const isCollapsed = collapsedTracks.has(track.id) && !query;

      const trackEl = document.createElement('article');
      trackEl.className = `track-card${isCollapsed ? ' collapsed' : ''}`;

      const headerEl = document.createElement('div');
      headerEl.className = 'track-header';
      headerEl.innerHTML = `
        <div class="track-header-left">
          <svg class="track-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
          <div>
            <h3 class="track-title">${escapeHtml(track.title)}</h3>
            ${track.description ? `<p class="track-desc">${escapeHtml(track.description)}</p>` : ''}
          </div>
        </div>
        <div class="track-header-right">
          <div class="track-progress-wrap">
            <div class="track-mini-bar"><div class="track-mini-fill" style="width:${pct}%"></div></div>
            <span class="track-ratio mono">${doneCount}/${allTopics.length} (${pct}%)</span>
          </div>
          <button type="button" class="btn btn-ghost btn-sm btn-track-add" title="Add topic to this track">+ Topic</button>
        </div>
      `;

      headerEl.addEventListener('click', (e) => {
        if (e.target.closest('.btn-track-add')) {
          openTopicModal(null, track.id);
          return;
        }
        if (collapsedTracks.has(track.id)) {
          collapsedTracks.delete(track.id);
          trackEl.classList.remove('collapsed');
        } else {
          collapsedTracks.add(track.id);
          trackEl.classList.add('collapsed');
        }
        updateCollapseAllButton();
      });

      const topicsWrap = document.createElement('div');
      topicsWrap.className = 'track-topics';

      if (filteredTopics.length === 0) {
        topicsWrap.innerHTML = `<div class="empty-state"><p>No topics in this track yet.</p></div>`;
      } else {
        for (const topic of filteredTopics) {
          const row = document.createElement('div');
          row.className = 'topic-row';
          const urlHref = safeUrl(topic.resourceUrl);

          row.innerHTML = `
            <div class="topic-info">
              <div class="topic-title-line">
                <span class="topic-title">${escapeHtml(topic.title)}</span>
                ${urlHref ? `<a href="${escapeHtml(urlHref)}" target="_blank" rel="noopener noreferrer" class="resource-link">Resource ↗</a>` : ''}
              </div>
              ${topic.notes ? `<p class="topic-notes">${escapeHtml(topic.notes)}</p>` : ''}
            </div>
            <div>
              <select class="status-select ${statusToClass(topic.status)}" aria-label="Status for ${escapeHtml(topic.title)}">
                <option value="Not Started" ${topic.status === 'Not Started' ? 'selected' : ''}>Not Started</option>
                <option value="Planned Next" ${topic.status === 'Planned Next' ? 'selected' : ''}>Planned Next</option>
                <option value="In Progress" ${topic.status === 'In Progress' ? 'selected' : ''}>In Progress</option>
                <option value="Completed" ${topic.status === 'Completed' ? 'selected' : ''}>Completed</option>
              </select>
            </div>
            <div class="row-actions">
              <button type="button" class="icon-btn btn-edit" title="Edit topic" aria-label="Edit topic">
                <svg class="icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
              </button>
              <button type="button" class="icon-btn danger btn-delete" title="Delete topic" aria-label="Delete topic">
                <svg class="icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/></svg>
              </button>
            </div>
          `;

          const statusSelect = row.querySelector('.status-select');
          statusSelect.addEventListener('change', (e) => {
            topic.status = e.target.value;
            saveLocalDraft(true);
            renderMetrics();
            renderRoadmap();
            showToast(`"${topic.title}" marked ${topic.status}`, 'success');
          });

          row.querySelector('.btn-edit').addEventListener('click', () => openTopicModal(topic, track.id));
          row.querySelector('.btn-delete').addEventListener('click', () => {
            confirmDelete(`Delete roadmap topic "${topic.title}"?`, () => {
              track.topics = track.topics.filter((t) => t.id !== topic.id);
              saveLocalDraft(true);
              renderAll();
              showToast('Topic deleted.', 'info');
            });
          });

          topicsWrap.appendChild(row);
        }
      }

      trackEl.appendChild(headerEl);
      trackEl.appendChild(topicsWrap);
      container.appendChild(trackEl);
    }

    if (!renderedAny) {
      container.innerHTML = `<div class="empty-state"><p>No roadmap topics match your current filter.</p></div>`;
    }
    updateCollapseAllButton();
  }

  function updateCollapseAllButton() {
    const btn = $('btn-toggle-tracks');
    const allCollapsed = appData.roadmap.length > 0 && collapsedTracks.size >= appData.roadmap.length;
    btn.textContent = allCollapsed ? 'Expand All' : 'Collapse All';
  }

  // ---------- Tab 2: SOC Labs ----------
  function renderLabs() {
    const container = $('labs-container');
    const query = $('labs-search').value.trim().toLowerCase();
    const platformFilter = $('labs-platform-filter').value;
    const diffFilter = $('labs-difficulty-filter').value;

    const filtered = [...appData.labs]
      .sort((a, b) => (b.completionDate || '').localeCompare(a.completionDate || ''))
      .filter((lab) => {
        const matchesPlatform = platformFilter === 'All' || lab.platform === platformFilter;
        const matchesDiff = diffFilter === 'All' || lab.difficulty === diffFilter;
        const matchesQuery =
          !query ||
          lab.name.toLowerCase().includes(query) ||
          lab.platform.toLowerCase().includes(query) ||
          (lab.notes || '').toLowerCase().includes(query);
        return matchesPlatform && matchesDiff && matchesQuery;
      });

    container.innerHTML = '';
    if (filtered.length === 0) {
      container.innerHTML = `<div class="empty-state"><p>No SOC labs match your filter. Log a solved room to build your portfolio!</p></div>`;
      return;
    }

    for (const lab of filtered) {
      const card = document.createElement('article');
      card.className = 'item-card';
      const platformClass = `platform-${(lab.platform || '').toLowerCase().replace(/[^a-z0-9]/g, '')}`;
      const diffClass = `diff-${(lab.difficulty || 'easy').toLowerCase()}`;
      const urlHref = safeUrl(lab.url);

      card.innerHTML = `
        <div>
          <div class="card-top">
            <div class="badge-row">
              <span class="badge ${platformClass}">${escapeHtml(lab.platform)}</span>
              <span class="badge ${diffClass}">${escapeHtml(lab.difficulty)}</span>
            </div>
            <div class="row-actions">
              <button type="button" class="icon-btn btn-edit" title="Edit lab" aria-label="Edit lab">
                <svg class="icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
              </button>
              <button type="button" class="icon-btn danger btn-delete" title="Delete lab" aria-label="Delete lab">
                <svg class="icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg>
              </button>
            </div>
          </div>
          <h3 class="card-title">${escapeHtml(lab.name)}</h3>
          <div class="card-meta">Solved: ${escapeHtml(lab.completionDate || 'N/A')}</div>
        </div>

        <p class="card-notes">${escapeHtml(lab.notes || 'No investigation notes added.')}</p>

        <div class="card-footer">
          <span class="card-meta">Investigation Write-up</span>
          ${urlHref
            ? `<a href="${escapeHtml(urlHref)}" target="_blank" rel="noopener noreferrer" class="resource-link">Open Room ↗</a>`
            : `<span class="card-meta">No URL</span>`}
        </div>
      `;

      card.querySelector('.btn-edit').addEventListener('click', () => openLabModal(lab));
      card.querySelector('.btn-delete').addEventListener('click', () => {
        confirmDelete(`Delete lab "${lab.name}"?`, () => {
          appData.labs = appData.labs.filter((item) => item.id !== lab.id);
          saveLocalDraft(true);
          renderAll();
          showToast('Lab removed.', 'info');
        });
      });

      container.appendChild(card);
    }
  }

  // ---------- Tab 3: Playlists & Courses ----------
  function renderPlaylists() {
    const container = $('playlists-container');
    const query = $('playlists-search').value.trim().toLowerCase();
    const statusFilter = $('playlists-status-filter').value;

    const filtered = appData.playlists.filter((pl) => {
      const matchesStatus = statusFilter === 'All' || pl.status === statusFilter;
      const matchesQuery =
        !query ||
        pl.title.toLowerCase().includes(query) ||
        (pl.creator || '').toLowerCase().includes(query) ||
        (pl.notes || '').toLowerCase().includes(query);
      return matchesStatus && matchesQuery;
    });

    container.innerHTML = '';
    if (filtered.length === 0) {
      container.innerHTML = `<div class="empty-state"><p>No playlists or courses match your filter.</p></div>`;
      return;
    }

    for (const pl of filtered) {
      const card = document.createElement('article');
      card.className = 'item-card';
      const statusClass = `tag-${(pl.status || 'watching').toLowerCase()}`;
      const total = Math.max(1, Number(pl.total) || 1);
      const watched = Math.min(total, Math.max(0, Number(pl.watched) || 0));
      const pct = Math.round((watched / total) * 100);
      const urlHref = safeUrl(pl.url);

      card.innerHTML = `
        <div>
          <div class="card-top">
            <div class="badge-row">
              <span class="badge cat-pill">${escapeHtml(pl.type || 'Course')}</span>
              <span class="badge ${statusClass}">${escapeHtml(pl.status || 'Watching')}</span>
            </div>
            <div class="row-actions">
              <button type="button" class="icon-btn btn-edit" title="Edit playlist" aria-label="Edit playlist">
                <svg class="icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
              </button>
              <button type="button" class="icon-btn danger btn-delete" title="Delete playlist" aria-label="Delete playlist">
                <svg class="icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg>
              </button>
            </div>
          </div>
          <h3 class="card-title">${escapeHtml(pl.title)}</h3>
          <div class="card-meta">${escapeHtml(pl.creator || 'Self-Paced')}</div>
        </div>

        <div class="playlist-progress-box">
          <div class="playlist-progress-top">
            <span>${watched} / ${total} videos watched (${pct}%)</span>
            <div class="step-controls">
              <button type="button" class="step-btn btn-dec" title="Decrease watched count" aria-label="Decrease watched count">-</button>
              <button type="button" class="step-btn btn-inc" title="Increase watched count" aria-label="Increase watched count">+</button>
            </div>
          </div>
          <div class="progress-track">
            <div class="progress-fill" style="width:${pct}%"></div>
          </div>
        </div>

        <p class="card-notes">${escapeHtml(pl.notes || 'No notes recorded.')}</p>

        <div class="card-footer">
          <span class="card-meta">${pct === 100 ? 'Finished' : `${total - watched} remaining`}</span>
          ${urlHref
            ? `<a href="${escapeHtml(urlHref)}" target="_blank" rel="noopener noreferrer" class="resource-link">Open Link ↗</a>`
            : `<span class="card-meta">No URL</span>`}
        </div>
      `;

      card.querySelector('.btn-dec').addEventListener('click', () => {
        if (pl.watched > 0) {
          pl.watched -= 1;
          if (pl.status === 'Completed' && pl.watched < pl.total) {
            pl.status = 'Watching';
          }
          saveLocalDraft(true);
          renderMetrics();
          renderPlaylists();
        }
      });

      card.querySelector('.btn-inc').addEventListener('click', () => {
        if (pl.watched < total) {
          pl.watched += 1;
          if (pl.watched >= total) {
            pl.status = 'Completed';
          } else if (pl.status === 'Queued') {
            pl.status = 'Watching';
          }
          saveLocalDraft(true);
          renderMetrics();
          renderPlaylists();
        }
      });

      card.querySelector('.btn-edit').addEventListener('click', () => openPlaylistModal(pl));
      card.querySelector('.btn-delete').addEventListener('click', () => {
        confirmDelete(`Delete "${pl.title}"?`, () => {
          appData.playlists = appData.playlists.filter((item) => item.id !== pl.id);
          saveLocalDraft(true);
          renderAll();
          showToast('Playlist removed.', 'info');
        });
      });

      container.appendChild(card);
    }
  }

  // ---------- Tab 4: Markdown Cheatsheets & Notes ----------
  function formatInlineMarkdown(escapedText) {
    return escapedText
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/\*([^*]+)\*/g, '<em>$1</em>');
  }

  function renderMarkdown(rawMd) {
    const text = String(rawMd || '');
    const codeBlocks = [];

    // Extract fenced code blocks before escaping
    const placeholderText = text.replace(/```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g, (_, lang, code) => {
      const idx = codeBlocks.length;
      codeBlocks.push({
        lang: lang || 'code',
        code: code.replace(/\n$/, '')
      });
      return `@@CODEBLOCK_${idx}@@`;
    });

    const lines = placeholderText.split('\n');
    let html = '';
    let inList = false;

    const closeList = () => {
      if (inList) {
        html += '</ul>';
        inList = false;
      }
    };

    for (const rawLine of lines) {
      const line = rawLine.trimEnd();
      const cbMatch = line.match(/^@@CODEBLOCK_(\d+)@@$/);
      if (cbMatch) {
        closeList();
        const block = codeBlocks[Number(cbMatch[1])];
        html += `
          <div class="code-block-wrap">
            <div class="code-block-head">
              <span>${escapeHtml(block.lang)}</span>
              <button type="button" class="copy-code-btn">Copy</button>
            </div>
            <pre><code>${escapeHtml(block.code)}</code></pre>
          </div>
        `;
        continue;
      }

      if (line.startsWith('#### ')) {
        closeList();
        html += `<h4>${formatInlineMarkdown(escapeHtml(line.slice(5)))}</h4>`;
      } else if (line.startsWith('### ') || line.startsWith('## ') || line.startsWith('# ')) {
        closeList();
        const content = line.replace(/^#{1,4}\s+/, '');
        html += `<h3>${formatInlineMarkdown(escapeHtml(content))}</h3>`;
      } else if (/^[-*]\s+/.test(line)) {
        if (!inList) {
          html += '<ul>';
          inList = true;
        }
        html += `<li>${formatInlineMarkdown(escapeHtml(line.replace(/^[-*]\s+/, '')))}</li>`;
      } else if (line.trim() === '') {
        closeList();
      } else {
        closeList();
        html += `<p>${formatInlineMarkdown(escapeHtml(line))}</p>`;
      }
    }
    closeList();
    return html;
  }

  function wireCopyButtons(rootEl) {
    rootEl.querySelectorAll('.copy-code-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const codeText = btn.closest('.code-block-wrap')?.querySelector('code')?.textContent || '';
        try {
          await navigator.clipboard.writeText(codeText);
          btn.textContent = 'Copied!';
          setTimeout(() => {
            btn.textContent = 'Copy';
          }, 1400);
        } catch {
          showToast('Clipboard permission denied.', 'error');
        }
      });
    });
  }

  function renderNotes() {
    const container = $('notes-container');
    const query = $('notes-search').value.trim().toLowerCase();
    const categoryFilter = $('notes-category-filter').value;

    const filtered = [...appData.notes]
      .sort((a, b) => {
        if (Boolean(b.pinned) !== Boolean(a.pinned)) return b.pinned ? 1 : -1;
        return (b.updatedAt || '').localeCompare(a.updatedAt || '');
      })
      .filter((note) => {
        const matchesCat = categoryFilter === 'All' || note.category === categoryFilter;
        const matchesQuery =
          !query ||
          note.title.toLowerCase().includes(query) ||
          (note.content || '').toLowerCase().includes(query) ||
          (note.category || '').toLowerCase().includes(query);
        return matchesCat && matchesQuery;
      });

    container.innerHTML = '';
    if (filtered.length === 0) {
      container.innerHTML = `<div class="empty-state"><p>No cheatsheets or notes match your filter.</p></div>`;
      return;
    }

    for (const note of filtered) {
      const card = document.createElement('article');
      card.className = `note-card${note.pinned ? ' pinned' : ''}`;
      card.innerHTML = `
        <div class="card-top">
          <div>
            <div class="badge-row">
              <span class="cat-pill">${escapeHtml(note.category || 'General')}</span>
              ${note.pinned ? '<span class="pin-pill">Pinned</span>' : ''}
            </div>
            <h3 class="card-title">${escapeHtml(note.title)}</h3>
            <div class="card-meta">Updated: ${escapeHtml(note.updatedAt || 'N/A')}</div>
          </div>
          <div class="row-actions">
            <button type="button" class="icon-btn btn-edit" title="Edit note" aria-label="Edit note">
              <svg class="icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
            </button>
            <button type="button" class="icon-btn danger btn-delete" title="Delete note" aria-label="Delete note">
              <svg class="icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg>
            </button>
          </div>
        </div>
        <div class="markdown-body">${renderMarkdown(note.content)}</div>
      `;

      wireCopyButtons(card);

      card.querySelector('.btn-edit').addEventListener('click', () => openNoteModal(note));
      card.querySelector('.btn-delete').addEventListener('click', () => {
        confirmDelete(`Delete cheatsheet "${note.title}"?`, () => {
          appData.notes = appData.notes.filter((n) => n.id !== note.id);
          saveLocalDraft(true);
          renderAll();
          showToast('Note deleted.', 'info');
        });
      });

      container.appendChild(card);
    }
  }

  function renderAll() {
    renderMetrics();
    renderHeatmap();
    renderRoadmap();
    renderLabs();
    renderPlaylists();
    renderNotes();
  }

  // ---------- Modals ----------
  function openModal(id) {
    $(id).hidden = false;
  }

  function closeModal(id) {
    $(id).hidden = true;
  }

  function confirmDelete(message, onConfirm) {
    $('confirm-message').textContent = message;
    pendingDeleteFn = onConfirm;
    openModal('modal-confirm');
  }

  function renderDayExistingLogs(dateStr) {
    const box = $('day-existing-logs');
    const logs = appData.studyLogs.filter((l) => l.date === dateStr);
    if (logs.length === 0) {
      box.hidden = true;
      box.innerHTML = '';
      return;
    }

    box.hidden = false;
    box.innerHTML = `<div class="metric-label">Logged on ${escapeHtml(dateStr)}</div>`;
    for (const log of logs) {
      const row = document.createElement('div');
      row.className = 'day-log-item';
      row.innerHTML = `
        <div>
          <div class="mono" style="color:#a5b4fc;font-size:0.72rem;">Level ${escapeHtml(log.intensity)} · ${escapeHtml(log.durationMinutes)} mins</div>
          <div>${escapeHtml(log.summary)}</div>
        </div>
        <button type="button" class="icon-btn danger" title="Remove log entry" aria-label="Remove log entry">&times;</button>
      `;
      row.querySelector('button').addEventListener('click', () => {
        appData.studyLogs = appData.studyLogs.filter((item) => item.id !== log.id);
        saveLocalDraft(true);
        renderDayExistingLogs(dateStr);
        renderMetrics();
        renderHeatmap();
        showToast('Study log entry removed.', 'info');
      });
      box.appendChild(row);
    }
  }

  function openStudyModal(dateStr = toLocalDateStr()) {
    $('study-date').value = dateStr;
    $('study-duration').value = '60';
    $('study-intensity').value = '3';
    $('study-summary').value = '';
    renderDayExistingLogs(dateStr);
    openModal('modal-study');
    setTimeout(() => $('study-summary').focus(), 40);
  }

  function openTopicModal(topic = null, trackId = null) {
    const trackSelect = $('topic-track');
    trackSelect.innerHTML = '';
    for (const tr of appData.roadmap) {
      const opt = document.createElement('option');
      opt.value = tr.id;
      opt.textContent = tr.title;
      trackSelect.appendChild(opt);
    }
    const newOpt = document.createElement('option');
    newOpt.value = '__new__';
    newOpt.textContent = '+ Create New Track...';
    trackSelect.appendChild(newOpt);

    $('new-track-group').hidden = true;
    $('topic-new-track-title').value = '';

    if (topic) {
      $('modal-topic-title').textContent = 'Edit Roadmap Topic';
      $('topic-id').value = topic.id;
      $('topic-original-track-id').value = trackId;
      trackSelect.value = trackId;
      $('topic-title').value = topic.title || '';
      $('topic-status').value = topic.status || 'Not Started';
      $('topic-url').value = topic.resourceUrl || '';
      $('topic-notes').value = topic.notes || '';
    } else {
      $('modal-topic-title').textContent = 'Add Roadmap Topic';
      $('topic-id').value = '';
      $('topic-original-track-id').value = '';
      trackSelect.value = trackId || (appData.roadmap[0]?.id ?? '__new__');
      $('new-track-group').hidden = trackSelect.value !== '__new__';
      $('topic-title').value = '';
      $('topic-status').value = 'Planned Next';
      $('topic-url').value = '';
      $('topic-notes').value = '';
    }

    openModal('modal-topic');
  }

  function openLabModal(lab = null) {
    if (lab) {
      $('modal-lab-title').textContent = 'Edit SOC Lab / Investigation';
      $('lab-id').value = lab.id;
      $('lab-name').value = lab.name || '';
      $('lab-platform').value = lab.platform || 'TryHackMe';
      $('lab-difficulty').value = lab.difficulty || 'Easy';
      $('lab-date').value = lab.completionDate || toLocalDateStr();
      $('lab-url').value = lab.url || '';
      $('lab-notes').value = lab.notes || '';
    } else {
      $('modal-lab-title').textContent = 'Add SOC Lab / Investigation';
      $('lab-id').value = '';
      $('lab-name').value = '';
      $('lab-platform').value = 'TryHackMe';
      $('lab-difficulty').value = 'Easy';
      $('lab-date').value = toLocalDateStr();
      $('lab-url').value = '';
      $('lab-notes').value = '';
    }
    openModal('modal-lab');
  }

  function openPlaylistModal(pl = null) {
    if (pl) {
      $('modal-playlist-title').textContent = 'Edit Playlist / Course';
      $('playlist-id').value = pl.id;
      $('playlist-title').value = pl.title || '';
      $('playlist-creator').value = pl.creator || '';
      $('playlist-type').value = pl.type || 'YouTube Playlist';
      $('playlist-watched').value = Number(pl.watched) || 0;
      $('playlist-total').value = Number(pl.total) || 1;
      $('playlist-status').value = pl.status || 'Watching';
      $('playlist-url').value = pl.url || '';
      $('playlist-notes').value = pl.notes || '';
    } else {
      $('modal-playlist-title').textContent = 'Add Playlist / Course';
      $('playlist-id').value = '';
      $('playlist-title').value = '';
      $('playlist-creator').value = '';
      $('playlist-type').value = 'YouTube Playlist';
      $('playlist-watched').value = 0;
      $('playlist-total').value = 10;
      $('playlist-status').value = 'Watching';
      $('playlist-url').value = '';
      $('playlist-notes').value = '';
    }
    openModal('modal-playlist');
  }

  function setNoteEditorMode(mode) {
    document.querySelectorAll('.editor-tab').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.editorMode === mode);
    });
    const textarea = $('note-content');
    const preview = $('note-preview-box');
    if (mode === 'preview') {
      preview.innerHTML = renderMarkdown(textarea.value);
      wireCopyButtons(preview);
      textarea.hidden = true;
      preview.hidden = false;
    } else {
      textarea.hidden = false;
      preview.hidden = true;
    }
  }

  function openNoteModal(note = null) {
    setNoteEditorMode('write');
    if (note) {
      $('modal-note-title').textContent = 'Edit SOC Cheatsheet / Note';
      $('note-id').value = note.id;
      $('note-title').value = note.title || '';
      $('note-category').value = note.category || 'General';
      $('note-content').value = note.content || '';
      $('note-pinned').checked = Boolean(note.pinned);
    } else {
      $('modal-note-title').textContent = 'New SOC Cheatsheet / Note';
      $('note-id').value = '';
      $('note-title').value = '';
      $('note-category').value = 'SPL / KQL';
      $('note-content').value = '';
      $('note-pinned').checked = false;
    }
    openModal('modal-note');
  }

  // ---------- GitHub Sync & JSON Backup ----------
  function getGithubConfig() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEYS.GITHUB) || '{}');
    } catch {
      return {};
    }
  }

  function openGithubModal() {
    const cfg = getGithubConfig();
    $('gh-owner').value = cfg.owner || 'HOGDL';
    $('gh-repo').value = cfg.repo || '';
    $('gh-branch').value = cfg.branch || 'main';
    $('gh-token').value = cfg.token || '';
    $('gh-token').type = 'password';
    $('btn-toggle-token').textContent = 'Show';
    openModal('modal-github');
  }

  function utf8ToBase64(str) {
    const bytes = new TextEncoder().encode(str);
    let binary = '';
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
    }
    return btoa(binary);
  }

  async function syncToGithub() {
    const cfg = getGithubConfig();
    if (!cfg.owner || !cfg.repo || !cfg.token) {
      showToast('Configure GitHub Username, Repository, and Token first.', 'info');
      openGithubModal();
      return;
    }

    const syncBtn = $('btn-sync-github');
    syncBtn.classList.add('loading');
    syncBtn.disabled = true;

    const owner = encodeURIComponent(cfg.owner.trim());
    const repo = encodeURIComponent(cfg.repo.trim());
    const branch = (cfg.branch || 'main').trim();
    const apiBase = `https://api.github.com/repos/${owner}/${repo}/contents/data.json`;

    const headers = {
      Authorization: `Bearer ${cfg.token.trim()}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28'
    };

    try {
      let currentSha = null;
      const getResp = await fetch(`${apiBase}?ref=${encodeURIComponent(branch)}`, { headers });

      if (getResp.ok) {
        const fileMeta = await getResp.json();
        currentSha = fileMeta.sha;
      } else if (getResp.status !== 404) {
        const errBody = await getResp.json().catch(() => ({}));
        throw new Error(errBody.message || `GitHub GET failed (${getResp.status})`);
      }

      appData.meta.lastUpdated = new Date().toISOString();
      const contentStr = `${JSON.stringify(appData, null, 2)}\n`;
      const payload = {
        message: `chore: sync SOC learning progress (${toLocalDateStr()})`,
        content: utf8ToBase64(contentStr),
        branch
      };
      if (currentSha) payload.sha = currentSha;

      const putResp = await fetch(apiBase, {
        method: 'PUT',
        headers: {
          ...headers,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(payload)
      });

      if (!putResp.ok) {
        const errBody = await putResp.json().catch(() => ({}));
        throw new Error(errBody.message || `GitHub PUT failed (${putResp.status})`);
      }

      isDirty = false;
      localStorage.setItem(STORAGE_KEYS.DRAFT, JSON.stringify(appData));
      localStorage.setItem(STORAGE_KEYS.DIRTY, 'false');
      setSyncPill('synced', 'Synced to GitHub');
      showToast(`Committed data.json to ${cfg.owner}/${cfg.repo} (${branch})!`, 'success');
    } catch (err) {
      setSyncPill('error', 'GitHub sync failed');
      showToast(`GitHub sync error: ${err.message}`, 'error');
    } finally {
      syncBtn.classList.remove('loading');
      syncBtn.disabled = false;
    }
  }

  function exportJson() {
    appData.meta.lastUpdated = new Date().toISOString();
    const blob = new Blob([`${JSON.stringify(appData, null, 2)}\n`], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `hogdel-soc-data-${toLocalDateStr()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast('Exported data.json backup.', 'success');
  }

  function importJsonFile(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.roadmap)) {
          throw new Error('Invalid schema: missing roadmap array.');
        }
        appData = normalizeData(parsed);
        saveLocalDraft(true);
        renderAll();
        showToast('Imported JSON backup successfully.', 'success');
      } catch (err) {
        showToast(`Import failed: ${err.message}`, 'error');
      }
    };
    reader.readAsText(file);
  }

  // ---------- Event Bindings ----------
  function bindEvents() {
    // Tabs
    const tabBtns = document.querySelectorAll('.tab-btn');
    const savedTab = localStorage.getItem(STORAGE_KEYS.ACTIVE_TAB);

    function activateTab(tabName) {
      tabBtns.forEach((btn) => {
        const active = btn.dataset.tab === tabName;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-selected', String(active));
      });
      document.querySelectorAll('.tab-panel').forEach((panel) => {
        const active = panel.id === `panel-${tabName}`;
        panel.classList.toggle('active', active);
        panel.hidden = !active;
      });
      localStorage.setItem(STORAGE_KEYS.ACTIVE_TAB, tabName);
    }

    tabBtns.forEach((btn) => {
      btn.addEventListener('click', () => activateTab(btn.dataset.tab));
    });
    if (savedTab && $(`panel-${savedTab}`)) {
      activateTab(savedTab);
    }

    // Filters
    $('roadmap-search').addEventListener('input', renderRoadmap);
    $('roadmap-status-filter').addEventListener('change', renderRoadmap);
    $('btn-toggle-tracks').addEventListener('click', () => {
      const allCollapsed = appData.roadmap.length > 0 && collapsedTracks.size >= appData.roadmap.length;
      if (allCollapsed) {
        collapsedTracks.clear();
      } else {
        appData.roadmap.forEach((t) => collapsedTracks.add(t.id));
      }
      renderRoadmap();
    });

    $('labs-search').addEventListener('input', renderLabs);
    $('labs-platform-filter').addEventListener('change', renderLabs);
    $('labs-difficulty-filter').addEventListener('change', renderLabs);

    $('playlists-search').addEventListener('input', renderPlaylists);
    $('playlists-status-filter').addEventListener('change', renderPlaylists);

    $('notes-search').addEventListener('input', renderNotes);
    $('notes-category-filter').addEventListener('change', renderNotes);

    // Primary action buttons
    $('btn-log-today').addEventListener('click', () => openStudyModal(toLocalDateStr()));
    $('btn-add-topic').addEventListener('click', () => openTopicModal(null, appData.roadmap[0]?.id));
    $('btn-add-lab').addEventListener('click', () => openLabModal(null));
    $('btn-add-playlist').addEventListener('click', () => openPlaylistModal(null));
    $('btn-add-note').addEventListener('click', () => openNoteModal(null));

    // Header actions
    $('btn-export-json').addEventListener('click', exportJson);
    $('btn-import-json').addEventListener('click', () => $('input-import-json').click());
    $('input-import-json').addEventListener('change', (e) => {
      importJsonFile(e.target.files[0]);
      e.target.value = '';
    });
    $('btn-github-settings').addEventListener('click', openGithubModal);
    $('btn-sync-github').addEventListener('click', syncToGithub);

    // Modal close handlers
    document.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => closeModal(btn.dataset.closeModal));
    });

    document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) backdrop.hidden = true;
      });
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        document.querySelectorAll('.modal-backdrop:not([hidden])').forEach((m) => {
          m.hidden = true;
        });
      }
    });

    // Study date change refreshes existing logs preview
    $('study-date').addEventListener('change', (e) => {
      renderDayExistingLogs(e.target.value);
    });

    // Form: Study Log
    $('form-study').addEventListener('submit', (e) => {
      e.preventDefault();
      const date = $('study-date').value;
      const summary = $('study-summary').value.trim();
      const intensity = Math.min(4, Math.max(1, Number($('study-intensity').value) || 2));
      const durationMinutes = Math.max(5, Number($('study-duration').value) || 30);

      if (!date || !summary) return;
      appData.studyLogs.push({
        id: uid('log'),
        date,
        summary,
        intensity,
        durationMinutes
      });
      saveLocalDraft(true);
      renderMetrics();
      renderHeatmap();
      closeModal('modal-study');
      showToast('Study session logged to heatmap!', 'success');
    });

    // Form: Topic
    $('topic-track').addEventListener('change', (e) => {
      $('new-track-group').hidden = e.target.value !== '__new__';
    });

    $('form-topic').addEventListener('submit', (e) => {
      e.preventDefault();
      const topicId = $('topic-id').value;
      const origTrackId = $('topic-original-track-id').value;
      let targetTrackId = $('topic-track').value;
      const title = $('topic-title').value.trim();
      const status = $('topic-status').value;
      const resourceUrl = $('topic-url').value.trim();
      const notes = $('topic-notes').value.trim();

      if (!title) return;

      if (targetTrackId === '__new__') {
        const newTrackTitle = $('topic-new-track-title').value.trim();
        if (!newTrackTitle) {
          showToast('Please enter a name for the new track.', 'error');
          return;
        }
        const newTrack = {
          id: uid('track'),
          title: newTrackTitle,
          description: 'Custom SOC learning track.',
          topics: []
        };
        appData.roadmap.push(newTrack);
        targetTrackId = newTrack.id;
      }

      const targetTrack = appData.roadmap.find((t) => t.id === targetTrackId);
      if (!targetTrack) return;

      if (topicId) {
        const origTrack = appData.roadmap.find((t) => t.id === origTrackId);
        let existingTopic = origTrack?.topics.find((t) => t.id === topicId);

        if (origTrack && origTrackId !== targetTrackId && existingTopic) {
          origTrack.topics = origTrack.topics.filter((t) => t.id !== topicId);
          targetTrack.topics.push(existingTopic);
        }

        if (existingTopic) {
          existingTopic.title = title;
          existingTopic.status = status;
          existingTopic.resourceUrl = resourceUrl;
          existingTopic.notes = notes;
        }
        showToast('Roadmap topic updated.', 'success');
      } else {
        targetTrack.topics.push({
          id: uid('topic'),
          title,
          status,
          resourceUrl,
          notes
        });
        collapsedTracks.delete(targetTrackId);
        showToast('Roadmap topic added.', 'success');
      }

      saveLocalDraft(true);
      renderAll();
      closeModal('modal-topic');
    });

    // Form: Lab
    $('form-lab').addEventListener('submit', (e) => {
      e.preventDefault();
      const id = $('lab-id').value;
      const entry = {
        id: id || uid('lab'),
        name: $('lab-name').value.trim(),
        platform: $('lab-platform').value,
        difficulty: $('lab-difficulty').value,
        completionDate: $('lab-date').value,
        url: $('lab-url').value.trim(),
        notes: $('lab-notes').value.trim()
      };
      if (!entry.name) return;

      if (id) {
        const idx = appData.labs.findIndex((l) => l.id === id);
        if (idx !== -1) appData.labs[idx] = entry;
        showToast('Lab updated.', 'success');
      } else {
        appData.labs.unshift(entry);
        showToast('SOC lab added to tracker!', 'success');
      }

      saveLocalDraft(true);
      renderAll();
      closeModal('modal-lab');
    });

    // Form: Playlist
    $('form-playlist').addEventListener('submit', (e) => {
      e.preventDefault();
      const id = $('playlist-id').value;
      const total = Math.max(1, Number($('playlist-total').value) || 1);
      const watched = Math.min(total, Math.max(0, Number($('playlist-watched').value) || 0));

      const entry = {
        id: id || uid('pl'),
        title: $('playlist-title').value.trim(),
        creator: $('playlist-creator').value.trim(),
        type: $('playlist-type').value,
        watched,
        total,
        status: $('playlist-status').value,
        url: $('playlist-url').value.trim(),
        notes: $('playlist-notes').value.trim()
      };
      if (!entry.title) return;

      if (id) {
        const idx = appData.playlists.findIndex((p) => p.id === id);
        if (idx !== -1) appData.playlists[idx] = entry;
        showToast('Resource updated.', 'success');
      } else {
        appData.playlists.unshift(entry);
        showToast('Playlist/course added to vault!', 'success');
      }

      saveLocalDraft(true);
      renderAll();
      closeModal('modal-playlist');
    });

    // Form: Note & Preview toggle
    document.querySelectorAll('.editor-tab').forEach((btn) => {
      btn.addEventListener('click', () => setNoteEditorMode(btn.dataset.editorMode));
    });

    $('form-note').addEventListener('submit', (e) => {
      e.preventDefault();
      const id = $('note-id').value;
      const entry = {
        id: id || uid('note'),
        title: $('note-title').value.trim(),
        category: $('note-category').value,
        content: $('note-content').value,
        pinned: $('note-pinned').checked,
        updatedAt: toLocalDateStr()
      };
      if (!entry.title || !entry.content.trim()) return;

      if (id) {
        const idx = appData.notes.findIndex((n) => n.id === id);
        if (idx !== -1) appData.notes[idx] = entry;
        showToast('Cheatsheet updated.', 'success');
      } else {
        appData.notes.unshift(entry);
        showToast('New cheatsheet saved!', 'success');
      }

      saveLocalDraft(true);
      renderAll();
      closeModal('modal-note');
    });

    // Form: GitHub Settings
    $('btn-toggle-token').addEventListener('click', () => {
      const input = $('gh-token');
      const isHidden = input.type === 'password';
      input.type = isHidden ? 'text' : 'password';
      $('btn-toggle-token').textContent = isHidden ? 'Hide' : 'Show';
    });

    $('btn-clear-gh').addEventListener('click', () => {
      localStorage.removeItem(STORAGE_KEYS.GITHUB);
      $('gh-token').value = '';
      $('gh-repo').value = '';
      showToast('Cleared GitHub credentials from localStorage.', 'info');
    });

    $('btn-reset-local').addEventListener('click', async () => {
      localStorage.removeItem(STORAGE_KEYS.DIRTY);
      localStorage.removeItem(STORAGE_KEYS.DRAFT);
      isDirty = false;
      closeModal('modal-github');
      await loadInitialData();
      showToast('Reloaded data.json from repository.', 'info');
    });

    $('form-github').addEventListener('submit', (e) => {
      e.preventDefault();
      const cfg = {
        owner: $('gh-owner').value.trim(),
        repo: $('gh-repo').value.trim(),
        branch: $('gh-branch').value.trim() || 'main',
        token: $('gh-token').value.trim()
      };
      localStorage.setItem(STORAGE_KEYS.GITHUB, JSON.stringify(cfg));
      closeModal('modal-github');
      showToast('GitHub Sync settings saved in localStorage.', 'success');
    });

    // Confirm Delete
    $('btn-confirm-delete').addEventListener('click', () => {
      if (typeof pendingDeleteFn === 'function') {
        pendingDeleteFn();
        pendingDeleteFn = null;
      }
      closeModal('modal-confirm');
    });
  }

  // ---------- Init ----------
  document.addEventListener('DOMContentLoaded', () => {
    bindEvents();
    loadInitialData();
  });
})();
