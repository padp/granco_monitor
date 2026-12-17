// Fill this in after deploying api/ to Render - keep in sync with app.js.
const API_BASE = "https://granco-monitor.onrender.com/";

const POLL_INTERVAL_MS = 5000;

function fmtTs(iso) {
  if (!iso) return "-";
  return new Date(iso).toLocaleString();
}

function fmtHours(value) {
  return value === null || value === undefined || value === "" ? "-" : `${value}h`;
}

// Start/End are auto-derived from real cut activity - the schedule
// editor never sets them; they're the first/last cut the PLC logged for
// that part during the shift.
function fmtClock(iso) {
  return iso ? new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : null;
}

async function refreshNotes() {
  const res = await fetch(`${API_BASE}/api/notes`);
  const data = await res.json();

  const el = document.getElementById("notes-text");
  const text = (data.text || "").trim();
  el.textContent = text || "No notes posted.";
  el.classList.toggle("notes-empty", !text);

  document.getElementById("notes-meta").textContent = data.updated_ts
    ? `Last updated ${fmtTs(data.updated_ts)} by ${data.updated_by || "-"}`
    : "";
}

function renderShiftTable(tableId, doc, currentPartPrefix) {
  const tbody = document.querySelector(`#${tableId} tbody`);
  tbody.innerHTML = "";
  for (const row of doc?.rows || []) {
    const tr = document.createElement("tr");
    if (currentPartPrefix && row.part_number === currentPartPrefix) {
      tr.classList.add("current-part-row");
    }
    // Green wash once the PLC has finished this part (End time is in).
    if (row.actual_end) {
      tr.classList.add("completed-row");
    }
    const start = fmtClock(row.actual_start);
    // Started but no end yet = the part the PLC is cutting right now.
    const end = row.actual_start && !row.actual_end ? "cutting…" : fmtClock(row.actual_end);
    tr.innerHTML = `
      <td>${row.part_number || "-"}</td>
      <td>${row.job_number || "-"}</td>
      <td>${row.racks ?? "-"}</td>
      <td>${fmtHours(row.estimated_hours)}</td>
      <td>${start || "-"}</td>
      <td>${end || "-"}</td>
    `;
    tbody.appendChild(tr);
  }
}

// Racks completed vs. planned for the last few shifts. Hidden until the
// scheduler has filled in at least one of them.
function renderEfficiency(shifts) {
  const card = document.getElementById("efficiency-card");
  const tiles = document.getElementById("efficiency-tiles");
  card.classList.toggle("hidden", !shifts.some((s) => s.efficiency_pct !== null));
  tiles.innerHTML = "";

  // The API sends newest first; read left-to-right as oldest to newest.
  for (const s of [...shifts].reverse()) {
    const entered = s.efficiency_pct !== null;
    const [year, month, day] = s.date.split("-").map(Number);
    const dayName = new Date(year, month - 1, day).toLocaleDateString([], { weekday: "short" });

    const tile = document.createElement("div");
    tile.className = "efficiency-tile";
    for (const [className, text] of [
      ["efficiency-shift", `${dayName} ${month}/${day} · ${s.shift}`],
      [entered ? "efficiency-value" : "efficiency-value efficiency-missing", entered ? `${s.efficiency_pct}%` : "not entered"],
      ["efficiency-racks", entered ? `${s.racks_complete} of ${s.racks_planned} racks` : `${s.racks_planned} racks planned`],
    ]) {
      const line = document.createElement("div");
      line.className = className;
      line.textContent = text;
      tile.appendChild(line);
    }

    // Part-by-part breakdown. In a shift that has been filled in, a blank
    // counts as 0, matching the percentage above.
    const table = document.createElement("table");
    table.className = "efficiency-items";
    const addLine = (cellTag, values) => {
      const tr = table.insertRow();
      for (const value of values) {
        const cell = document.createElement(cellTag);
        cell.textContent = value;
        tr.appendChild(cell);
      }
    };
    addLine("th", ["Part", "Sched.", "Actual"]);
    for (const item of s.items || []) {
      addLine("td", [
        item.part_number || "-",
        item.racks ?? "-",
        entered ? item.racks_complete ?? 0 : "-",
      ]);
    }
    tile.appendChild(table);
    tiles.appendChild(tile);
  }
}

async function refreshBoard() {
  const res = await fetch(`${API_BASE}/api/schedule/board`);
  const data = await res.json();

  document.getElementById("previous-shift-label").textContent =
    data.previous?.date && data.previous?.shift
      ? `Previous — ${data.previous.date} ${data.previous.shift}`
      : "Previous Shift";
  document.getElementById("current-shift-label").textContent =
    data.current?.date && data.current?.shift
      ? `Now — ${data.current.date} ${data.current.shift}`
      : "Current Shift";
  document.getElementById("next-shift-label").textContent =
    data.next?.date && data.next?.shift
      ? `Next — ${data.next.date} ${data.next.shift}`
      : "Next Shift";

  renderShiftTable("previous-shift-table", data.previous, null);
  renderShiftTable("current-shift-table", data.current, data.current_part_prefix);
  renderShiftTable("next-shift-table", data.next, null);
  renderEfficiency(data.recent_efficiency || []);
}

async function refreshAll() {
  try {
    await Promise.all([refreshNotes(), refreshBoard()]);
    document.getElementById("last-updated").textContent =
      `updated ${new Date().toLocaleTimeString()}`;
  } catch (err) {
    document.getElementById("last-updated").textContent = `error: ${err.message}`;
  }
}

function init() {
  refreshAll();
  setInterval(refreshAll, POLL_INTERVAL_MS);
}

init();
