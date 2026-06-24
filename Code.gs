/**
 * 마리 & 뱅스 가계부 — Apps Script 백엔드
 * 스프레드시트 하나를 데이터 소스로 쓰고, GitHub Pages 프론트엔드의 fetch 호출을 JSON으로 응답한다.
 */

const SS_ID = '1h6j5CfjjTfw-xsbh8cThnPH9Cg4Otl3KaICZYIOjMiA';
const SHEET_EXPENSE = '지출내역';
const SHEET_CATEGORY = '항목설정';
const SHEET_USER = '사용자설정';

const EXPENSE_HEADERS = ['타임스탬프', '날짜', '항목', '세부항목', '이름', '지출처', '금액'];
const CATEGORY_HEADERS = ['항목', '세부항목'];
const USER_HEADERS = ['사용자', '테마'];

function getSS_() {
  return SpreadsheetApp.openById(SS_ID);
}

function ensureSheet_(name, headers) {
  const ss = getSS_();
  let sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
  } else if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
  }
  return sheet;
}

function norm_(s) {
  return (s === null || s === undefined) ? '' : String(s).trim().normalize('NFC');
}

function doGet(e) {
  const action = e && e.parameter && e.parameter.action;

  if (!action) {
    return ContentService.createTextOutput('마리&뱅스 가계부 API가 실행 중입니다.');
  }

  let data;
  try {
    const p = e.parameter;
    if (action === 'getCategories') data = getCategories();
    else if (action === 'addCategory') data = addCategory(p.category);
    else if (action === 'deleteCategory') data = deleteCategory(p.category);
    else if (action === 'addSubitem') data = addSubitem(p.category, p.subitem);
    else if (action === 'deleteSubitem') data = deleteSubitem(p.category, p.subitem);
    else if (action === 'addExpense') data = addExpense(JSON.parse(p.payload));
    else if (action === 'getExpenses') data = getExpenses(JSON.parse(p.filters || '{}'));
    else if (action === 'updateExpense') data = updateExpense(Number(p.id), JSON.parse(p.payload));
    else if (action === 'deleteExpense') data = deleteExpense(Number(p.id));
    else if (action === 'getTheme') data = getTheme(p.user);
    else if (action === 'setTheme') data = setTheme(p.user, p.theme);
    else if (action === 'getSummary') data = getSummary(JSON.parse(p.filters || '{}'));
    else data = { error: 'unknown action: ' + action };
  } catch (err) {
    data = { error: err.toString() };
  }

  return ContentService.createTextOutput(JSON.stringify(data))
    .setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  return doGet(e);
}

/* ---------------- 항목설정 ---------------- */

function getCategories() {
  const sheet = ensureSheet_(SHEET_CATEGORY, CATEGORY_HEADERS);
  const last = sheet.getLastRow();
  if (last < 2) return { categories: [] };
  const rows = sheet.getRange(2, 1, last - 1, 2).getValues();
  const map = {};
  const order = [];
  rows.forEach(function (r) {
    const cat = norm_(r[0]);
    const sub = norm_(r[1]);
    if (!cat) return;
    if (!map[cat]) {
      map[cat] = [];
      order.push(cat);
    }
    if (sub && map[cat].indexOf(sub) === -1) map[cat].push(sub);
  });
  return { categories: order.map(function (c) { return { name: c, subitems: map[c] }; }) };
}

function addCategory(category) {
  category = norm_(category);
  if (!category) throw new Error('항목 이름을 입력해주세요.');
  const sheet = ensureSheet_(SHEET_CATEGORY, CATEGORY_HEADERS);
  const last = sheet.getLastRow();
  if (last >= 2) {
    const existing = sheet.getRange(2, 1, last - 1, 1).getValues().map(function (r) { return norm_(r[0]); });
    if (existing.indexOf(category) !== -1) return getCategories();
  }
  sheet.appendRow([category, '']);
  return getCategories();
}

function deleteCategory(category) {
  category = norm_(category);
  const sheet = ensureSheet_(SHEET_CATEGORY, CATEGORY_HEADERS);
  const last = sheet.getLastRow();
  if (last >= 2) {
    const values = sheet.getRange(2, 1, last - 1, 2).getValues();
    for (let i = values.length - 1; i >= 0; i--) {
      if (norm_(values[i][0]) === category) sheet.deleteRow(i + 2);
    }
  }
  return getCategories();
}

function addSubitem(category, subitem) {
  category = norm_(category);
  subitem = norm_(subitem);
  if (!category || !subitem) throw new Error('항목과 세부항목을 모두 입력해주세요.');
  const sheet = ensureSheet_(SHEET_CATEGORY, CATEGORY_HEADERS);
  const last = sheet.getLastRow();
  let blankRowForCat = -1;
  if (last >= 2) {
    const values = sheet.getRange(2, 1, last - 1, 2).getValues();
    for (let i = 0; i < values.length; i++) {
      if (norm_(values[i][0]) === category) {
        if (norm_(values[i][1]) === subitem) return getCategories();
        if (norm_(values[i][1]) === '' && blankRowForCat === -1) blankRowForCat = i + 2;
      }
    }
  }
  if (blankRowForCat !== -1) {
    sheet.getRange(blankRowForCat, 2).setValue(subitem);
  } else {
    sheet.appendRow([category, subitem]);
  }
  return getCategories();
}

function deleteSubitem(category, subitem) {
  category = norm_(category);
  subitem = norm_(subitem);
  const sheet = ensureSheet_(SHEET_CATEGORY, CATEGORY_HEADERS);
  const last = sheet.getLastRow();
  if (last >= 2) {
    const values = sheet.getRange(2, 1, last - 1, 2).getValues();
    for (let i = values.length - 1; i >= 0; i--) {
      if (norm_(values[i][0]) === category && norm_(values[i][1]) === subitem) sheet.deleteRow(i + 2);
    }
  }
  return getCategories();
}

/* ---------------- 지출내역 ---------------- */

function addExpense(payload) {
  const sheet = ensureSheet_(SHEET_EXPENSE, EXPENSE_HEADERS);
  const amount = Number(payload.amount) || 0;
  sheet.appendRow([
    new Date(),
    norm_(payload.date),
    norm_(payload.category),
    norm_(payload.subitem),
    norm_(payload.name),
    norm_(payload.place),
    amount
  ]);
  return { ok: true };
}

function rowToExpense_(row, idx) {
  return {
    id: idx,
    timestamp: row[0] instanceof Date ? row[0].toISOString() : String(row[0]),
    date: norm_(row[1]),
    category: norm_(row[2]),
    subitem: norm_(row[3]),
    name: norm_(row[4]),
    place: norm_(row[5]),
    amount: Number(row[6]) || 0
  };
}

function getExpenses(filters) {
  filters = filters || {};
  const sheet = ensureSheet_(SHEET_EXPENSE, EXPENSE_HEADERS);
  const last = sheet.getLastRow();
  if (last < 2) return { expenses: [] };
  const values = sheet.getRange(2, 1, last - 1, 7).getValues();
  let list = values.map(function (r, i) { return rowToExpense_(r, i + 2); });

  if (filters.name) list = list.filter(function (x) { return x.name === filters.name; });
  if (filters.category) list = list.filter(function (x) { return x.category === filters.category; });
  if (filters.subitem) list = list.filter(function (x) { return x.subitem === filters.subitem; });
  if (filters.place) list = list.filter(function (x) { return x.place.indexOf(filters.place) !== -1; });
  if (filters.dateFrom) list = list.filter(function (x) { return x.date >= filters.dateFrom; });
  if (filters.dateTo) list = list.filter(function (x) { return x.date <= filters.dateTo; });
  if (filters.amountMin !== undefined && filters.amountMin !== '' && filters.amountMin !== null)
    list = list.filter(function (x) { return x.amount >= Number(filters.amountMin); });
  if (filters.amountMax !== undefined && filters.amountMax !== '' && filters.amountMax !== null)
    list = list.filter(function (x) { return x.amount <= Number(filters.amountMax); });
  if (filters.keyword) {
    const kw = norm_(filters.keyword);
    list = list.filter(function (x) {
      return (x.category + x.subitem + x.place).indexOf(kw) !== -1;
    });
  }

  list.sort(function (a, b) { return b.date.localeCompare(a.date) || b.id - a.id; });
  return { expenses: list };
}

function updateExpense(id, payload) {
  const sheet = ensureSheet_(SHEET_EXPENSE, EXPENSE_HEADERS);
  if (!id || id < 2 || id > sheet.getLastRow()) throw new Error('잘못된 항목입니다.');
  const amount = Number(payload.amount) || 0;
  sheet.getRange(id, 2, 1, 6).setValues([[
    norm_(payload.date), norm_(payload.category), norm_(payload.subitem),
    norm_(payload.name), norm_(payload.place), amount
  ]]);
  return { ok: true };
}

function deleteExpense(id) {
  const sheet = ensureSheet_(SHEET_EXPENSE, EXPENSE_HEADERS);
  if (!id || id < 2 || id > sheet.getLastRow()) throw new Error('잘못된 항목입니다.');
  sheet.deleteRow(id);
  return { ok: true };
}

function getSummary(filters) {
  const list = getExpenses(filters).expenses;
  const total = list.reduce(function (s, x) { return s + x.amount; }, 0);
  const byCategory = {};
  const byName = {};
  list.forEach(function (x) {
    byCategory[x.category] = (byCategory[x.category] || 0) + x.amount;
    byName[x.name] = (byName[x.name] || 0) + x.amount;
  });
  return { total: total, count: list.length, byCategory: byCategory, byName: byName };
}

/* ---------------- 사용자설정(테마) ---------------- */

function getTheme(user) {
  user = norm_(user);
  const sheet = ensureSheet_(SHEET_USER, USER_HEADERS);
  const last = sheet.getLastRow();
  if (last >= 2) {
    const values = sheet.getRange(2, 1, last - 1, 2).getValues();
    for (let i = 0; i < values.length; i++) {
      if (norm_(values[i][0]) === user) return { theme: norm_(values[i][1]) || 'sage' };
    }
  }
  return { theme: 'sage' };
}

function setTheme(user, theme) {
  user = norm_(user);
  theme = norm_(theme);
  const sheet = ensureSheet_(SHEET_USER, USER_HEADERS);
  const last = sheet.getLastRow();
  if (last >= 2) {
    const values = sheet.getRange(2, 1, last - 1, 1).getValues();
    for (let i = 0; i < values.length; i++) {
      if (norm_(values[i][0]) === user) {
        sheet.getRange(i + 2, 2).setValue(theme);
        return { ok: true };
      }
    }
  }
  sheet.appendRow([user, theme]);
  return { ok: true };
}
