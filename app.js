const $ = id => document.getElementById(id);
const money = n => "TZS " + Number(n).toLocaleString("en-US");
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const say = text => { $("msg").textContent = text; clearTimeout(say.t); say.t = setTimeout(() => $("msg").textContent = "", 5000); };
let db, rows = [], userId = null;

function show(session) {
  userId = session?.user.id || null;
  $("auth").hidden = !!userId;
  $("app").hidden = !userId;
  if (userId) load(); else { rows = []; render(); }
}

async function load() {
  const month = $("month").value;
  const [y, m] = month.split("-").map(Number);
  const end = `${month}-${new Date(y, m, 0).getDate()}`;
  const { data, error } = await db.from("entries").select("*")
    .gte("date", month + "-01").lte("date", end).order("date", { ascending: false });
  if (month !== $("month").value) return;
  if (error) say("Could not load: " + error.message);
  rows = data || [];
  render();
}

function render() {
  const sum = type => rows.filter(r => r.type === type).reduce((a, r) => a + Number(r.amount), 0);
  const i = sum("income"), o = sum("expense");
  $("totalIn").textContent = money(i);
  $("totalOut").textContent = money(o);
  $("balance").textContent = money(i - o);

  $("bars").replaceChildren(...[["income", i], ["expense", o]].map(([type, v]) => {
    const d = document.createElement("div");
    d.className = "bar " + type;
    d.style.cssText = `width:${v / Math.max(i, o, 1) * 100}%;background:currentColor;margin:6px 0`;
    d.title = type;
    return d;
  }));

  $("list").replaceChildren(...rows.map(r => {
    const li = document.createElement("li");
    const info = document.createElement("div"), date = document.createElement("small");
    info.textContent = r.description;
    date.textContent = r.date;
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
      error ? say(error.message) : load();
    };
    li.append(info, amount, del);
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
  const form = e.target, button = form.querySelector("button");
  const entry = Object.fromEntries(new FormData(form));
  button.disabled = true;
  const { error } = await db.from("entries").insert(entry);
  button.disabled = false;
  if (error) return say("Not saved: " + error.message);
  form.amount.value = form.description.value = "";
  $("month").value = entry.date.slice(0, 7);
  say("Saved");
  load();
};

$("logout").onclick = () => db.auth.signOut();
$("print").onclick = () => print();
// Report rows: oldest first, expenses shown with a minus sign
const reportRows = () => [...rows].reverse().map(r =>
  [r.date, (r.type === "expense" ? -1 : 1) * Number(r.amount), r.description]);

$("csv").onclick = () => {
  const safe = v => typeof v === "number" ? v
    : `"${String(v).replace(/^[=+\-@]/, "'$&").replace(/"/g, '""')}"`;
  const lines = [
    ["Month", $("month").value],
    ["Balance", $("balance").textContent],
    ["Income", $("totalIn").textContent],
    ["Expenses", $("totalOut").textContent],
    [],
    ["Date", "Amount (TZS)", "Description"],
    ...reportRows()
  ];
  const text = lines.map(line => line.map(safe).join(",")).join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["\ufeff" + text], { type: "text/csv" }));
  a.download = `money-${$("month").value}.csv`;
  a.click();
};

// PDF: a three-column table that appears only when printing
const table = document.createElement("table");
$("list").after(table);
const style = document.createElement("style");
style.textContent = `table{display:none}
@media print{#list,#bars{display:none}table{display:table;width:100%;border-collapse:collapse}
th,td{border:1px solid #999;padding:6px;text-align:left}td:nth-child(-n+2){white-space:nowrap}}`;
document.head.append(style);

addEventListener("beforeprint", () => {
  table.replaceChildren();
  table.createCaption().textContent = "Month: " + $("month").value;
  [["Date", "Amount (TZS)", "Description"], ...reportRows()].forEach((line, i) => {
    const tr = table.insertRow();
    line.forEach(v => {
      const cell = document.createElement(i ? "td" : "th");
      cell.textContent = typeof v === "number" ? v.toLocaleString("en-US") : v;
      tr.append(cell);
    });
  });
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
