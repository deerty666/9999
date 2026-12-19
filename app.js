(() => {
"use strict";

/* مفتاح التخزين نفسه كما كان، حتى تبقى بيانات الجهاز الحالي */
const KEY = "deerty_driver_accounts_v2";

const DEFAULT_ITEMS = [
  { id: "base_001", name: "ربع دجاج رز شعبي", price: 8.50 },
  { id: "base_002", name: "ربع دجاج رز بشاور", price: 9 },
  { id: "base_022", name: "ربع مضغوط", price: 9 },
  { id: "base_012", name: "نص دجاج رز شعبي", price: 17 },
  { id: "base_003", name: "نص مضغوط", price: 18 },
  { id: "base_004", name: "نص دجاج رز بشاور", price: 18 },
  { id: "base_013", name: "نفر رز سادة", price: 8 },
  { id: "base_005", name: "ببسي صغير", price: 3 },
  { id: "base_006", name: "ببسي وسط", price: 5 },
  { id: "base_007", name: "ببسي كبير", price: 9 },
  { id: "base_0153", name: "كرتون ماء كاسات", price: 8 },
  { id: "base_014", name: "زبادي", price: 2 },
  { id: "base_008", name: "مشكل خضار", price: 8 },
  { id: "base_009", name: "مشكل فرن", price: 8 },
  { id: "base_010", name: "مسقع", price: 10 },
  { id: "base_011", name: "لبن وسط", price: 7 }
];

/* تصحيح إملائي للأسماء القديمة فقط، دون لمس السعر أو الحالة */
const NAME_FIXES = {
  "ربع مظغوط": "ربع مضغوط",
  "نفررز ساده": "نفر رز سادة",
  "كرتون ماءكاسات": "كرتون ماء كاسات"
};

const $ = id => document.getElementById(id);
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const money = n => `${Number(n || 0).toLocaleString("en-US", {
  minimumFractionDigits: 2, maximumFractionDigits: 2
})} ر.س`;
const uid = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
}[c]));
const normName = s => String(s || "").trim().replace(/\s+/g, " ").toLowerCase();

function defaultDB() {
  return {
    drivers: [],
    items: DEFAULT_ITEMS.map(i => ({ ...i, inactive: false, isDefault: true })),
    invoices: [],
    dayStarted: today(),
    baseItemsSeeded: true,
    nextInvoiceNumber: 1,
    adminPinHash: ""
  };
}

function sanitizeDB(x) {
  if (!x || !Array.isArray(x.drivers) || !Array.isArray(x.items) || !Array.isArray(x.invoices)) return null;
  const num = v => (Number.isFinite(Number(v)) ? Number(v) : 0);
  const drivers = x.drivers.filter(d => d && d.id && d.name).map(d => ({
    id: String(d.id), name: String(d.name).trim(), phone: String(d.phone || ""), inactive: !!d.inactive
  }));
  const items = x.items.filter(i => i && i.id && i.name).map(i => {
    let name = String(i.name).trim().replace(/\s+/g, " ");
    if (NAME_FIXES[name]) name = NAME_FIXES[name];
    return { id: String(i.id), name, price: Math.max(0, num(i.price)), inactive: !!i.inactive, isDefault: !!i.isDefault };
  });
  const invoices = x.invoices.filter(v => v && v.id && Array.isArray(v.items)).map(v => ({
    id: String(v.id),
    number: String(v.number || ""),
    date: /^\d{4}-\d{2}-\d{2}$/.test(v.date) ? v.date : today(),
    driverId: String(v.driverId || ""),
    items: v.items.filter(l => l && l.name).map(l => ({
      itemId: String(l.itemId || ""), name: String(l.name).trim(),
      price: Math.max(0, num(l.price)), qty: Math.max(0, Math.round(num(l.qty)))
    })).filter(l => l.qty > 0),
    notes: String(v.notes || ""),
    createdAt: num(v.createdAt) || Date.now(),
    updatedAt: num(v.updatedAt) || num(v.createdAt) || Date.now(),
    archived: !!v.archived, cancelled: !!v.cancelled
  }));
  /* الترقيم الجديد DF-000001: نتجاهل أرقام النظام القديم (DF- وبعدها 8 أرقام من الوقت)
     حتى لا يبدأ الترقيم من رقم ضخم، ونصلح أي قيمة ضخمة حُفظت قبل هذا الإصلاح */
  let next = 1;
  const storedNext = Math.round(num(x.nextInvoiceNumber));
  if (storedNext >= 1 && storedNext <= 999999) next = storedNext;
  for (const inv of invoices) {
    const m = String(inv.number).trim().match(/^DF-(\d{1,6})$/);
    if (m) next = Math.max(next, Number(m[1]) + 1);
  }
  return {
    drivers, items, invoices,
    dayStarted: x.dayStarted || today(),
    baseItemsSeeded: !!x.baseItemsSeeded,
    nextInvoiceNumber: next,
    adminPinHash: typeof x.adminPinHash === "string" ? x.adminPinHash : ""
  };
}

function loadDB() {
  const raw = localStorage.getItem(KEY);
  if (!raw) return defaultDB();
  try {
    const clean = sanitizeDB(JSON.parse(raw));
    if (!clean) throw new Error("invalid shape");
    /* إضافة الأصناف الأساسية الناقصة مرة واحدة فقط، دون استبدال أي تعديل أو صنف مضاف */
    if (!clean.baseItemsSeeded) {
      for (const base of DEFAULT_ITEMS) {
        if (!clean.items.some(i => i.id === base.id)) {
          clean.items.push({ ...base, inactive: false, isDefault: true });
        }
      }
      clean.baseItemsSeeded = true;
    }
    localStorage.setItem(KEY, JSON.stringify(clean));
    return clean;
  } catch (e) {
    /* حفظ النسخة التالفة جانبًا قبل أي كتابة جديدة، حتى لا تضيع إمكانية الاسترجاع */
    try {
      localStorage.setItem(KEY + "_corrupt_backup_" + Date.now(), raw);
    } catch (_) {}
    setTimeout(() => toast("تنبيه: وُجدت بيانات تالفة وحُفظت نسخة منها جانبًا. استعد نسخة احتياطية إن وُجدت."), 600);
    return defaultDB();
  }
}

let db = loadDB();
let draft = [];

function saveDB() {
  localStorage.setItem(KEY, JSON.stringify(db));
  renderAll();
}

function toast(msg) {
  const t = $("toast");
  if (!t) return;
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(toast._timer);
  toast._timer = setTimeout(() => t.classList.remove("show"), 3200);
}

/* ---------- رمز الإدارة ---------- */
async function hashPin(pin) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("deerty:" + pin));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");
}
let adminUnlocked = sessionStorage.getItem("deerty_admin_unlocked") === "1";

async function requireAdmin(actionLabel) {
  if (adminUnlocked) return true;
  if (!db.adminPinHash) {
    const pin = prompt(`عيّن رمز إدارة لحماية ${actionLabel} (4 أرقام أو أكثر). سيُطلب عند العمليات الحساسة فقط:`);
    if (pin === null) return false;
    if (pin.trim().length < 4) { toast("الرمز قصير، اختر 4 خانات أو أكثر."); return false; }
    const again = prompt("أعد إدخال رمز الإدارة للتأكيد:");
    if (again !== pin) { toast("الرمزان غير متطابقين."); return false; }
    db.adminPinHash = await hashPin(pin.trim());
    localStorage.setItem(KEY, JSON.stringify(db));
    adminUnlocked = true;
    sessionStorage.setItem("deerty_admin_unlocked", "1");
    toast("تم تعيين رمز الإدارة. احفظه عندك، لا يمكن استرجاعه من البرنامج.");
    return true;
  }
  const pin = prompt(`أدخل رمز الإدارة لمتابعة ${actionLabel}:`);
  if (pin === null) return false;
  if (await hashPin(pin.trim()) !== db.adminPinHash) { toast("رمز الإدارة غير صحيح."); return false; }
  adminUnlocked = true;
  sessionStorage.setItem("deerty_admin_unlocked", "1");
  return true;
}

$("adminPinBtn").onclick = async () => {
  if (!db.adminPinHash) { await requireAdmin("تعيين رمز الإدارة"); return; }
  if (!await requireAdmin("تغيير رمز الإدارة")) return;
  const pin = prompt("أدخل رمز الإدارة الجديد (4 خانات أو أكثر):");
  if (pin === null) return;
  if (pin.trim().length < 4) return toast("الرمز قصير.");
  const again = prompt("أعد إدخال الرمز الجديد:");
  if (again !== pin) return toast("الرمزان غير متطابقين.");
  db.adminPinHash = await hashPin(pin.trim());
  localStorage.setItem(KEY, JSON.stringify(db));
  toast("تم تغيير رمز الإدارة.");
};

/* ---------- أدوات الفواتير ---------- */
const driverLabel = id => db.drivers.find(x => x.id === id)?.name || "سائق محذوف/غير معروف";
const activeInvoices = () => db.invoices.filter(x => !x.cancelled);
const isToday = inv => inv.date === today() && !inv.archived;
const sumQty = lines => (lines || []).reduce((s, x) => s + Number(x.qty || 0), 0);
const invoiceTotal = inv => (inv.items || []).reduce((s, x) => s + Number(x.qty || 0) * Number(x.price || 0), 0);

function nav(page) {
  document.querySelectorAll(".page").forEach(x => x.classList.toggle("active", x.id === `page-${page}`));
  document.querySelectorAll(".tab").forEach(x => x.classList.toggle("active", x.dataset.page === page));
  if (page === "newInvoice") renderItemPicker();
  if (page === "reports") { fillReportDrivers(); renderReport(); }
  if (page === "archive") renderArchive();
}
document.querySelectorAll(".tab").forEach(b => b.addEventListener("click", () => nav(b.dataset.page)));
document.querySelectorAll("[data-go]").forEach(b => b.addEventListener("click", () => nav(b.dataset.go)));

function renderAll() {
  renderStats(); renderDrivers(); renderItems(); renderToday();
  renderItemPicker(); fillDriverSelects(); renderArchive();
  if ($("page-reports").classList.contains("active")) renderReport();
}

function renderStats() {
  const list = activeInvoices().filter(isToday);
  $("statDrivers").textContent = db.drivers.filter(x => !x.inactive).length;
  $("statInvoices").textContent = list.length;
  $("statQty").textContent = list.reduce((s, x) => s + sumQty(x.items), 0);
  $("statTotal").textContent = money(list.reduce((s, x) => s + invoiceTotal(x), 0));
}

function tableInvoices(list) {
  return `<table><thead><tr>
    <th>رقم الفاتورة</th><th>التاريخ</th><th>السائق</th><th>عدد الأصناف</th>
    <th>الإجمالي</th><th>الحالة</th><th>الإجراءات</th></tr></thead>
    <tbody>${list.map(inv => `<tr>
      <td>${esc(inv.number || String(inv.id).slice(-6))}</td>
      <td>${esc(inv.date)}</td>
      <td>${esc(driverLabel(inv.driverId))}</td>
      <td>${(inv.items || []).length} صنف / ${sumQty(inv.items)} كمية</td>
      <td>${money(invoiceTotal(inv))}</td>
      <td>${inv.cancelled ? "ملغاة" : inv.archived ? "أرشيف" : "فعالة"}</td>
      <td class="row-actions">
        <button class="btn small secondary" type="button" onclick="printSingle('${inv.id}')">طباعة</button>
        <button class="btn small secondary" type="button" onclick="editInvoice('${inv.id}')">تعديل</button>
        ${inv.cancelled ? "" : `<button class="btn small danger" type="button" onclick="cancelInvoice('${inv.id}')">إلغاء</button>`}
      </td></tr>`).join("")}</tbody></table>`;
}

function renderToday() {
  const list = activeInvoices().filter(isToday)
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  $("todayInvoices").innerHTML = list.length ? tableInvoices(list)
    : '<div class="empty">لا توجد فواتير صرف محفوظة لليوم.</div>';
}

function fillDriverSelects() {
  const active = db.drivers.filter(d => !d.inactive);
  const inv = $("invoiceDriver");
  if (inv) {
    const old = inv.value;
    inv.innerHTML = '<option value="">اختر السائق</option>' +
      active.map(d => `<option value="${esc(d.id)}">${esc(d.name)}</option>`).join("");
    if (active.some(d => d.id === old)) inv.value = old;
  }
  fillReportDrivers();
}

/* تقارير الماضي تشمل السائقين الموقوفين أيضًا */
function fillReportDrivers() {
  const el = $("reportDriver");
  if (!el) return;
  const old = el.value;
  el.innerHTML = '<option value="">اختر السائق</option>' + db.drivers.map(d =>
    `<option value="${esc(d.id)}">${esc(d.name)}${d.inactive ? " (موقوف)" : ""}</option>`).join("");
  if (db.drivers.some(d => d.id === old)) el.value = old;
  $("reportDriverWrap").classList.toggle("hidden", $("reportType").value === "all");
}

/* ---------- السائقون والأصناف ---------- */
function renderDrivers() {
  $("driversTable").innerHTML = db.drivers.length ? `<table><thead><tr>
    <th>السائق</th><th>الجوال</th><th>الحالة</th><th>الإجراءات</th></tr></thead>
    <tbody>${db.drivers.map(d => `<tr>
      <td>${esc(d.name)}</td><td>${esc(d.phone || "—")}</td>
      <td>${d.inactive ? "موقوف" : "نشط"}</td>
      <td class="row-actions">
        <button class="btn small secondary" type="button" onclick="editDriver('${d.id}')">تعديل</button>
        <button class="btn small secondary" type="button" onclick="toggleDriver('${d.id}')">${d.inactive ? "تفعيل" : "إيقاف"}</button>
      </td></tr>`).join("")}</tbody></table>`
    : '<div class="empty">أضف أسماء السائقين أولًا.</div>';
}

function renderItems() {
  $("itemsTable").innerHTML = db.items.length ? `<table><thead><tr>
    <th>الصنف</th><th>سعر الوحدة</th><th>الحالة</th><th>الإجراءات</th></tr></thead>
    <tbody>${db.items.map(i => `<tr>
      <td>📦 ${esc(i.name)}</td><td>${money(i.price)}</td>
      <td>${i.inactive ? "موقوف" : "نشط"}</td>
      <td class="row-actions">
        <button class="btn small secondary" type="button" onclick="editItem('${i.id}')">تعديل</button>
        <button class="btn small secondary" type="button" onclick="toggleItem('${i.id}')">${i.inactive ? "تفعيل" : "إيقاف"}</button>
      </td></tr>`).join("")}</tbody></table>`
    : '<div class="empty">أضف الأصناف وأسعارها.</div>';
}

$("driverForm").onsubmit = async e => {
  e.preventDefault();
  if (!await requireAdmin("إدارة السائقين")) return;
  const id = $("driverId").value;
  const name = $("driverName").value.trim().replace(/\s+/g, " ");
  if (!name) return;
  if (db.drivers.some(d => normName(d.name) === normName(name) && d.id !== id)) {
    return toast("اسم السائق موجود مسبقًا.");
  }
  if (id) {
    const d = db.drivers.find(x => x.id === id);
    if (!d) return;
    d.name = name; d.phone = $("driverPhone").value.trim();
  } else {
    db.drivers.push({ id: uid(), name, phone: $("driverPhone").value.trim(), inactive: false });
  }
  db.drivers.sort((a, b) => a.name.localeCompare(b.name, "ar"));
  saveDB();
  $("driverForm").reset(); $("driverId").value = "";
  $("driverSaveBtn").textContent = "إضافة سائق";
  $("driverCancelBtn").classList.add("hidden");
  toast("تم حفظ بيانات السائق");
};
$("driverCancelBtn").onclick = () => {
  $("driverForm").reset(); $("driverId").value = "";
  $("driverSaveBtn").textContent = "إضافة سائق";
  $("driverCancelBtn").classList.add("hidden");
};
window.editDriver = async id => {
  if (!await requireAdmin("تعديل السائقين")) return;
  const d = db.drivers.find(x => x.id === id);
  if (!d) return;
  $("driverId").value = id; $("driverName").value = d.name; $("driverPhone").value = d.phone || "";
  $("driverSaveBtn").textContent = "حفظ التعديل";
  $("driverCancelBtn").classList.remove("hidden");
  $("driverName").focus();
};
window.toggleDriver = async id => {
  if (!await requireAdmin("إيقاف/تفعيل السائقين")) return;
  const d = db.drivers.find(x => x.id === id);
  if (!d) return;
  d.inactive = !d.inactive;
  saveDB();
};

$("itemForm").onsubmit = async e => {
  e.preventDefault();
  if (!await requireAdmin("إدارة الأصناف والأسعار")) return;
  const id = $("itemId").value;
  const name = $("itemName").value.trim().replace(/\s+/g, " ");
  const price = Number($("itemPrice").value);
  if (!name || !Number.isFinite(price) || price < 0) return toast("أدخل اسم الصنف وسعرًا صحيحًا.");
  if (db.items.some(i => normName(i.name) === normName(name) && i.id !== id)) {
    return toast("اسم الصنف موجود مسبقًا، عدّل الصنف الموجود بدل إنشاء مكرر.");
  }
  if (id) {
    const it = db.items.find(x => x.id === id);
    if (!it) return;
    it.name = name; it.price = price;
  } else {
    db.items.push({ id: uid(), name, price, inactive: false });
  }
  saveDB();
  $("itemForm").reset(); $("itemId").value = "";
  $("itemSaveBtn").textContent = "إضافة صنف";
  $("itemCancelBtn").classList.add("hidden");
  toast("تم حفظ الصنف والسعر");
};
$("itemCancelBtn").onclick = () => {
  $("itemForm").reset(); $("itemId").value = "";
  $("itemSaveBtn").textContent = "إضافة صنف";
  $("itemCancelBtn").classList.add("hidden");
};
window.editItem = async id => {
  if (!await requireAdmin("تعديل الأصناف والأسعار")) return;
  const it = db.items.find(x => x.id === id);
  if (!it) return;
  $("itemId").value = id; $("itemName").value = it.name; $("itemPrice").value = it.price;
  $("itemSaveBtn").textContent = "حفظ التعديل";
  $("itemCancelBtn").classList.remove("hidden");
};
window.toggleItem = async id => {
  if (!await requireAdmin("إيقاف/تفعيل الأصناف")) return;
  const it = db.items.find(x => x.id === id);
  if (!it) return;
  it.inactive = !it.inactive;
  saveDB();
};

/* ---------- فاتورة الصرف ---------- */
function renderItemPicker() {
  const q = normName($("itemSearch")?.value || "");
  const items = db.items.filter(i => !i.inactive && (!q || normName(i.name).includes(q)));
  $("itemPicker").innerHTML = items.length ? items.map(i => `
    <button type="button" class="item-card" onclick="addDraftItem('${i.id}')">
      <span class="item-icon">＋</span><b>${esc(i.name)}</b><small>${money(i.price)}</small>
    </button>`).join("")
    : '<div class="empty">لا توجد أصناف مطابقة.</div>';
  renderDraft();
}
$("itemSearch").addEventListener("input", renderItemPicker);

window.addDraftItem = id => {
  const item = db.items.find(x => x.id === id);
  if (!item) return;
  if (draft.some(x => x.itemId === id)) return toast("الصنف موجود؛ عدّل الكمية في الجدول.");
  const qty = prompt(`أدخل كمية الصنف:\n${item.name}`, "1");
  if (qty === null) return;
  const quantity = Number(qty);
  if (qty.trim() === "" || !Number.isInteger(quantity) || quantity <= 0) {
    return toast("أدخل كمية صحيحة أكبر من صفر (عددًا صحيحًا).");
  }
  draft.push({ itemId: item.id, name: item.name, price: Number(item.price), qty: quantity });
  renderDraft();
  toast(`تمت إضافة ${item.name} × ${quantity}`);
};

function renderDraft() {
  $("invoiceLines").innerHTML = draft.length ? draft.map((x, i) => `<tr>
      <td>${esc(x.name)}</td>
      <td><input class="qty-input" type="number" min="1" step="1" inputmode="numeric"
        value="${esc(x.qty)}" oninput="changeQty(${i}, this.value)"></td>
      <td>${money(x.price)}</td>
      <td>${money(Number(x.qty || 0) * x.price)}</td>
      <td><button class="btn small danger" type="button" onclick="removeDraft(${i})">حذف</button></td>
    </tr>`).join("")
    : '<tr><td colspan="5" class="empty">اضغط على بطاقة الصنف لإضافته إلى الفاتورة.</td></tr>';
  $("invoiceTotal").textContent = money(draft.reduce((s, x) => s + Number(x.qty || 0) * x.price, 0));
}
window.changeQty = (i, v) => {
  if (!draft[i]) return;
  draft[i].qty = v;
  const row = $("invoiceLines").rows[i];
  if (row) row.cells[3].textContent = money(Number(v || 0) * draft[i].price);
  $("invoiceTotal").textContent = money(draft.reduce((s, x) => s + Number(x.qty || 0) * x.price, 0));
};
window.removeDraft = i => { draft.splice(i, 1); renderDraft(); };

function clearInvoiceForm() {
  draft = [];
  $("editInvoiceId").value = "";
  $("invoiceFormTitle").textContent = "فاتورة صرف جديدة";
  $("saveInvoiceBtn").textContent = "💾 حفظ الفاتورة وطباعتها";
  $("cancelEditBtn").classList.add("hidden");
  $("invoiceNotes").value = "";
  $("invoiceDate").value = today();
  renderDraft();
}
$("clearInvoiceBtn").onclick = clearInvoiceForm;
$("cancelEditBtn").onclick = clearInvoiceForm;

let savingInvoice = false;
$("saveInvoiceBtn").onclick = () => {
  if (savingInvoice) return;
  const driverId = $("invoiceDriver").value;
  const date = $("invoiceDate").value;
  if (!driverId) return toast("اختر السائق.");
  if (!date) return toast("حدد تاريخ الفاتورة.");
  for (const x of draft) {
    if (!Number.isInteger(Number(x.qty)) || Number(x.qty) <= 0) {
      return toast(`كمية «${x.name}» يجب أن تكون عددًا صحيحًا أكبر من صفر.`);
    }
  }
  const lines = draft.map(x => ({
    itemId: x.itemId, name: x.name, price: Number(x.price), qty: Number(x.qty)
  }));
  if (!lines.length) return toast("أضف صنفًا واحدًا على الأقل.");
  savingInvoice = true;
  try {
    const editId = $("editInvoiceId").value;
    const old = editId ? db.invoices.find(x => x.id === editId) : null;
    let number = old?.number;
    if (!number) {
      number = "DF-" + String(db.nextInvoiceNumber).padStart(6, "0");
      db.nextInvoiceNumber += 1;
    }
    const inv = {
      id: editId || uid(), number, date, driverId, items: lines,
      notes: $("invoiceNotes").value.trim(),
      createdAt: old?.createdAt || Date.now(), updatedAt: Date.now(),
      archived: old?.archived || false, cancelled: false
    };
    if (old) Object.assign(old, inv); else db.invoices.push(inv);
    saveDB();
    window.printSingle(inv.id);
    clearInvoiceForm();
    toast(old ? "تم تحديث الفاتورة وإرسالها للطباعة" : `تم حفظ الفاتورة ${number} وإرسالها للطباعة`);
    nav("dashboard");
  } finally {
    savingInvoice = false;
  }
};

window.editInvoice = id => {
  const inv = db.invoices.find(x => x.id === id);
  if (!inv) return;
  if (inv.cancelled && !confirm("هذه الفاتورة ملغاة. هل تريد إعادة فتحها للتعديل؟")) return;
  nav("newInvoice");
  $("editInvoiceId").value = inv.id;
  $("invoiceFormTitle").textContent = "تعديل فاتورة " + (inv.number || "");
  $("saveInvoiceBtn").textContent = "حفظ التعديلات وطباعتها";
  $("cancelEditBtn").classList.remove("hidden");
  if (![...$("invoiceDriver").options].some(o => o.value === inv.driverId)) {
    const opt = document.createElement("option");
    opt.value = inv.driverId;
    opt.textContent = driverLabel(inv.driverId) + " (موقوف)";
    $("invoiceDriver").appendChild(opt);
  }
  $("invoiceDriver").value = inv.driverId;
  $("invoiceDate").value = inv.date;
  $("invoiceNotes").value = inv.notes || "";
  draft = (inv.items || []).map(x => ({ ...x, qty: String(x.qty) }));
  renderDraft();
};

window.cancelInvoice = id => {
  const inv = db.invoices.find(x => x.id === id);
  if (!inv || inv.cancelled) return;
  if (!confirm(`هل تريد إلغاء الفاتورة ${inv.number || ""}؟ ستبقى في الأرشيف ولن تدخل في الإجماليات.`)) return;
  inv.cancelled = true;
  inv.updatedAt = Date.now();
  saveDB();
  toast("تم إلغاء الفاتورة مع الاحتفاظ بها");
};

/* ---------- التقارير ---------- */
$("reportType").onchange = () => { fillReportDrivers(); renderReport(); };
$("reportFrom").value = today();
$("reportTo").value = today();
$("showReportBtn").onclick = renderReport;

function filteredReportInvoices() {
  const from = $("reportFrom").value, to = $("reportTo").value;
  const type = $("reportType").value, driver = $("reportDriver").value;
  return activeInvoices()
    .filter(i => (!from || i.date >= from) && (!to || i.date <= to) &&
      (type === "all" || i.driverId === driver))
    .sort((a, b) => a.date.localeCompare(b.date) || (a.createdAt || 0) - (b.createdAt || 0));
}

function aggregate(invoices) {
  const map = new Map();
  for (const inv of invoices) {
    for (const x of (inv.items || [])) {
      const key = normName(x.name);
      const row = map.get(key) || { name: x.name || "صنف بدون اسم", qty: 0, total: 0, price: 0 };
      row.qty += Number(x.qty || 0);
      row.total += Number(x.qty || 0) * Number(x.price || 0);
      row.price = row.qty ? row.total / row.qty : 0;
      map.set(key, row);
    }
  }
  return [...map.values()].sort((a, b) => a.name.localeCompare(b.name, "ar"));
}

const reportDateText = () =>
  `من ${esc($("reportFrom").value || "البداية")} إلى ${esc($("reportTo").value || "اليوم")}`;

function reportCard(title, invoices, isAll = false) {
  const items = aggregate(invoices);
  const total = invoices.reduce((s, inv) => s + invoiceTotal(inv), 0);
  const qty = items.reduce((s, x) => s + x.qty, 0);
  const driverCount = new Set(invoices.map(i => i.driverId)).size;
  return `<div class="report-card">
    <div class="report-heading">
      <h2>مطاعم ومطابخ سحايب ديرتي</h2>
      <h3>${isAll ? "التقرير الموحد لجميع السائقين" : "كشف حساب صرف الأصناف"}</h3>
      <b>${isAll ? "جميع السائقين" : `السائق: ${esc(title)}`}</b>
      <p>${reportDateText()}</p>
    </div>
    <div class="report-summary">
      <span>عدد الفواتير: ${invoices.length}</span>
      <span>مجموع الكميات: ${qty}</span>
      <span>عدد السائقين: ${driverCount}</span>
    </div>
    <div class="table-wrap"><table>
      <thead><tr><th>الصنف</th><th>مجموع الكمية</th><th>متوسط سعر الوحدة</th><th>الإجمالي</th></tr></thead>
      <tbody>${items.map(x => `<tr><td>${esc(x.name)}</td><td>${x.qty}</td>
        <td>${money(x.price)}</td><td>${money(x.total)}</td></tr>`).join("")}</tbody>
    </table></div>
    <div class="report-total">الإجمالي النهائي: ${money(total)}</div>
    <details><summary>تفاصيل الفواتير (${invoices.length})</summary>
      <div class="table-wrap"><table>
        <thead><tr><th>رقم الفاتورة</th><th>التاريخ</th><th>السائق</th><th>الأصناف والكميات</th><th>الإجمالي</th></tr></thead>
        <tbody>${invoices.map(i => `<tr>
          <td>${esc(i.number || String(i.id).slice(-6))}</td><td>${esc(i.date)}</td>
          <td>${esc(driverLabel(i.driverId))}</td>
          <td>${(i.items || []).map(x => `${esc(x.name)}: ${Number(x.qty || 0)}`).join("، ")}</td>
          <td>${money(invoiceTotal(i))}</td></tr>`).join("")}</tbody>
      </table></div>
    </details></div>`;
}

function renderReport() {
  const from = $("reportFrom").value, to = $("reportTo").value;
  if (from && to && from > to) {
    $("reportOutput").innerHTML = '<div class="empty">تاريخ «من» أكبر من تاريخ «إلى»، صحّح الفترة.</div>';
    toast("تاريخ البداية أكبر من تاريخ النهاية.");
    return [];
  }
  const type = $("reportType").value;
  if (type === "driver" && !$("reportDriver").value) {
    $("reportOutput").innerHTML = '<div class="empty">اختر السائق لعرض كشف حسابه.</div>';
    return [];
  }
  const invoices = filteredReportInvoices();
  if (!invoices.length) {
    $("reportOutput").innerHTML = '<div class="empty">لا توجد فواتير فعالة ضمن الفترة المحددة.</div>';
    return [];
  }
  $("reportOutput").innerHTML = type === "all"
    ? reportCard("جميع السائقين", invoices, true)
    : reportCard(driverLabel($("reportDriver").value), invoices, false);
  return invoices;
}

/* ترويسة موحدة لطباعة الفاتورة وكشف الحساب */
const receiptHeader = title => `
    <div class="receipt-logo"><img src="./logo.png" alt="شعار مطاعم سحايب ديرتي"></div>
    <h2>مطاعم ومطابخ سحايب ديرتي</h2>
    <h3>${title}</h3>`;
const receiptFooter = `<div class="receipt-footer">شكرًا لتعاملكم مع ديرتي</div>`;
const printTimeText = ts => {
  const d = new Date(Number(ts) || Date.now());
  const h = d.getHours();
  const hh = h % 12 || 12;
  return `${hh}:${String(d.getMinutes()).padStart(2, "0")} ${h < 12 ? "صباحًا" : "مساءً"}`;
};
/* صندوق مدير الصالة مختصر: ملاحظة وكنسلة وتوقيع في ثلاثة أسطر */
const managerBox = withInvoiceNo => `
  <div class="manager-box">
    <div class="manager-title">ملاحظات مدير الصالة</div>
    <div class="manager-row"><span>الملاحظة:</span><span class="fill-line"></span></div>
    ${withInvoiceNo ? `<div class="manager-row"><span>رقم الفاتورة عند الكنسلة:</span><span class="fill-line"></span></div>` : ""}
    <div class="manager-row"><span>في حال الكنسلة — اسم المكنسل:</span><span class="fill-line"></span></div>
    <div class="manager-row"><span>توقيع مدير الصالة:</span><span class="fill-line"></span></div>
  </div>`;

function printNow() {
  const imgs = $("printArea").querySelectorAll("img");
  Promise.all([...imgs].map(img => (img.complete && img.naturalWidth > 0)
    ? Promise.resolve()
    : new Promise(res => { img.onload = res; img.onerror = res; setTimeout(res, 3000); })
  )).then(async () => {
    if (document.fonts?.ready) await document.fonts.ready;
    window.print();
  });
}

$("printReportBtn").onclick = () => {
  const invoices = renderReport();
  if (!invoices.length) return;
  const isAll = $("reportType").value === "all";
  const title = isAll ? "جميع السائقين" : driverLabel($("reportDriver").value);
  const items = aggregate(invoices);
  const total = invoices.reduce((s, inv) => s + invoiceTotal(inv), 0);
  const qty = items.reduce((s, x) => s + x.qty, 0);
  const driverCount = new Set(invoices.map(i => i.driverId)).size;
  $("printArea").innerHTML = `<div class="receipt">
    ${receiptHeader(isAll ? "التقرير الموحد لجميع السائقين" : "كشف حساب صرف الأصناف")}
    <div class="receipt-meta">
      <div><span>${isAll ? "النطاق" : "السائق"}:</span><b>${isAll ? "جميع السائقين" : esc(title)}</b></div>
      <div><span>وقت الطباعة:</span><b>${printTimeText(Date.now())}</b></div>
      <div class="meta-wide"><span>الفترة:</span><b>${reportDateText()}</b></div>
      <div><span>عدد الفواتير:</span><b>${invoices.length}</b></div>
      ${isAll ? `<div><span>عدد السائقين:</span><b>${driverCount}</b></div>` : ""}
    </div>
    <table><thead><tr><th>الصنف</th><th>كمية</th><th>متوسط السعر</th><th>الإجمالي</th></tr></thead>
    <tbody>${items.map(x => `<tr><td>${esc(x.name)}</td><td class="num">${x.qty}</td>
      <td class="num">${Number(x.price).toFixed(2)}</td><td class="num">${Number(x.total).toFixed(2)}</td></tr>`).join("")}</tbody></table>
    <div class="qty-row"><span>مجموع الكميات</span><b>${qty}</b></div>
    <div class="grand">الإجمالي النهائي: ${total.toFixed(2)} ريال</div>
    ${managerBox(true)}
    ${receiptFooter}
  </div>`;
  printNow();
};

window.printSingle = id => {
  const inv = db.invoices.find(x => x.id === id);
  if (!inv) return;
  $("printArea").innerHTML = `<div class="receipt">
    ${receiptHeader("فاتورة صرف أصناف")}
    <div class="receipt-meta">
      <div><span>رقم الفاتورة:</span><b dir="ltr">${esc(inv.number || String(inv.id).slice(-6))}</b></div>
      <div><span>السائق:</span><b>${esc(driverLabel(inv.driverId))}</b></div>
      <div><span>التاريخ:</span><b>${esc(inv.date)}</b></div>
      <div><span>الوقت:</span><b>${printTimeText(inv.createdAt)}</b></div>
      ${inv.notes ? `<div class="meta-wide"><span>ملاحظات:</span><b>${esc(inv.notes)}</b></div>` : ""}
    </div>
    ${inv.cancelled ? '<div class="cancelled-badge">فاتورة ملغاة</div>' : ""}
    <table><thead><tr><th>الصنف</th><th>كمية</th><th>سعر</th><th>الإجمالي</th></tr></thead>
    <tbody>${(inv.items || []).map(x => `<tr><td>${esc(x.name)}</td><td class="num">${Number(x.qty || 0)}</td>
      <td class="num">${Number(x.price || 0).toFixed(2)}</td>
      <td class="num">${(Number(x.qty || 0) * Number(x.price || 0)).toFixed(2)}</td></tr>`).join("")}</tbody></table>
    <div class="qty-row"><span>مجموع الكميات</span><b>${sumQty(inv.items)}</b></div>
    <div class="grand">الإجمالي: ${invoiceTotal(inv).toFixed(2)} ريال</div>
    ${managerBox(false)}
    ${receiptFooter}
  </div>`;
  printNow();
};

/* ---------- الأرشيف وإنهاء اليوم ---------- */
function renderArchive() {
  const q = normName($("archiveSearch").value || "");
  const date = $("archiveDate").value;
  const list = db.invoices
    .filter(i => (i.archived || i.date !== today()) &&
      (!q || normName(driverLabel(i.driverId)).includes(q) || normName(i.number).includes(q)) &&
      (!date || i.date === date))
    .sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || 0) - (a.createdAt || 0));
  $("archiveTable").innerHTML = list.length ? tableInvoices(list)
    : '<div class="empty">لا توجد فواتير في الأرشيف المطابق للبحث.</div>';
}
$("archiveSearch").oninput = renderArchive;
$("archiveDate").onchange = renderArchive;

$("resetDayBtn").onclick = () => {
  const current = activeInvoices().filter(isToday);
  if (!current.length) return toast("لا توجد فواتير لليوم لنقلها إلى الأرشيف.");
  if (!confirm(`سيتم إنهاء يوم العمل وأرشفة ${current.length} فاتورة. لن تُحذف الفواتير. هل تريد المتابعة؟`)) return;
  current.forEach(i => { i.archived = true; });
  db.dayStarted = today();
  saveDB();
  toast("تم إنهاء يوم العمل وحفظ الفواتير في الأرشيف");
};

$("clearArchiveBtn").onclick = async () => {
  const archive = db.invoices.filter(i => i.archived || i.date !== today());
  if (!archive.length) return toast("الأرشيف فارغ.");
  if (!await requireAdmin("حذف الأرشيف")) return;
  if (!confirm(`تنبيه: سيتم حذف ${archive.length} فاتورة من الأرشيف نهائيًا من هذا الجهاز، ولا يمكن التراجع. خذ نسخة احتياطية أولًا. هل تريد الحذف؟`)) return;
  if (!confirm("تأكيد أخير: حذف الأرشيف نهائيًا؟")) return;
  db.invoices = db.invoices.filter(i => !(i.archived || i.date !== today()));
  saveDB();
  toast("تم حذف فواتير الأرشيف");
};

/* ---------- النسخ الاحتياطي ---------- */
$("backupBtn").onclick = () => {
  const blob = new Blob([JSON.stringify({ ...db, backupCreatedAt: new Date().toISOString() }, null, 2)],
    { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `deerty-backup-${today()}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  toast("تم تجهيز النسخة الاحتياطية");
};

$("restoreInput").onchange = async e => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    const clean = sanitizeDB(JSON.parse(await file.text()));
    if (!clean) throw new Error("invalid");
    if (!await requireAdmin("استعادة نسخة احتياطية")) return;
    if (!confirm(`ستُستبدل البيانات الحالية بالنسخة الاحتياطية (${clean.drivers.length} سائق، ${clean.invoices.length} فاتورة). يُفضّل تنزيل نسخة من البيانات الحالية أولًا. هل تريد المتابعة؟`)) return;
    /* الحفاظ على رمز الإدارة الحالي إن خلت النسخة منه */
    if (!clean.adminPinHash) clean.adminPinHash = db.adminPinHash;
    clean.baseItemsSeeded = true;
    db = clean;
    draft = [];
    saveDB();
    clearInvoiceForm();
    toast("تمت استعادة النسخة الاحتياطية");
  } catch (err) {
    toast("تعذر قراءة النسخة الاحتياطية. تأكد من اختيار ملف النظام الصحيح.");
  } finally {
    e.target.value = "";
  }
};

/* ---------- البدء ---------- */
if (!$("invoiceDate").value) $("invoiceDate").value = today();
renderAll();
})();
