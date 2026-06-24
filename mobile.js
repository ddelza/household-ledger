(function () {
  if (!Session.user || !Session.device) { location.href = 'index.html'; return; }

  document.getElementById('who-label').textContent = (Session.user === '마리' ? '👩 ' : '👨 ') + Session.user + '님';
  document.getElementById('switch-link').onclick = function () { location.href = 'index.html'; };
  loadThemeForUser(Session.user);

  const views = ['submit', 'browse', 'settings'];
  let recentLog = [];

  document.querySelectorAll('.tab-btn').forEach(function (btn) {
    btn.onclick = function () {
      document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      const v = btn.getAttribute('data-view');
      views.forEach((x) => { document.getElementById('view-' + x).style.display = x === v ? '' : 'none'; });
      if (v === 'browse') renderBrowseView();
      if (v === 'settings') renderSettingsView();
      window.scrollTo(0, 0);
    };
  });

  /* ---------------- 제출 ---------------- */
  function renderSubmitView() {
    const el = document.getElementById('view-submit');
    el.innerHTML =
      '<h1 class="view-title">📝 지출 제출</h1>' +
      '<div id="submit-calendar" style="margin-bottom:14px"></div>' +
      '<div class="card submit-form">' +
      '  <div class="field"><label>지출 날짜</label><input type="text" id="f-date" readonly></div>' +
      '  <div class="field"><label>항목</label><select id="f-category"></select></div>' +
      '  <div class="field"><label>세부항목</label><select id="f-subitem"></select></div>' +
      '  <div class="row2">' +
      '    <div class="field"><label>이름</label><select id="f-name">' + USERS.map((u) => '<option value="' + u + '">' + u + '</option>').join('') + '</select></div>' +
      '    <div class="field"><label>금액</label><input type="number" id="f-amount" placeholder="0" min="0"></div>' +
      '  </div>' +
      '  <div class="field"><label>지출처</label><input type="text" id="f-place" placeholder="예: 이마트, 스타벅스"></div>' +
      '  <button class="btn btn-primary submit-btn-fixed" id="submit-btn">제출하기</button>' +
      '</div>' +
      '<div class="card recent-log" id="recent-log"><h3>오늘 제출한 내역</h3><div id="recent-log-list" class="empty-state">아직 없음</div></div>';

    const fDate = document.getElementById('f-date');
    fDate.value = todayStr();
    renderCalendar(document.getElementById('submit-calendar'), {
      selected: fDate.value,
      onSelect: function (d) { fDate.value = d; }
    });
    document.getElementById('f-name').value = Session.user;

    CategoryCache.load().then(function (cats) {
      const catSel = document.getElementById('f-category');
      catSel.innerHTML = cats.length
        ? cats.map((c) => '<option value="' + c.name + '">' + c.name + '</option>').join('')
        : '<option value="">설정에서 항목을 먼저 추가해줘</option>';
      fillSubitems();
    });
    function fillSubitems() {
      const cat = document.getElementById('f-category').value;
      const subs = CategoryCache.subitemsOf(cat);
      document.getElementById('f-subitem').innerHTML = subs.length
        ? subs.map((s) => '<option value="' + s + '">' + s + '</option>').join('')
        : '<option value="">없음</option>';
    }
    document.getElementById('f-category').addEventListener('change', fillSubitems);

    document.getElementById('submit-btn').onclick = function () {
      const payload = {
        date: fDate.value,
        category: document.getElementById('f-category').value,
        subitem: document.getElementById('f-subitem').value,
        name: document.getElementById('f-name').value,
        place: document.getElementById('f-place').value.trim(),
        amount: document.getElementById('f-amount').value
      };
      if (!payload.category) { showToast('항목을 먼저 설정에서 추가해줘'); return; }
      if (!payload.amount || Number(payload.amount) <= 0) { showToast('금액을 입력해줘'); return; }
      const btn = document.getElementById('submit-btn');
      btn.disabled = true;
      Api.addExpense(payload).then(function () {
        showToast('제출 완료!');
        recentLog.unshift(payload);
        recentLog = recentLog.slice(0, 10);
        renderRecentLog();
        document.getElementById('f-place').value = '';
        document.getElementById('f-amount').value = '';
      }).catch(function (err) { showToast('오류: ' + err.message); })
        .finally(function () { btn.disabled = false; });
    };
    renderRecentLog();
  }

  function renderRecentLog() {
    const box = document.getElementById('recent-log-list');
    if (!box) return;
    if (!recentLog.length) { box.className = 'empty-state'; box.textContent = '아직 없음'; return; }
    box.className = '';
    box.innerHTML = recentLog.map((x) =>
      '<div class="recent-item"><span>' + x.date + ' · ' + x.category + (x.subitem ? '/' + x.subitem : '') + '</span><strong>' + formatWon(x.amount) + '</strong></div>'
    ).join('');
  }

  /* ---------------- 열람 ---------------- */
  let currentFilters = {};

  function renderBrowseView() {
    const el = document.getElementById('view-browse');
    el.innerHTML =
      '<h1 class="view-title">🔍 지출 열람</h1>' +
      '<div class="browse-toolbar"><input type="text" id="ft-keyword" placeholder="항목/지출처 검색"><button class="btn filter-toggle-btn" id="open-filter">필터</button></div>' +
      '<div class="summary-bar">' +
      '  <div class="card summary-card"><div class="label">총 지출</div><div class="value" id="sum-total">-</div></div>' +
      '  <div class="card summary-card"><div class="label">건수</div><div class="value" id="sum-count">-</div></div>' +
      '</div>' +
      '<div id="expense-list"></div>';

    document.getElementById('ft-keyword').addEventListener('change', function () {
      currentFilters.keyword = this.value.trim();
      loadExpenses();
    });
    document.getElementById('open-filter').onclick = openFilterSheet;
    loadExpenses();
  }

  function openFilterSheet() {
    const backdrop = document.getElementById('filter-sheet');
    const box = document.getElementById('filter-sheet-box');
    box.innerHTML =
      '<div class="sheet-handle"></div>' +
      '<h3 style="margin-top:0">필터</h3>' +
      '<div class="field"><label>시작일</label><input type="date" id="ft-from" value="' + (currentFilters.dateFrom || '') + '"></div>' +
      '<div class="field"><label>종료일</label><input type="date" id="ft-to" value="' + (currentFilters.dateTo || '') + '"></div>' +
      '<div class="field"><label>이름</label><select id="ft-name"><option value="">전체</option>' + USERS.map((u) => '<option value="' + u + '"' + (currentFilters.name === u ? ' selected' : '') + '>' + u + '</option>').join('') + '</select></div>' +
      '<div class="field"><label>항목</label><select id="ft-category"><option value="">전체</option></select></div>' +
      '<div class="field"><label>세부항목</label><select id="ft-subitem"><option value="">전체</option></select></div>' +
      '<div class="row2" style="display:grid;grid-template-columns:1fr 1fr;gap:12px">' +
      '<div class="field"><label>최소 금액</label><input type="number" id="ft-min" value="' + (currentFilters.amountMin || '') + '"></div>' +
      '<div class="field"><label>최대 금액</label><input type="number" id="ft-max" value="' + (currentFilters.amountMax || '') + '"></div>' +
      '</div>' +
      '<div style="display:flex;gap:8px;margin-top:6px">' +
      '<button class="btn btn-ghost" id="ft-reset" style="flex:1">초기화</button>' +
      '<button class="btn btn-primary" id="ft-apply" style="flex:1">적용</button>' +
      '</div>';

    CategoryCache.load().then(function (cats) {
      const catSel = document.getElementById('ft-category');
      catSel.insertAdjacentHTML('beforeend', cats.map((c) => '<option value="' + c.name + '"' + (currentFilters.category === c.name ? ' selected' : '') + '>' + c.name + '</option>').join(''));
      catSel.addEventListener('change', function () {
        const subs = CategoryCache.subitemsOf(this.value);
        document.getElementById('ft-subitem').innerHTML = '<option value="">전체</option>' + subs.map((s) => '<option value="' + s + '">' + s + '</option>').join('');
      });
    });

    document.getElementById('ft-reset').onclick = function () {
      currentFilters = { keyword: currentFilters.keyword };
      backdrop.classList.remove('show');
      loadExpenses();
    };
    document.getElementById('ft-apply').onclick = function () {
      currentFilters.dateFrom = document.getElementById('ft-from').value;
      currentFilters.dateTo = document.getElementById('ft-to').value;
      currentFilters.name = document.getElementById('ft-name').value;
      currentFilters.category = document.getElementById('ft-category').value;
      currentFilters.subitem = document.getElementById('ft-subitem').value;
      currentFilters.amountMin = document.getElementById('ft-min').value;
      currentFilters.amountMax = document.getElementById('ft-max').value;
      backdrop.classList.remove('show');
      loadExpenses();
    };
    backdrop.classList.add('show');
    backdrop.onclick = function (e) { if (e.target === backdrop) backdrop.classList.remove('show'); };
  }

  function loadExpenses() {
    Promise.all([Api.getExpenses(currentFilters), Api.getSummary(currentFilters)]).then(function (res) {
      const list = res[0].expenses || [];
      const summary = res[1];
      document.getElementById('sum-total').textContent = formatWon(summary.total);
      document.getElementById('sum-count').textContent = summary.count + '건';
      const box = document.getElementById('expense-list');
      if (!list.length) { box.innerHTML = '<div class="empty-state">조건에 맞는 내역이 없어</div>'; return; }
      box.innerHTML = list.map((x) =>
        '<div class="card expense-card">' +
        '  <div class="top-row"><span class="cat-tag">' + x.category + (x.subitem ? ' · ' + x.subitem : '') + '</span><span class="amt">' + formatWon(x.amount) + '</span></div>' +
        '  <div class="meta">' + x.date + ' · ' + x.name + ' · ' + (x.place || '-') + '</div>' +
        '  <div class="bottom-row"><span></span><span class="row-actions"><button data-edit="' + x.id + '">✏️ 수정</button><button data-del="' + x.id + '">🗑️ 삭제</button></span></div>' +
        '</div>'
      ).join('');
      box.querySelectorAll('[data-edit]').forEach((b) => b.onclick = () => openEditSheet(list.find((x) => x.id === Number(b.getAttribute('data-edit')))));
      box.querySelectorAll('[data-del]').forEach((b) => b.onclick = () => {
        if (!confirm('이 내역을 삭제할까?')) return;
        Api.deleteExpense(Number(b.getAttribute('data-del'))).then(() => { showToast('삭제됨'); loadExpenses(); });
      });
    });
  }

  function openEditSheet(item) {
    if (!item) return;
    CategoryCache.load().then(function (cats) {
      const backdrop = document.getElementById('edit-sheet');
      const box = document.getElementById('edit-sheet-box');
      box.innerHTML =
        '<div class="sheet-handle"></div>' +
        '<h3 style="margin-top:0">내역 수정</h3>' +
        '<div class="field"><label>날짜</label><input type="date" id="e-date" value="' + item.date + '"></div>' +
        '<div class="field"><label>항목</label><select id="e-category">' + cats.map((c) => '<option value="' + c.name + '"' + (c.name === item.category ? ' selected' : '') + '>' + c.name + '</option>').join('') + '</select></div>' +
        '<div class="field"><label>세부항목</label><select id="e-subitem"></select></div>' +
        '<div class="field"><label>이름</label><select id="e-name">' + USERS.map((u) => '<option value="' + u + '"' + (u === item.name ? ' selected' : '') + '>' + u + '</option>').join('') + '</select></div>' +
        '<div class="field"><label>지출처</label><input type="text" id="e-place" value="' + (item.place || '') + '"></div>' +
        '<div class="field"><label>금액</label><input type="number" id="e-amount" value="' + item.amount + '"></div>' +
        '<div style="display:flex;gap:8px;margin-top:10px">' +
        '<button class="btn btn-ghost" id="e-cancel" style="flex:1">취소</button>' +
        '<button class="btn btn-primary" id="e-save" style="flex:1">저장</button>' +
        '</div>';
      function fillSub() {
        const subs = CategoryCache.subitemsOf(document.getElementById('e-category').value);
        document.getElementById('e-subitem').innerHTML = subs.map((s) => '<option value="' + s + '"' + (s === item.subitem ? ' selected' : '') + '>' + s + '</option>').join('') || '<option value="">없음</option>';
      }
      fillSub();
      document.getElementById('e-category').addEventListener('change', fillSub);
      backdrop.classList.add('show');
      backdrop.onclick = function (e) { if (e.target === backdrop) backdrop.classList.remove('show'); };
      document.getElementById('e-cancel').onclick = () => backdrop.classList.remove('show');
      document.getElementById('e-save').onclick = function () {
        const payload = {
          date: document.getElementById('e-date').value,
          category: document.getElementById('e-category').value,
          subitem: document.getElementById('e-subitem').value,
          name: document.getElementById('e-name').value,
          place: document.getElementById('e-place').value.trim(),
          amount: document.getElementById('e-amount').value
        };
        Api.updateExpense(item.id, payload).then(function () {
          backdrop.classList.remove('show');
          showToast('수정됨');
          loadExpenses();
        });
      };
    });
  }

  /* ---------------- 설정 ---------------- */
  function renderSettingsView() {
    const el = document.getElementById('view-settings');
    el.innerHTML =
      '<h1 class="view-title">⚙️ 설정</h1>' +
      '<div class="card" style="padding:16px;margin-bottom:16px;">' +
      '  <div class="add-inline"><input type="text" id="new-cat" placeholder="새 항목 이름"><button class="btn btn-primary" id="add-cat-btn">+ 추가</button></div>' +
      '</div>' +
      '<div id="cat-list"></div>' +
      '<div class="card" style="padding:16px;margin-top:18px;">' +
      '  <h3 style="margin-top:0;font-size:13px;color:var(--text-mute)">색상 테마</h3>' +
      '  <div class="theme-grid" id="theme-grid"></div>' +
      '</div>';

    document.getElementById('add-cat-btn').onclick = function () {
      const v = document.getElementById('new-cat').value.trim();
      if (!v) return;
      Api.addCategory(v).then(function (res) {
        CategoryCache.data = res.categories;
        document.getElementById('new-cat').value = '';
        renderCatList();
      });
    };

    function renderCatList() {
      const box = document.getElementById('cat-list');
      const cats = CategoryCache.data;
      if (!cats.length) { box.innerHTML = '<div class="empty-state">아직 항목이 없어. 위에서 추가해줘.</div>'; return; }
      box.innerHTML = cats.map((c) =>
        '<div class="card category-card">' +
        '  <div class="cat-head"><strong>' + c.name + '</strong><button class="btn btn-ghost" data-delcat="' + c.name + '">삭제</button></div>' +
        '  <div class="subitem-row">' + (c.subitems.length ? c.subitems.map((s) => '<span class="pill">' + s + ' <span data-delsub="' + c.name + '|' + s + '" style="cursor:pointer">✕</span></span>').join('') : '<span style="font-size:12px;color:var(--text-mute)">세부항목 없음</span>') + '</div>' +
        '  <div class="add-inline"><input type="text" placeholder="세부항목 추가" data-subinput="' + c.name + '"><button class="btn" data-addsub="' + c.name + '">추가</button></div>' +
        '</div>'
      ).join('');

      box.querySelectorAll('[data-delcat]').forEach((b) => b.onclick = function () {
        if (!confirm('"' + b.getAttribute('data-delcat') + '" 항목과 세부항목을 모두 삭제할까?')) return;
        Api.deleteCategory(b.getAttribute('data-delcat')).then((res) => { CategoryCache.data = res.categories; renderCatList(); });
      });
      box.querySelectorAll('[data-delsub]').forEach((b) => b.onclick = function () {
        const [cat, sub] = b.getAttribute('data-delsub').split('|');
        Api.deleteSubitem(cat, sub).then((res) => { CategoryCache.data = res.categories; renderCatList(); });
      });
      box.querySelectorAll('[data-addsub]').forEach((b) => b.onclick = function () {
        const cat = b.getAttribute('data-addsub');
        const input = box.querySelector('[data-subinput="' + cat + '"]');
        const v = input.value.trim();
        if (!v) return;
        Api.addSubitem(cat, v).then((res) => { CategoryCache.data = res.categories; renderCatList(); });
      });
    }

    CategoryCache.load(true).then(renderCatList);

    const themeBox = document.getElementById('theme-grid');
    const curTheme = localStorage.getItem('ledger_theme_' + Session.user) || 'sage';
    themeBox.innerHTML = THEMES.map((t) =>
      '<div class="theme-swatch' + (t.id === curTheme ? ' selected' : '') + '" data-theme="' + t.id + '">' +
      '<div class="swatch-dots theme-' + t.id + '"><span style="background:var(--primary)"></span><span style="background:var(--surface-2)"></span><span style="background:var(--accent)"></span></div>' +
      t.label + '</div>'
    ).join('');
    themeBox.querySelectorAll('[data-theme]').forEach((sw) => sw.onclick = function () {
      const id = sw.getAttribute('data-theme');
      applyTheme(id);
      Api.setTheme(Session.user, id).then(() => showToast('테마 저장됨'));
      themeBox.querySelectorAll('.theme-swatch').forEach((s) => s.classList.remove('selected'));
      sw.classList.add('selected');
    });
  }

  renderSubmitView();
})();
