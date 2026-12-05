import * as vscode from 'vscode';
import { FlinkClient } from './FlinkClient';
import { FlinkMetric } from './types';
import { BASE_CSS, escapeHtml, FILTER_SCRIPT, formatNumber, nonce as createNonce, pageHeader } from './webviewKit';

const METRICS_CSS = `
.live{display:inline-flex;align-items:center;gap:6px;font-size:.85em;color:var(--vscode-descriptionForeground)}
.live::before{content:'';width:8px;height:8px;border-radius:50%;background:var(--vscode-testing-iconPassed,var(--vscode-charts-green));animation:pulse 1.6s ease-in-out infinite alternate}
@keyframes pulse{from{opacity:.3}to{opacity:1}}
@media (prefers-reduced-motion:reduce){.live::before{animation:none}}
.metrics-layout{display:grid;grid-template-columns:minmax(220px,300px) minmax(0,1fr);gap:16px;align-items:start}
.metric-picker{display:flex;flex-direction:column;gap:6px;position:sticky;top:12px}
.metric-picker .filter{width:100%}
.metric-list{list-style:none;margin:0;padding:4px 0;max-height:70vh;overflow:auto;border:1px solid var(--vscode-panel-border);border-radius:6px;background:var(--vscode-sideBar-background)}
.metric-list li{padding:4px 10px;cursor:pointer;font-family:var(--vscode-editor-font-family);font-size:var(--vscode-editor-font-size);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.metric-list li:hover{background:var(--vscode-list-hoverBackground)}
.metric-list li[aria-selected=true]{background:var(--vscode-list-activeSelectionBackground);color:var(--vscode-list-activeSelectionForeground)}
.metric-list li:focus-visible{outline:1px solid var(--vscode-focusBorder);outline-offset:-1px}
.chart-card{border:1px solid var(--vscode-panel-border);border-radius:6px;padding:14px 16px;background:var(--vscode-sideBar-background);min-width:0}
.chart-heading{display:flex;justify-content:space-between;gap:10px;align-items:baseline}
.chart-heading h2{text-transform:none;letter-spacing:0;font-size:1em;color:var(--vscode-foreground);font-family:var(--vscode-editor-font-family);overflow-wrap:anywhere}
.current{display:flex;align-items:baseline;gap:12px;flex-wrap:wrap;margin:10px 0 6px}
.current-value{font-size:2.2em;font-weight:600;font-variant-numeric:tabular-nums}
.error{color:var(--vscode-errorForeground)}
.stats{display:flex;gap:24px;margin-bottom:12px}
.stats div{display:flex;flex-direction:column;font-variant-numeric:tabular-nums}
.chart{display:grid;grid-template-columns:auto 1fr;grid-template-rows:240px auto;column-gap:8px;row-gap:4px}
.y-axis{display:flex;flex-direction:column;justify-content:space-between;text-align:right;font-size:.8em;color:var(--vscode-descriptionForeground);padding:2px 0;font-variant-numeric:tabular-nums}
.chart svg{width:100%;height:100%;overflow:visible}
.grid{stroke:var(--vscode-panel-border);stroke-width:1;vector-effect:non-scaling-stroke}
.line{fill:none;stroke:var(--vscode-charts-blue);stroke-width:2;vector-effect:non-scaling-stroke;stroke-linejoin:round}
.area{fill:color-mix(in srgb,var(--vscode-charts-blue) 18%,transparent);stroke:none}
.x-axis{grid-column:2;display:flex;justify-content:space-between;font-size:.8em;color:var(--vscode-descriptionForeground)}
@media (max-width:700px){.metrics-layout{grid-template-columns:1fr}.metric-picker{position:static}.metric-list{max-height:30vh}}
`;

export class MetricChartPanel {
    private static readonly panels = new Map<string, MetricChartPanel>();
    private readonly panel: vscode.WebviewPanel;
    private readonly disposables: vscode.Disposable[] = [];
    private timer: NodeJS.Timeout | undefined;
    private selectedMetric: string;
    private sampling = false;

    private constructor(
        private readonly key: string,
        private readonly client: FlinkClient,
        private readonly metricsPath: string,
        private readonly metrics: FlinkMetric[],
        private readonly title: string
    ) {
        this.selectedMetric = metrics[0]?.id ?? '';
        this.panel = vscode.window.createWebviewPanel(
            'flinkMetrics',
            title,
            vscode.ViewColumn.One,
            { enableScripts: true, localResourceRoots: [] }
        );
        this.panel.webview.html = this.getHtml();
        this.disposables.push(
            this.panel.onDidDispose(() => this.dispose()),
            this.panel.onDidChangeViewState(() => this.updatePolling()),
            this.panel.webview.onDidReceiveMessage(message => {
                if (typeof message?.metricId === 'string' && this.metrics.some(metric => metric.id === message.metricId)) {
                    this.selectedMetric = message.metricId;
                    void this.sample();
                }
            })
        );
        this.updatePolling();
    }

    public static open(clusterId: string, client: FlinkClient, metricsPath: string, metrics: FlinkMetric[], title = 'Flink Metrics'): void {
        const key = `${clusterId}:${metricsPath}`;
        this.panels.get(key)?.panel.reveal(vscode.ViewColumn.One);
        if (!this.panels.has(key)) {
            this.panels.set(key, new MetricChartPanel(key, client, metricsPath, metrics, title));
        }
    }

    private updatePolling(): void {
        if (!this.panel.visible) {
            if (this.timer) {
                clearInterval(this.timer);
                this.timer = undefined;
            }
            return;
        }
        if (!this.timer) {
            void this.sample();
            this.timer = setInterval(() => void this.sample(), 5_000);
        }
    }

    private async sample(): Promise<void> {
        if (!this.selectedMetric || !this.panel.visible || this.sampling) {
            return;
        }
        this.sampling = true;
        try {
            const query = new URLSearchParams({ get: this.selectedMetric });
            const result = await this.client.get<FlinkMetric[]>(`${this.metricsPath}?${query}`);
            const value = Number(result.find(metric => metric.id === this.selectedMetric)?.value);
            if (!Number.isFinite(value)) {
                throw new Error(`Metric "${this.selectedMetric}" did not return a numeric value.`);
            }
            await this.panel.webview.postMessage({ type: 'sample', metricId: this.selectedMetric, value });
        } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            await this.panel.webview.postMessage({ type: 'error', message });
        } finally {
            this.sampling = false;
        }
    }

    private getHtml(): string {
        const scriptNonce = createNonce();
        const metricsJson = JSON.stringify(this.metrics.map(metric => metric.id)).replace(/</g, '\\u003c');
        return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'nonce-${scriptNonce}'; style-src 'nonce-${scriptNonce}';">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${escapeHtml(this.title)}</title>
<style nonce="${scriptNonce}">${BASE_CSS}${METRICS_CSS}</style>
</head>
<body>
${pageHeader('Metrics', this.title, {
    subtitle: this.metricsPath,
    actionsHtml: '<span class="live" id="live">Live · every 5 s</span>'
})}
<div class="metrics-layout">
<aside class="metric-picker" data-filter-scope>
<input class="filter" type="search" placeholder="Filter ${escapeHtml(formatNumber(this.metrics.length))} metrics" aria-label="Filter metrics" data-filter id="metric-filter">
<span class="muted filter-status" data-filter-status></span>
<ul class="metric-list" id="metric-list" role="listbox" aria-label="Metrics"></ul>
</aside>
<section class="chart-card">
<div class="chart-heading"><h2 id="metric-name"></h2><span class="muted" id="sample-count"></span></div>
<div class="current"><span class="current-value" id="current">—</span><span class="muted" id="status">Waiting for the first sample…</span></div>
<div class="stats"><div><span class="muted">Min</span><strong id="stat-min">—</strong></div><div><span class="muted">Avg</span><strong id="stat-avg">—</strong></div><div><span class="muted">Max</span><strong id="stat-max">—</strong></div></div>
<div class="chart"><div class="y-axis"><span id="y-max"></span><span id="y-mid"></span><span id="y-min"></span></div>
<svg viewBox="0 0 600 200" preserveAspectRatio="none" role="img" aria-label="Metric samples over time" id="chart">
<line class="grid" x1="0" x2="600" y1="10" y2="10"></line><line class="grid" x1="0" x2="600" y1="100" y2="100"></line><line class="grid" x1="0" x2="600" y1="190" y2="190"></line>
<path id="area" class="area"></path><polyline id="line" class="line"></polyline></svg>
<div class="x-axis"><span id="x-start"></span><span>now</span></div></div>
</section>
</div>
<script nonce="${scriptNonce}">${FILTER_SCRIPT}
const vscode = acquireVsCodeApi();
const metrics = ${metricsJson};
const list = document.getElementById('metric-list');
const $ = id => document.getElementById(id);
let selected = ${JSON.stringify(this.selectedMetric).replace(/</g, '\\u003c')};
let samples = [];
const isBytes = id => /bytes|memory|heap|capacity|size/i.test(id) && !/count|ratio|records|PerSecond/i.test(id);
const isMillis = id => /(time|latency|duration)(ms)?$/i.test(id) && !/PerSecond|CPU\.Time/i.test(id);
function format(value) {
  if (!Number.isFinite(value)) return '—';
  if (isBytes(selected)) {
    const units = ['B', 'KB', 'MB', 'GB', 'TB']; let v = Math.abs(value), u = 0;
    while (v >= 1024 && u < units.length - 1) { v /= 1024; u++; }
    return (value < 0 ? '-' : '') + v.toFixed(v >= 100 || u === 0 ? 0 : 1) + ' ' + units[u];
  }
  if (isMillis(selected) && Math.abs(value) >= 1000) return (value / 1000).toFixed(1) + ' s';
  if (isMillis(selected)) return Math.round(value) + ' ms';
  const abs = Math.abs(value);
  if (abs >= 1e9) return (value / 1e9).toFixed(2) + 'B';
  if (abs >= 1e6) return (value / 1e6).toFixed(2) + 'M';
  if (abs >= 1e4) return (value / 1e3).toFixed(1) + 'K';
  return Number.isInteger(value) ? String(value) : value.toFixed(abs < 1 ? 3 : 2);
}
function renderList() {
  list.replaceChildren();
  for (const id of metrics) {
    const item = document.createElement('li');
    item.setAttribute('role', 'option');
    item.setAttribute('data-filter-item', '');
    item.setAttribute('aria-selected', String(id === selected));
    item.tabIndex = id === selected ? 0 : -1;
    item.textContent = id;
    item.title = id;
    item.addEventListener('click', () => choose(id));
    item.addEventListener('keydown', event => {
      const visible = [...list.querySelectorAll('li:not([hidden])')];
      const position = visible.indexOf(item);
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        const next = visible[position + (event.key === 'ArrowDown' ? 1 : -1)];
        if (next) next.focus();
      } else if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        choose(id);
      }
    });
    list.append(item);
  }
}
function choose(id) {
  if (id === selected) return;
  selected = id;
  samples = [];
  for (const item of list.children) {
    const on = item.textContent === id;
    item.setAttribute('aria-selected', String(on));
    item.tabIndex = on ? 0 : -1;
  }
  draw();
  $('status').textContent = 'Waiting for the first sample…';
  vscode.postMessage({ metricId: id });
}
function draw() {
  $('metric-name').textContent = selected || 'No metric selected';
  const values = samples.map(sample => sample.value);
  const last = values.at(-1);
  $('current').textContent = values.length ? format(last) : '—';
  $('sample-count').textContent = values.length ? values.length + ' sample' + (values.length === 1 ? '' : 's') : '';
  const low = values.length ? Math.min(...values) : NaN, high = values.length ? Math.max(...values) : NaN;
  $('stat-min').textContent = format(low);
  $('stat-max').textContent = format(high);
  $('stat-avg').textContent = values.length ? format(values.reduce((a, b) => a + b, 0) / values.length) : '—';
  const pad = (high - low) * 0.1 || Math.abs(high) * 0.1 || 1;
  const top = high + pad, bottom = Math.max(low - pad, low >= 0 ? 0 : -Infinity);
  const span = top - bottom || 1;
  $('y-max').textContent = values.length ? format(top) : '';
  $('y-mid').textContent = values.length ? format((top + bottom) / 2) : '';
  $('y-min').textContent = values.length ? format(bottom) : '';
  const first = samples[0]?.at;
  $('x-start').textContent = first ? Math.round((Date.now() - first) / 1000) + ' s ago' : '';
  if (!values.length) { $('line').setAttribute('points', ''); $('area').setAttribute('d', ''); return; }
  const points = values.map((value, index) => {
    const x = values.length === 1 ? 600 : index * 600 / (values.length - 1);
    const y = 190 - (value - bottom) * 180 / span;
    return [x, y];
  });
  $('line').setAttribute('points', points.map(point => point.join(',')).join(' '));
  $('area').setAttribute('d', 'M' + points[0][0] + ',190 L' + points.map(point => point.join(',')).join(' L') + ' L' + points.at(-1)[0] + ',190 Z');
}
window.addEventListener('message', event => {
  const message = event.data;
  if (message.type === 'sample') {
    if (message.metricId !== selected) return;
    samples.push({ value: message.value, at: Date.now() });
    if (samples.length > 60) samples.shift();
    $('status').textContent = 'Updated ' + new Date().toLocaleTimeString();
    $('status').classList.remove('error');
    draw();
  } else if (message.type === 'error') {
    $('status').textContent = message.message;
    $('status').classList.add('error');
  }
});
renderList();
draw();
</script>
</body>
</html>`;
    }

    private dispose(): void {
        if (this.timer) {
            clearInterval(this.timer);
        }
        for (const disposable of this.disposables) {
            disposable.dispose();
        }
        MetricChartPanel.panels.delete(this.key);
    }
}
