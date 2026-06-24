/* ===== 공용 설정 ===== */
const APPS_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbwxR9E7_o1A326fWue2xK9BhPPz0dogZ8kefF0Ji7Br057x9S_jXf4B534FZlXkNSwZ/exec';
const USERS = ['마리', '뱅스'];
const THEMES = [
  { id: 'sage', label: '세이지 그린' },
  { id: 'sky', label: '소프트 블루' },
  { id: 'sand', label: '웜 베이지' },
  { id: 'lavender', label: '라벤더' },
  { id: 'slate', label: '다크 슬레이트' }
];
const PAYDAY_BANGS = 17;
const PAYDAY_MARI = 21;

function callApi(action, params) {
  const url = new URL(APPS_SCRIPT_URL);
  url.searchParams.set('action', action);
  if (params) {
    Object.entries(params).forEach(function (kv) {
      if (kv[1] !== undefined && kv[1] !== null) url.searchParams.set(kv[0], kv[1]);
    });
  }
  return fetch(url.toString()).then(function (r) { return r.json(); }).then(function (d) {
    if (d && d.error) throw new Error(d.error);
    return d;
  });
}

const Api = {
  getCategories: function () { return callApi('getCategories'); },
  addCategory: function (category) { return callApi('addCategory', { category: category }); },
  deleteCategory: function (category) { return callApi('deleteCategory', { category: category }); },
  addSubitem: function (category, subitem) { return callApi('addSubitem', { category: category, subitem: subitem }); },
  deleteSubitem: function (category, subitem) { return callApi('deleteSubitem', { category: category, subitem: subitem }); },
  addExpense: function (payload) { return callApi('addExpense', { payload: JSON.stringify(payload) }); },
  getExpenses: function (filters) { return callApi('getExpenses', { filters: JSON.stringify(filters || {}) }); },
  updateExpense: function (id, payload) { return callApi('updateExpense', { id: id, payload: JSON.stringify(payload) }); },
  deleteExpense: function (id) { return callApi('deleteExpense', { id: id }); },
  getSummary: function (filters) { return callApi('getSummary', { filters: JSON.stringify(filters || {}) }); },
  getTheme: function (user) { return callApi('getTheme', { user: user }); },
  setTheme: function (user, theme) { return callApi('setTheme', { user: user, theme: theme }); }
};

/* ===== 사용자/세션 상태 (localStorage) ===== */
const Session = {
  get user() { return localStorage.getItem('ledger_user') || ''; },
  set user(v) { localStorage.setItem('ledger_user', v); },
  get device() { return localStorage.getItem('ledger_device') || ''; },
  set device(v) { localStorage.setItem('ledger_device', v); },
  clear: function () {
    localStorage.removeItem('ledger_user');
    localStorage.removeItem('ledger_device');
  }
};

function applyTheme(themeId) {
  THEMES.forEach(function (t) { document.body.classList.remove('theme-' + t.id); });
  document.body.classList.add('theme-' + (themeId || 'sage'));
  if (Session.user) localStorage.setItem('ledger_theme_' + Session.user, themeId);
}

function loadThemeForUser(user) {
  const cached = localStorage.getItem('ledger_theme_' + user);
  if (cached) applyTheme(cached);
  return Api.getTheme(user).then(function (res) {
    applyTheme(res.theme);
    return res.theme;
  }).catch(function () { return cached || 'sage'; });
}

/* ===== 포맷 헬퍼 ===== */
function formatWon(n) {
  n = Number(n) || 0;
  return n.toLocaleString('ko-KR') + '원';
}
function todayStr() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function showToast(msg) {
  let el = document.getElementById('global-toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'global-toast';
    el.className = 'toast';
    document.body.appendChild(el);
  }
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(el._t);
  el._t = setTimeout(function () { el.classList.remove('show'); }, 1800);
}

/* ===== 항목/세부항목 캐시 (공용) ===== */
const CategoryCache = {
  data: [],
  load: function (force) {
    if (this.data.length && !force) return Promise.resolve(this.data);
    return Api.getCategories().then((res) => {
      this.data = res.categories || [];
      return this.data;
    });
  },
  subitemsOf: function (catName) {
    const c = this.data.find((x) => x.name === catName);
    return c ? c.subitems : [];
  }
};

/* ===== 캘린더 위젯 (공용) =====
   renderCalendar(container, { selected: 'YYYY-MM-DD', onSelect(dateStr) }) */
function renderCalendar(container, opts) {
  opts = opts || {};
  let view = opts.selected ? new Date(opts.selected + 'T00:00:00') : new Date();
  if (isNaN(view.getTime())) view = new Date();
  let viewYear = view.getFullYear();
  let viewMonth = view.getMonth();

  function pad(n) { return String(n).padStart(2, '0'); }

  function draw() {
    const first = new Date(viewYear, viewMonth, 1);
    const startDow = first.getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const todayS = todayStr();

    let html = '<div class="calendar-head">' +
      '<button data-nav="-1">&#8249;</button>' +
      '<span class="ym">' + viewYear + '년 ' + (viewMonth + 1) + '월</span>' +
      '<button data-nav="1">&#8250;</button>' +
      '</div><div class="calendar-grid">';
    ['일', '월', '화', '수', '목', '금', '토'].forEach(function (d) { html += '<div class="dow">' + d + '</div>'; });
    for (let i = 0; i < startDow; i++) html += '<div class="calendar-day empty"></div>';
    for (let day = 1; day <= daysInMonth; day++) {
      const dateStr = viewYear + '-' + pad(viewMonth + 1) + '-' + pad(day);
      let cls = 'calendar-day';
      if (dateStr === opts.selected) cls += ' selected';
      if (dateStr === todayS) cls += ' today';
      if (day === PAYDAY_BANGS) cls += ' payday-bangs';
      if (day === PAYDAY_MARI) cls += ' payday-mari';
      let dot = '';
      if (day === PAYDAY_BANGS || day === PAYDAY_MARI) dot = '<span class="payday-dot"></span>';
      html += '<div class="' + cls + '" data-date="' + dateStr + '">' + day + dot + '</div>';
    }
    html += '</div><div class="calendar-legend">' +
      '<span><span class="legend-dot" style="background:#5b8bb0"></span>뱅스 월급일(17일)</span>' +
      '<span><span class="legend-dot" style="background:#c98a9c"></span>마리 월급일(21일)</span>' +
      '</div>';
    container.innerHTML = html;

    container.querySelectorAll('[data-nav]').forEach(function (btn) {
      btn.onclick = function () {
        viewMonth += Number(btn.getAttribute('data-nav'));
        if (viewMonth < 0) { viewMonth = 11; viewYear--; }
        if (viewMonth > 11) { viewMonth = 0; viewYear++; }
        draw();
      };
    });
    container.querySelectorAll('.calendar-day[data-date]').forEach(function (el) {
      el.onclick = function () {
        opts.selected = el.getAttribute('data-date');
        if (opts.onSelect) opts.onSelect(opts.selected);
        draw();
      };
    });
  }
  draw();
}
