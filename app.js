const $ = id => document.getElementById(id);
const money = n => "TZS " + Number(n).toLocaleString("en-US");
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const say = text => { $("msg").textContent = text; clearTimeout(say.t); say.t = setTimeout(() => $("msg").textContent = "", 5000); };
let db, rows = [], userId = null, opening = 0, budget = 0, editing = null;

function show(session) {
  userId = session?.user.id || null;
  $("auth").hidden = !!userId;
  $("app").hidden = !userId;
  if (userId) load(); else { rows = []; opening = budget = 0; stopEdit(); render(); }
}

async function load() {
  const month = $("month").value, start = month + "-01";
  const [y, m] = month.split("-").map(Number);
  const end = `${month}-${new Date(y, m, 0).getDate()}`;
  const all = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from("entries").select("*").lte("date", end)
      .order("date", { ascending: false }).order("id", { ascending: false }).range(from, from + 999);
    if (error) return say("Could not load: " + error.message);
    all.push(...data);
    if (data.length < 1000) break;
  }
  const { data } = await db.auth.getUser();
  if (month !== $("month").value) return;
  rows = all.filter(r => r.date >= start);
  opening = all.filter(r => r.date < start)
    .reduce((sum, r) => sum + (r.type === "income" ? 1 : -1) * Number(r.amount), 0);
  budget = Number(data.user?.user_metadata?.budget) || 0;
  render();
}

function stopEdit() {
  editing = null;
  $("entryForm").amount.value = $("entryForm").description.value = "";
  $("save").textContent = "Save";
  $("cancel").hidden = true;
}

function startEdit(r) {
  const f = $("entryForm");
  editing = r.id;
  for (const key of ["type", "date", "amount", "description", "category"]) f.elements[key].value = r[key];
  $("save").textContent = "Save changes";
  $("cancel").hidden = false;
  f.scrollIntoView();
}

function render() {
  const sum = type => rows.filter(r => r.type === type).reduce((a, r) => a + Number(r.amount), 0);
  const i = sum("income"), o = sum("expense");
  $("totalIn").textContent = money(i);
  $("totalOut").textContent = money(o);
  $("balance").textContent = money(opening + i - o);
  $("opening").textContent = money(opening);
  $("budgetText").textContent = !budget ? "No budget set."
    : o > budget ? `Over budget by ${money(o - budget)}.`
    : `${money(budget - o)} left of ${money(budget)}.` + (o >= budget * 0.8 ? " You are close to your limit." : "");
  $("budgetText").className = budget && o >= budget * 0.8 ? "expense" : "";

  const spent = {};
  rows.filter(r => r.type === "expense").forEach(r => spent[r.category] = (spent[r.category] || 0) + Number(r.amount));
  $("bars").replaceChildren(...Object.entries(spent).sort((x, y) => y[1] - x[1]).map(([name, v]) => {
    const d = document.createElement("div"), line = document.createElement("div");
    d.textContent = `${name}: ${money(v)} (${Math.round(v / o * 100)}%)`;
    line.className = "bar expense";
    line.style.cssText = `width:${v / o * 100}%;background:currentColor;margin:4px 0 10px;print-color-adjust:exact;-webkit-print-color-adjust:exact`;
    d.append(line);
    return d;
  }));

  $("list").replaceChildren(...rows.map(r => {
    const li = document.createElement("li");
    const info = document.createElement("div"), date = document.createElement("small");
    info.textContent = r.description;
    date.textContent = r.date + ", " + r.category;
    info.append(date);
    const amount = document.createElement("b");
    amount.className = r.type;
    amount.textContent = (r.type === "income" ? "+" : "−") + Number(r.amount).toLocaleString("en-US");
    const del = document.createElement("button");
    del.className = "plain";
    del.textContent = "✕";
    del.ariaLabel = "Delete " + r.description;
    del.onclick = async () => {
      if (!confirm("Delete this entry?")) return;
      const { error } = await db.from("entries").delete().eq("id", r.id);
      if (error) return say(error.message);
      if (editing === r.id) stopEdit();
      load();
    };
    const edit = document.createElement("button");
    edit.className = "plain";
    edit.textContent = "✎";
    edit.ariaLabel = "Edit " + r.description;
    edit.onclick = () => startEdit(r);
    li.append(info, amount, edit, del);
    return li;
  }));
  if (!rows.length) $("list").textContent = "No entries this month. Add your first one above.";
}

$("month").value = today().slice(0, 7);
$("entryForm").date.value = today();
$("month").onchange = () => $("month").value && load();

$("authForm").onsubmit = async e => {
  e.preventDefault();
  if (!db) return say("Add your Supabase keys in config.js first.");
  const login = { email: $("email").value, password: $("password").value };
  const up = e.submitter?.value === "up";
  const { data, error } = up
    ? await db.auth.signUp({ ...login, options: { emailRedirectTo: location.href } })
    : await db.auth.signInWithPassword(login);
  if (error) say(error.message);
  else if (up && !data.session) say("Check your email to confirm your account, then log in.");
};

$("entryForm").onsubmit = async e => {
  e.preventDefault();
  const form = e.target, button = $("save");
  const entry = Object.fromEntries(new FormData(form));
  button.disabled = true;
  const { error } = editing
    ? await db.from("entries").update(entry).eq("id", editing)
    : await db.from("entries").insert(entry);
  button.disabled = false;
  if (error) return say("Not saved: " + error.message);
  stopEdit();
  $("month").value = entry.date.slice(0, 7);
  say("Saved");
  load();
};

$("cancel").onclick = stopEdit;
$("setBudget").onclick = async () => {
  const input = $("budgetInput");
  if (input.hidden) {
    input.hidden = false;
    input.value = budget || "";
    $("setBudget").textContent = "Save budget";
    return input.focus();
  }
  const value = Math.max(Number(input.value) || 0, 0);
  const { error } = await db.auth.updateUser({ data: { budget: value } });
  if (error) return say(error.message);
  budget = value;
  input.hidden = true;
  $("setBudget").textContent = "Set budget";
  render();
};
$("logout").onclick = () => db.auth.signOut();
$("print").onclick = () => print();
// Report: oldest first, grouped by date
const HEAD = ["Date", "Expense (TZS)", "Description", "Income (TZS)"];
const reportRows = () => [...rows].reverse().map(r => ({
  date: r.date, text: `${r.description} (${r.category})`,
  out: r.type === "expense" ? Number(r.amount) : "",
  in: r.type === "income" ? Number(r.amount) : ""
}));
const total = key => reportRows().reduce((sum, r) => sum + Number(r[key]), 0);
const monthName = () => new Date($("month").value + "-01T00:00")
  .toLocaleDateString("en-GB", { month: "long", year: "numeric" });

$("csv").onclick = () => {
  const safe = v => typeof v === "number" ? v
    : `"${String(v).replace(/^[=+\-@]/, "'$&").replace(/"/g, '""')}"`;
  const data = reportRows();
  const lines = [
    ["Monthly Financial Report", monthName()],
    ["Brought forward", opening],
    ["Money you have", $("balance").textContent],
    [],
    HEAD,
    ...data.map((r, i) => [i && data[i - 1].date === r.date ? "" : r.date, r.out, r.text, r.in]),
    ["TOTAL", total("out"), "", total("in")]
  ];
  const text = lines.map(line => line.map(safe).join(",")).join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["\ufeff" + text], { type: "text/csv" }));
  a.download = `money-${$("month").value}.csv`;
  a.click();
};

const table = document.createElement("table");
$("list").after(table);
const style = document.createElement("style");
style.textContent = `table{display:none}
@media print{#list,#app h2{display:none}#app .panel{border:0;padding:0}
table{display:table;width:100%;border-collapse:collapse;font-size:13px}
caption{font-size:18px;font-weight:700;padding:8px}
th,td{border:1px solid #999;padding:6px;text-align:left;vertical-align:middle}
th,.sum{background:#e3efeb;font-weight:700;-webkit-print-color-adjust:exact;print-color-adjust:exact}
td:nth-child(1){white-space:nowrap}.red{color:#c0182b}.green{color:#0b7a3b}
tr{break-inside:avoid}tfoot td{border:0;font-size:11px;color:#555}}`;
document.head.append(style);

addEventListener("beforeprint", () => {
  table.replaceChildren();
  table.createCaption().textContent = "Monthly Financial Report: " + monthName();
  const body = table.createTBody();
  const cell = (tr, value, css = "", tag = "td") => {
    const c = document.createElement(tag);
    c.textContent = typeof value === "number" ? value.toLocaleString("en-US") : value;
    c.className = css;
    tr.append(c);
    return c;
  };
  const top = body.insertRow();
  HEAD.forEach(h => cell(top, h, "", "th"));

  let date, dateCell;
  reportRows().forEach(r => {
    const tr = body.insertRow();
    if (r.date !== date) { date = r.date; dateCell = cell(tr, date.split("-").reverse().join("/")); }
    else dateCell.rowSpan++;
    cell(tr, r.out, "red");
    cell(tr, r.text);
    cell(tr, r.in, "green");
  });

  const sum = body.insertRow();
  cell(sum, "TOTAL", "sum");
  cell(sum, total("out"), "sum red");
  cell(sum, "", "sum");
  cell(sum, total("in"), "sum green");

  const spent = total("in") ? Math.round(total("out") / total("in") * 100) + "% of income spent. " : "";
  const note = cell(table.createTFoot().insertRow(),
    `${spent}${rows.length} transactions. Generated on ${new Date().toLocaleDateString("en-GB")}.`);
  note.colSpan = 4;
});

if (window.supabase && !SUPABASE_URL.includes("YOUR-")) {
  db = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
  db.auth.onAuthStateChange((_, session) => {
    if ((session?.user.id || null) !== userId || !session) setTimeout(() => show(session));
  });
  // reload when you return, so changes from another device appear
  addEventListener("focus", () => userId && load());
} else {
  $("auth").hidden = false;
  say("Setup needed: add your Supabase keys in config.js (see README).");
}

if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js");
