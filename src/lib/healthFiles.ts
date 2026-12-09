// Health HQ files: one CSV layout for both export and import, and a printable
// page the browser saves as PDF.

export interface HealthExport {
  member: { id: string; name: string };
  logs: { event_type: string; note: string; logged_at: string }[];
  medications: { name: string; dose: string; schedule: string }[];
}

export interface HealthImportRow {
  record: string;
  date: string;
  type: string;
  note: string;
  medication: string;
  dose: string;
  schedule: string;
}

export const HEALTH_CSV_COLUMNS = ['record', 'date', 'type', 'note', 'medication', 'dose', 'schedule'] as const;

const cell = (value: string) => (/[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value);

export function healthToCsv(data: HealthExport): string {
  const rows: string[][] = [[...HEALTH_CSV_COLUMNS]];
  for (const log of data.logs) {
    rows.push(['event', log.logged_at.slice(0, 16), log.event_type, log.note ?? '', '', '', '']);
  }
  for (const med of data.medications) {
    rows.push(['medication', '', '', '', med.name, med.dose ?? '', med.schedule ?? '']);
  }
  return rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}

// Reads CSV text (quoted fields, commas and line breaks inside quotes).
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  const src = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        quoted = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field !== '' || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((v) => v.trim() !== ''));
}

// Turns a CSV file into import rows; the header names the columns, in any order.
export function csvToHealthRows(text: string): { rows: HealthImportRow[]; error: string | null } {
  const table = parseCsv(text);
  if (table.length < 2) return { rows: [], error: 'The file has no rows to import.' };
  const header = table[0].map((h) => h.trim().toLowerCase());
  if (!header.includes('record')) {
    return { rows: [], error: `The first row must name the columns: ${HEALTH_CSV_COLUMNS.join(', ')}.` };
  }
  const at = (r: string[], name: string) => {
    const i = header.indexOf(name);
    return i >= 0 ? (r[i] ?? '').trim() : '';
  };
  const rows = table.slice(1).map((r) => ({
    record: at(r, 'record'),
    date: at(r, 'date'),
    type: at(r, 'type'),
    note: at(r, 'note'),
    medication: at(r, 'medication'),
    dose: at(r, 'dose'),
    schedule: at(r, 'schedule'),
  }));
  return { rows, error: null };
}

export function downloadText(filename: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const esc = (value: string) =>
  value.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);

// A plain page for a doctor; the browser's print dialog saves it as PDF.
export function healthReportHtml(data: HealthExport): string {
  const today = new Date().toLocaleDateString();
  const meds = data.medications.length
    ? `<table><tr><th>Medication</th><th>Dose</th><th>When</th></tr>${data.medications
        .map((m) => `<tr><td>${esc(m.name)}</td><td>${esc(m.dose ?? '')}</td><td>${esc(m.schedule ?? '')}</td></tr>`)
        .join('')}</table>`
    : '<p>None recorded.</p>';
  const logs = data.logs.length
    ? `<table><tr><th>Date</th><th>Type</th><th>Notes</th></tr>${[...data.logs]
        .reverse()
        .map((l) => `<tr><td>${esc(new Date(l.logged_at.replace(' ', 'T')).toLocaleString())}</td><td>${esc(l.event_type)}</td><td>${esc(l.note ?? '')}</td></tr>`)
        .join('')}</table>`
    : '<p>None recorded.</p>';
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Health record - ${esc(data.member.name)}</title>
<style>body{font-family:system-ui,sans-serif;margin:32px;color:#111}h1{margin:0 0 4px}p.sub{color:#555;margin:0 0 24px}
h2{margin:24px 0 8px;font-size:18px}table{width:100%;border-collapse:collapse;font-size:13px}th,td{border:1px solid #ccc;padding:6px 8px;text-align:left;vertical-align:top}
th{background:#f1f5f9}footer{margin-top:32px;font-size:11px;color:#666}</style></head><body>
<h1>Health record: ${esc(data.member.name)}</h1><p class="sub">From Family Hub Connect, ${esc(today)}</p>
<h2>Medications</h2>${meds}<h2>Health history</h2>${logs}
<footer>Recorded by the family for personal tracking. Not a medical record or professional advice.</footer>
<script>window.onload=function(){window.print()}</script></body></html>`;
}

export function slug(name: string) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'member';
}
