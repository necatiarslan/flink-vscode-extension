import { randomBytes } from 'crypto';

// Shared look and helpers for the extension's server-rendered webviews (resource details, SQL results, metrics).
// Everything that reaches HTML goes through escapeHtml; callers only interpolate the strings these helpers return.

export const BASE_CSS = `
*{box-sizing:border-box}
body{margin:0;padding:20px 24px 40px;color:var(--vscode-foreground);background:var(--vscode-editor-background);font-family:var(--vscode-font-family);font-size:var(--vscode-font-size);line-height:1.45}
h1{font-size:1.45em;font-weight:600;margin:0;overflow-wrap:anywhere}
h2{font-size:.8em;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:var(--vscode-descriptionForeground);margin:0}
a{color:var(--vscode-textLink-foreground)}
code,pre,.mono{font-family:var(--vscode-editor-font-family);font-size:var(--vscode-editor-font-size)}
pre{margin:0;white-space:pre-wrap;overflow-wrap:anywhere}
.muted{color:var(--vscode-descriptionForeground)}
.page-header{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;flex-wrap:wrap;margin-bottom:18px}
.page-heading{display:flex;flex-direction:column;gap:4px;min-width:0}
.eyebrow{font-size:.78em;font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:var(--vscode-descriptionForeground)}
.title-row{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.subtitle{color:var(--vscode-descriptionForeground);overflow-wrap:anywhere;font-size:.92em}
.header-actions{display:flex;gap:6px;align-items:center;flex-wrap:wrap}
.tiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:10px;margin:0 0 18px}
.tile{border:1px solid var(--vscode-panel-border);border-radius:6px;padding:10px 12px;background:var(--vscode-sideBar-background);min-width:0}
.tile-label{font-size:.82em;color:var(--vscode-descriptionForeground)}
.tile-value{font-size:1.35em;font-weight:600;margin-top:4px;overflow-wrap:anywhere;line-height:1.25}
.tile-value.small{font-size:1em;font-weight:500}
.tile-note{font-size:.82em;color:var(--vscode-descriptionForeground);margin-top:2px}
.tone-ok .tile-value,.tone-ok.tile-value{color:var(--vscode-testing-iconPassed,var(--vscode-charts-green))}
.tone-error .tile-value{color:var(--vscode-errorForeground)}
.tone-warning .tile-value{color:var(--vscode-editorWarning-foreground)}
.section{margin:0 0 18px}
.section-header{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:8px;min-height:26px}
.section-title{display:flex;align-items:center;gap:8px}
.count{font-size:.8em;padding:0 7px;border-radius:9px;background:var(--vscode-badge-background);color:var(--vscode-badge-foreground)}
.panel{border:1px solid var(--vscode-panel-border);border-radius:6px;background:var(--vscode-sideBar-background);overflow:auto}
.panel.padded{padding:12px 14px}
.table-wrap{border:1px solid var(--vscode-panel-border);border-radius:6px;overflow:auto;max-height:70vh}
table{width:100%;border-collapse:collapse}
th,td{text-align:left;padding:6px 10px;border-bottom:1px solid var(--vscode-panel-border);vertical-align:top;overflow-wrap:anywhere}
th:first-child,td:first-child{min-width:16ch}
thead th{position:sticky;top:0;z-index:1;background:var(--vscode-sideBar-background);font-weight:600;font-size:.92em;white-space:nowrap}
tbody tr:last-child>*{border-bottom:0}
tbody tr:hover{background:var(--vscode-list-hoverBackground)}
td.num,th.num{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
td.id{font-family:var(--vscode-editor-font-family);font-size:var(--vscode-editor-font-size)}
.kv th{width:1%;white-space:nowrap;color:var(--vscode-descriptionForeground);font-weight:400;font-family:var(--vscode-editor-font-family);font-size:var(--vscode-editor-font-size)}
.kv td{font-family:var(--vscode-editor-font-family);font-size:var(--vscode-editor-font-size)}
.nested{margin:0;padding:0;list-style:none;display:grid;grid-template-columns:auto 1fr;gap:2px 10px}
.nested dt{color:var(--vscode-descriptionForeground)}
.nested dd{margin:0}
.badge{display:inline-flex;align-items:center;gap:5px;border-radius:10px;padding:1px 9px;font-size:.82em;font-weight:600;white-space:nowrap;letter-spacing:.02em}
.badge::before{content:'';width:7px;height:7px;border-radius:50%;background:currentColor}
.badge-ok{color:var(--vscode-testing-iconPassed,var(--vscode-charts-green));background:color-mix(in srgb,currentColor 14%,transparent)}
.badge-error{color:var(--vscode-errorForeground);background:color-mix(in srgb,currentColor 14%,transparent)}
.badge-warning{color:var(--vscode-editorWarning-foreground);background:color-mix(in srgb,currentColor 14%,transparent)}
.badge-info{color:var(--vscode-charts-blue);background:color-mix(in srgb,currentColor 14%,transparent)}
.badge-neutral{color:var(--vscode-descriptionForeground);background:color-mix(in srgb,currentColor 14%,transparent)}
.tag{display:inline-block;border-radius:3px;padding:0 6px;font-size:.82em;font-family:var(--vscode-editor-font-family);background:var(--vscode-badge-background);color:var(--vscode-badge-foreground);white-space:nowrap}
.null{color:var(--vscode-descriptionForeground);font-style:italic}
.empty{padding:18px;border:1px dashed var(--vscode-panel-border);border-radius:6px;color:var(--vscode-descriptionForeground);text-align:center}
.callout{border-left:3px solid var(--vscode-focusBorder);background:var(--vscode-editorWidget-background,var(--vscode-sideBar-background));padding:10px 12px;border-radius:4px;margin:0 0 12px}
.callout.error{border-left-color:var(--vscode-errorForeground)}
.callout.error pre,.callout.error .callout-title{color:var(--vscode-errorForeground)}
.callout.warning{border-left-color:var(--vscode-editorWarning-foreground)}
.callout-title{font-weight:600;margin-bottom:4px}
.code{background:var(--vscode-textCodeBlock-background);border-radius:4px;padding:10px 12px;overflow:auto}
.bar{display:flex;height:8px;border-radius:4px;overflow:hidden;background:var(--vscode-panel-border);min-width:60px}
.bar>span{display:block;height:100%}
.bar .ok{background:var(--vscode-testing-iconPassed,var(--vscode-charts-green))}
.bar .warning{background:var(--vscode-editorWarning-foreground)}
.bar .error{background:var(--vscode-errorForeground)}
.bar .info{background:var(--vscode-charts-blue)}
.bar .neutral{background:var(--vscode-descriptionForeground)}
.legend{display:flex;gap:12px;flex-wrap:wrap;font-size:.85em;margin-top:6px;color:var(--vscode-descriptionForeground)}
.legend i{display:inline-block;width:8px;height:8px;border-radius:2px;margin-right:5px}
.legend .ok{background:var(--vscode-testing-iconPassed,var(--vscode-charts-green))}
.legend .warning{background:var(--vscode-editorWarning-foreground)}
.legend .error{background:var(--vscode-errorForeground)}
.legend .info{background:var(--vscode-charts-blue)}
.legend .neutral{background:var(--vscode-descriptionForeground)}
details.item{border:1px solid var(--vscode-panel-border);border-radius:6px;background:var(--vscode-sideBar-background);margin-bottom:6px}
details.item>summary{display:flex;align-items:center;gap:10px;padding:8px 12px;cursor:pointer;list-style:none}
details.item>summary::-webkit-details-marker{display:none}
details.item>summary::before{content:'\\203A';display:inline-block;width:10px;color:var(--vscode-descriptionForeground);transition:transform .1s}
details.item[open]>summary::before{transform:rotate(90deg)}
details.item>summary .grow{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
details.item>.item-body{padding:0 12px 12px 32px}
.filter{width:240px;max-width:100%;padding:4px 8px;color:var(--vscode-input-foreground);background:var(--vscode-input-background);border:1px solid var(--vscode-input-border,transparent);border-radius:2px;font:inherit}
.filter:focus,select:focus,.button:focus-visible{outline:1px solid var(--vscode-focusBorder);outline-offset:-1px}
.button{display:inline-flex;align-items:center;gap:5px;padding:4px 11px;border:1px solid transparent;border-radius:2px;cursor:pointer;font:inherit;text-decoration:none;white-space:nowrap}
.button-primary{color:var(--vscode-button-foreground);background:var(--vscode-button-background)}
.button-primary:hover{background:var(--vscode-button-hoverBackground)}
.button-secondary{color:var(--vscode-button-secondaryForeground);background:var(--vscode-button-secondaryBackground)}
.button-secondary:hover{background:var(--vscode-button-secondaryHoverBackground)}
.button-ghost{color:var(--vscode-foreground);background:transparent}
.button-ghost:hover,.button-ghost[aria-pressed=true]{background:var(--vscode-toolbar-hoverBackground)}
[hidden]{display:none!important}
`;

export type Tone = 'ok' | 'error' | 'warning' | 'info' | 'neutral';

export function escapeHtml(input: string): string {
    return input.replace(/[&<>"']/g, character => {
        switch (character) {
            case '&': return '&amp;';
            case '<': return '&lt;';
            case '>': return '&gt;';
            case '"': return '&quot;';
            default: return '&#39;';
        }
    });
}

export function stateTone(state: unknown): Tone {
    const normalized = String(state ?? '').toUpperCase();
    if (['RUNNING', 'FINISHED', 'COMPLETED', 'SUCCESS', 'OK', 'ACTIVE'].includes(normalized)) {
        return 'ok';
    }
    if (['FAILED', 'FAILING', 'ERROR', 'HIGH', 'TIMEOUT'].includes(normalized)) {
        return 'error';
    }
    if (['CANCELED', 'CANCELLED', 'CANCELLING', 'CANCELING', 'SUSPENDED', 'RESTARTING', 'LOW', 'SKIPPED', 'IN_PROGRESS', 'DEPRECATED'].includes(normalized)) {
        return 'warning';
    }
    if (['CREATED', 'SCHEDULED', 'DEPLOYING', 'INITIALIZING', 'RECONCILING', 'PENDING'].includes(normalized)) {
        return 'info';
    }
    return 'neutral';
}

export function badge(text: string, tone: Tone = stateTone(text)): string {
    return `<span class="badge badge-${tone}">${escapeHtml(text)}</span>`;
}

export function tile(label: string, valueHtml: string, options: { tone?: Tone; note?: string; small?: boolean } = {}): string {
    return `<div class="tile${options.tone ? ` tone-${options.tone}` : ''}"><div class="tile-label">${escapeHtml(label)}</div>`
        + `<div class="tile-value${options.small ? ' small' : ''}">${valueHtml}</div>`
        + `${options.note ? `<div class="tile-note">${escapeHtml(options.note)}</div>` : ''}</div>`;
}

export function formatDuration(input: unknown): string {
    const milliseconds = Number(input);
    if (input === null || input === undefined || input === '' || !Number.isFinite(milliseconds) || milliseconds < 0) {
        return '—';
    }
    if (milliseconds < 1000) {
        return `${Math.round(milliseconds)} ms`;
    }
    const seconds = Math.floor(milliseconds / 1000);
    if (seconds < 60) {
        return `${(milliseconds / 1000).toFixed(seconds < 10 ? 1 : 0)} s`;
    }
    const days = Math.floor(seconds / 86_400);
    const hours = Math.floor((seconds % 86_400) / 3_600);
    const minutes = Math.floor((seconds % 3_600) / 60);
    const parts = days ? [`${days}d`, `${hours}h`] : hours ? [`${hours}h`, `${minutes}m`] : [`${minutes}m`, `${seconds % 60}s`];
    return parts.join(' ');
}

export function formatTimestamp(input: unknown): string {
    const value = Number(input);
    if (!Number.isFinite(value) || value <= 0) {
        return '—';
    }
    return new Date(value).toLocaleString();
}

export function formatRelative(input: unknown, now = Date.now()): string {
    const value = Number(input);
    if (!Number.isFinite(value) || value <= 0) {
        return '';
    }
    const delta = now - value;
    return delta >= 0 ? `${formatDuration(delta)} ago` : `in ${formatDuration(-delta)}`;
}

export function formatBytes(input: unknown): string {
    const value = Number(input);
    if (input === null || input === undefined || input === '' || !Number.isFinite(value) || value < 0) {
        return '—';
    }
    if (value < 1024) {
        return `${value} B`;
    }
    const units = ['KB', 'MB', 'GB', 'TB', 'PB'];
    const exponent = Math.min(Math.floor(Math.log(value) / Math.log(1024)), units.length);
    return `${(value / 1024 ** exponent).toFixed(value / 1024 ** exponent >= 100 ? 0 : 1)} ${units[exponent - 1]}`;
}

export function formatNumber(input: unknown): string {
    const value = Number(input);
    if (input === null || input === undefined || input === '' || !Number.isFinite(value)) {
        return '—';
    }
    return Number.isInteger(value)
        ? value.toLocaleString('en-US')
        : value.toLocaleString('en-US', { maximumFractionDigits: 3 });
}

export function humanize(input: string): string {
    const spaced = input
        .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
        .replace(/[-_.]+/g, ' ')
        .trim();
    return spaced.charAt(0).toUpperCase() + spaced.slice(1).toLowerCase();
}

/** Formats a value using what its key says about it (times, durations, sizes, states). Returns HTML. */
export function smartValue(key: string, input: unknown): string {
    const lower = key.toLowerCase();
    if (input === null || input === undefined || input === '') {
        return '<span class="null">—</span>';
    }
    if (typeof input === 'boolean') {
        return input ? 'Yes' : 'No';
    }
    if (typeof input === 'number' || (typeof input === 'string' && /^-?\d+(\.\d+)?$/.test(input) && !/id$|port|version/.test(lower))) {
        const number = Number(input);
        if (number === -1 && /time|timestamp|duration/.test(lower)) {
            return '<span class="null">—</span>';
        }
        if (/(timestamp|time$|-time$|_time$|time-|^now$|created|heartbeat)/.test(lower) && !/duration|ms ?per|busy|idle|backpressured/.test(lower) && number > 946_684_800_000) {
            return `${escapeHtml(formatTimestamp(number))} <span class="muted">· ${escapeHtml(formatRelative(number))}</span>`;
        }
        if (/duration|(^|[-_ ])time-?ms|latency|timeout|interval/.test(lower) && !/count/.test(lower)) {
            return escapeHtml(formatDuration(number));
        }
        if (/bytes|size|memory|capacity|heap|disk/.test(lower) && number >= 1024 && !/count|ratio|records/.test(lower)) {
            return escapeHtml(formatBytes(number));
        }
        return escapeHtml(formatNumber(number));
    }
    if (typeof input === 'string') {
        if (/^(state|status|job-state|backpressure-?level|threadstate|thread-state)$/.test(lower.replace(/[_ ]/g, '-')) && /^[A-Z_a-z]+$/.test(input)) {
            return badge(input.toUpperCase());
        }
        if (input.includes('\n') || input.length > 200) {
            return `<pre>${escapeHtml(input)}</pre>`;
        }
        return escapeHtml(input);
    }
    if (Array.isArray(input)) {
        if (!input.length) {
            return '<span class="null">none</span>';
        }
        if (input.every(item => item === null || typeof item !== 'object')) {
            return escapeHtml(input.map(item => String(item)).join(', '));
        }
        return `<pre>${escapeHtml(JSON.stringify(input, null, 2))}</pre>`;
    }
    const entries = Object.entries(input as Record<string, unknown>);
    if (!entries.length) {
        return '<span class="null">none</span>';
    }
    if (entries.length <= 12 && entries.every(([, item]) => item === null || typeof item !== 'object')) {
        return `<dl class="nested">${entries.map(([name, item]) => (
            `<dt>${escapeHtml(humanize(name))}</dt><dd>${smartValue(name, item)}</dd>`
        )).join('')}</dl>`;
    }
    return `<pre>${escapeHtml(JSON.stringify(input, null, 2))}</pre>`;
}

/** Segmented bar; values with zero size are omitted. */
export function segmentedBar(segments: Array<{ label: string; value: number; tone: Tone }>, showLegend = true): string {
    const total = segments.reduce((sum, item) => sum + Math.max(0, item.value), 0);
    if (!total) {
        return '';
    }
    const visible = segments.filter(item => item.value > 0);
    const bar = `<div class="bar" role="img" aria-label="${escapeHtml(visible.map(item => `${item.label}: ${item.value}`).join(', '))}">${visible.map(item => (
        `<span class="${item.tone}" style="width:${((item.value / total) * 100).toFixed(2)}%"></span>`
    )).join('')}</div>`;
    const legend = showLegend
        ? `<div class="legend">${visible.map(item => `<span><i class="${item.tone}"></i>${escapeHtml(item.label)} ${escapeHtml(formatNumber(item.value))}</span>`).join('')}</div>`
        : '';
    return bar + legend;
}

export function pageHeader(eyebrow: string, title: string, options: { badgeHtml?: string; subtitle?: string; actionsHtml?: string } = {}): string {
    return `<header class="page-header"><div class="page-heading"><span class="eyebrow">${escapeHtml(eyebrow)}</span>`
        + `<div class="title-row"><h1>${escapeHtml(title)}</h1>${options.badgeHtml ?? ''}</div>`
        + `${options.subtitle ? `<div class="subtitle">${escapeHtml(options.subtitle)}</div>` : ''}</div>`
        + `${options.actionsHtml ? `<div class="header-actions">${options.actionsHtml}</div>` : ''}</header>`;
}

export function section(title: string, body: string, options: { count?: number; filter?: string; actionsHtml?: string } = {}): string {
    const tools = [
        options.filter ? `<input class="filter" type="search" placeholder="${escapeHtml(options.filter)}" aria-label="${escapeHtml(options.filter)}" data-filter>` : '',
        options.actionsHtml ?? ''
    ].join('');
    return `<section class="section"${options.filter ? ' data-filter-scope' : ''}><div class="section-header"><div class="section-title"><h2>${escapeHtml(title)}</h2>`
        + `${options.count !== undefined ? `<span class="count">${escapeHtml(formatNumber(options.count))}</span>` : ''}</div>${tools ? `<div class="header-actions">${tools}</div>` : ''}</div>`
        + `${body || '<div class="empty">No data available.</div>'}</section>`;
}

/**
 * Client-side behaviour for filters and toggles. Every interactive element is opt-in through data attributes,
 * so pages without them are unaffected. Runs under a nonce; it only reads and hides existing DOM.
 */
export const FILTER_SCRIPT = `
for (const input of document.querySelectorAll('[data-filter]')) {
  const scope = input.closest('[data-filter-scope]');
  const items = () => scope.querySelectorAll('[data-filter-item]');
  const status = scope.querySelector('[data-filter-status]');
  input.addEventListener('input', () => {
    const query = input.value.trim().toLowerCase();
    let shown = 0;
    for (const item of items()) {
      const match = !query || item.textContent.toLowerCase().includes(query);
      item.hidden = !match;
      if (match) shown++;
    }
    if (status) status.textContent = query ? shown + ' matching' : '';
  });
}
for (const toggle of document.querySelectorAll('[data-toggle-class]')) {
  const target = document.querySelector(toggle.getAttribute('data-target'));
  toggle.addEventListener('click', () => {
    const on = target.classList.toggle(toggle.getAttribute('data-toggle-class'));
    toggle.setAttribute('aria-pressed', String(on));
  });
}
for (const toggle of document.querySelectorAll('[data-level]')) {
  toggle.addEventListener('click', () => {
    const level = toggle.getAttribute('data-level');
    const scope = toggle.closest('[data-filter-scope]');
    const pressed = toggle.getAttribute('aria-pressed') === 'true';
    for (const other of scope.querySelectorAll('[data-level]')) other.setAttribute('aria-pressed', 'false');
    toggle.setAttribute('aria-pressed', String(!pressed));
    scope.querySelector('.log').dataset.level = pressed ? '' : level;
  });
}
`;

export function nonce(): string {
    return randomBytes(16).toString('base64');
}
