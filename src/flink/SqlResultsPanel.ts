import * as vscode from 'vscode';
import {
    badge,
    BASE_CSS,
    escapeHtml,
    FILTER_SCRIPT,
    formatDuration,
    formatNumber,
    nonce as createNonce,
    pageHeader,
    stateTone,
    tile,
    Tone
} from './webviewKit';
import { SqlGatewayStatementResult } from './types';

export interface SqlStatementPanelResult {
    statement: string;
    status: string;
    kind: string;
    durationMs?: number;
    result?: SqlGatewayStatementResult;
    error?: string;
}

const KIND_LABELS: Record<string, string> = {
    query: 'Query',
    insert: 'Insert',
    ddl: 'DDL',
    set: 'Set',
    show: 'Show',
    explain: 'Explain',
    other: 'Statement'
};

const ROW_KINDS: Record<string, { label: string; tone: Tone; title: string }> = {
    INSERT: { label: '+I', tone: 'ok', title: 'Insert' },
    UPDATE_BEFORE: { label: '-U', tone: 'warning', title: 'Update (retract old value)' },
    UPDATE_AFTER: { label: '+U', tone: 'info', title: 'Update (new value)' },
    DELETE: { label: '-D', tone: 'error', title: 'Delete' }
};

export class SqlResultsPanel {
    public static open(
        title: string,
        profileId: string,
        statements: SqlStatementPanelResult[]
    ): void {
        const panel = vscode.window.createWebviewPanel(
            'flinkSqlResults',
            title,
            vscode.ViewColumn.One,
            {
                enableScripts: true,
                enableCommandUris: ['ApacheFlink.openSqlJob'],
                localResourceRoots: []
            }
        );
        panel.webview.html = renderHtml(title, profileId, statements);
    }
}

const SQL_CSS = `
.toc{list-style:none;margin:0 0 18px;padding:0;border:1px solid var(--vscode-panel-border);border-radius:6px;overflow:hidden}
.toc li+li{border-top:1px solid var(--vscode-panel-border)}
.toc a{display:flex;align-items:center;gap:10px;padding:6px 12px;color:var(--vscode-foreground);text-decoration:none}
.toc a:hover{background:var(--vscode-list-hoverBackground)}
.toc .sql-line{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-family:var(--vscode-editor-font-family);font-size:var(--vscode-editor-font-size);color:var(--vscode-descriptionForeground)}
.dot{width:8px;height:8px;border-radius:50%;flex:0 0 8px}
.dot.ok{background:var(--vscode-testing-iconPassed,var(--vscode-charts-green))}
.dot.error{background:var(--vscode-errorForeground)}
.dot.warning{background:var(--vscode-editorWarning-foreground)}
.dot.info,.dot.neutral{background:var(--vscode-descriptionForeground)}
.statement{border:1px solid var(--vscode-panel-border);border-radius:6px;margin:0 0 16px;overflow:hidden;scroll-margin-top:12px}
.statement:target{border-color:var(--vscode-focusBorder)}
.statement-header{display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:8px 12px;background:var(--vscode-sideBar-background);border-bottom:1px solid var(--vscode-panel-border)}
.statement-header .grow{flex:1}
.statement-number{font-weight:600}
.statement-body{padding:12px;display:flex;flex-direction:column;gap:10px}
.statement-body .table-wrap{max-height:55vh}
.rowkind{display:inline-block;min-width:2.4em;text-align:center;border-radius:3px;font-family:var(--vscode-editor-font-family);font-size:.85em;font-weight:600;padding:0 4px}
.rowkind.ok{color:var(--vscode-testing-iconPassed,var(--vscode-charts-green));background:color-mix(in srgb,currentColor 14%,transparent)}
.rowkind.warning{color:var(--vscode-editorWarning-foreground);background:color-mix(in srgb,currentColor 14%,transparent)}
.rowkind.info{color:var(--vscode-charts-blue);background:color-mix(in srgb,currentColor 14%,transparent)}
.rowkind.error{color:var(--vscode-errorForeground);background:color-mix(in srgb,currentColor 14%,transparent)}
tr.retract td{opacity:.6}
td.rownum,th.rownum{width:1%;color:var(--vscode-descriptionForeground)}
td.cell{font-family:var(--vscode-editor-font-family);font-size:var(--vscode-editor-font-size)}
.ok-line{color:var(--vscode-testing-iconPassed,var(--vscode-charts-green))}
.result-meta{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
`;

function renderHtml(title: string, profileId: string, statements: SqlStatementPanelResult[]): string {
    const scriptNonce = createNonce();
    const fileName = title.replace(/^SQL Results:\s*/, '');
    const failed = statements.filter(item => statusTone(item) === 'error').length;
    const succeeded = statements.filter(item => statusTone(item) === 'ok').length;
    const notRun = statements.length - failed - succeeded;
    const totalMs = statements.reduce((sum, item) => sum + (item.result?.durationMs ?? item.durationMs ?? 0), 0);
    const rows = statements.reduce((sum, item) => sum + (item.kind === 'query' || item.kind === 'show' || item.kind === 'explain' ? item.result?.rows.length ?? 0 : 0), 0);
    const overall = failed
        ? badge('Failed', 'error')
        : notRun ? badge('Stopped early', 'warning') : badge('Completed', 'ok');
    const tiles = [
        tile('Succeeded', escapeHtml(formatNumber(succeeded)), { tone: succeeded ? 'ok' : undefined }),
        tile('Failed', escapeHtml(formatNumber(failed)), { tone: failed ? 'error' : undefined }),
        tile('Not run', escapeHtml(formatNumber(notRun)), { tone: notRun ? 'warning' : undefined }),
        tile('Rows returned', escapeHtml(formatNumber(rows))),
        tile('Total time', escapeHtml(formatDuration(totalMs)))
    ];
    const toc = statements.length > 1
        ? `<ol class="toc">${statements.map((statement, index) => (
            `<li><a href="#statement-${index + 1}"><span class="dot ${statusTone(statement)}"></span><span class="statement-number">#${index + 1}</span>`
            + `<span class="tag">${escapeHtml(KIND_LABELS[statement.kind] ?? statement.kind)}</span>`
            + `<span class="sql-line">${escapeHtml(statement.statement.replace(/\s+/g, ' ').trim())}</span>`
            + `<span class="muted">${escapeHtml(formatDuration(statement.result?.durationMs ?? statement.durationMs ?? 0))}</span></a></li>`
        )).join('')}</ol>`
        : '';
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${scriptNonce}';">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${escapeHtml(title)}</title>
<style>${BASE_CSS}${SQL_CSS}</style>
</head>
<body>
<main>${pageHeader('SQL results', fileName, {
    badgeHtml: overall,
    subtitle: `${statements.length} statement${statements.length === 1 ? '' : 's'} · ${new Date().toLocaleString()}`
})}<div class="tiles">${tiles.join('')}</div>${toc}${statements.map((statement, index) => renderStatement(statement, index, profileId)).join('')}</main>
<script nonce="${scriptNonce}">${FILTER_SCRIPT}</script>
</body>
</html>`;
}

function statusTone(statement: SqlStatementPanelResult): Tone {
    if (statement.status === 'SKIPPED') {
        return 'warning';
    }
    if (statement.error && statement.status !== 'CANCELED') {
        return 'error';
    }
    return stateTone(statement.status);
}

function renderStatement(statement: SqlStatementPanelResult, index: number, profileId: string): string {
    const result = statement.result;
    const rows = result?.rows ?? [];
    const duration = result?.durationMs ?? statement.durationMs ?? 0;
    const tone = statusTone(statement);
    const isResultSet = statement.kind === 'query' || statement.kind === 'show' || statement.kind === 'explain' || statement.kind === 'other';
    const job = result?.jobID && /^[0-9a-f]{32}$/i.test(result.jobID) && statement.kind === 'insert'
        ? `<a class="button button-secondary" href="${escapeHtml(jobCommandUri(profileId, result.jobID))}">Open job</a>`
        : '';
    const header = `<div class="statement-header"><span class="statement-number">#${index + 1}</span>`
        + `<span class="tag">${escapeHtml(KIND_LABELS[statement.kind] ?? statement.kind)}</span>`
        + `${badge(statement.status === 'FINISHED' ? 'Finished' : humanStatus(statement.status), tone)}`
        + `<span class="grow"></span>`
        + `${result && isResultSet ? `<span class="muted">${escapeHtml(`${formatNumber(rows.length)} row${rows.length === 1 ? '' : 's'}${result.truncated ? '+' : ''}`)}</span>` : ''}`
        + `<span class="muted">${escapeHtml(formatDuration(duration))}</span>${job}</div>`;
    const body: string[] = [`<pre class="code">${escapeHtml(statement.statement)}</pre>`];
    if (statement.error) {
        const [first, ...rest] = statement.error.split('\n');
        body.push(`<div class="callout ${tone === 'error' ? 'error' : 'warning'}"><div class="callout-title">${escapeHtml(first)}</div>${rest.length ? `<pre>${escapeHtml(rest.join('\n'))}</pre>` : ''}</div>`);
    }
    if (result) {
        body.push(renderResult(statement, result, isResultSet, index));
    }
    return `<section class="statement" id="statement-${index + 1}">${header}<div class="statement-body">${body.join('')}</div></section>`;
}

function renderResult(
    statement: SqlStatementPanelResult,
    result: SqlGatewayStatementResult,
    isResultSet: boolean,
    index: number
): string {
    const rows = result.rows;
    if (statement.kind === 'insert' && result.jobID) {
        return `<div class="ok-line">✓ Job submitted · <code>${escapeHtml(result.jobID)}</code></div>`;
    }
    const values = rows.map(row => rowValues(row, result.columns));
    if (!isResultSet && values.length <= 1 && (values[0] ?? []).every(cell => typeof cell !== 'object' || cell === null)) {
        const text = values[0]?.map(cell => formatCell(cell)).join(', ');
        return text ? `<div class="ok-line">✓ ${escapeHtml(text)}</div>` : '';
    }
    if (!rows.length) {
        return '<div class="empty">No rows returned.</div>';
    }
    const columns = result.columns.length ? result.columns : inferredColumns(values);
    const hasKinds = rows.some(row => typeof row.kind === 'string' || typeof row.rowKind === 'string')
        && rows.some(row => String(row.kind ?? row.rowKind ?? 'INSERT') !== 'INSERT');
    const numeric = columns.map((_, column) => values.every(row => row[column] === null || row[column] === undefined || typeof row[column] === 'number'));
    const head = `<tr><th class="rownum">#</th>${hasKinds ? '<th>Change</th>' : ''}${columns.map((column, position) => (
        `<th${numeric[position] ? ' class="num"' : ''}>${escapeHtml(column)}</th>`
    )).join('')}</tr>`;
    const body = rows.map((row, rowIndex) => {
        const kind = String(row.kind ?? row.rowKind ?? 'INSERT');
        const meta = ROW_KINDS[kind];
        const kindCell = hasKinds
            ? `<td>${meta ? `<span class="rowkind ${meta.tone}" title="${escapeHtml(meta.title)}">${escapeHtml(meta.label)}</span>` : escapeHtml(kind)}</td>`
            : '';
        return `<tr data-filter-item${kind === 'UPDATE_BEFORE' || kind === 'DELETE' ? ' class="retract"' : ''}><td class="num rownum">${rowIndex + 1}</td>${kindCell}`
            + `${columns.map((_, position) => cellHtml(values[rowIndex][position], numeric[position])).join('')}</tr>`;
    }).join('');
    const filter = rows.length > 15
        ? `<input class="filter" type="search" placeholder="Filter rows" aria-label="Filter rows of statement ${index + 1}" data-filter>`
        : '';
    const truncation = result.truncated
        ? `<span class="muted">Showing the first ${escapeHtml(formatNumber(rows.length))} rows (setting <code>flink.sql.maxRows</code>); the operation was cancelled after that.</span>`
        : `<span class="muted">${escapeHtml(formatNumber(rows.length))} row${rows.length === 1 ? '' : 's'}${hasKinds ? ' in the changelog' : ''}</span>`;
    const legend = hasKinds
        ? '<div class="legend"><span><span class="rowkind ok">+I</span> insert</span><span><span class="rowkind warning">-U</span> retract</span><span><span class="rowkind info">+U</span> update</span><span><span class="rowkind error">-D</span> delete</span></div>'
        : '';
    return `<div data-filter-scope><div class="result-meta">${truncation}${filter}</div>`
        + `<div class="table-wrap"><table><thead>${head}</thead><tbody>${body}</tbody></table></div>${legend}</div>`;
}

function humanStatus(status: string): string {
    return status.charAt(0) + status.slice(1).toLowerCase().replace(/_/g, ' ');
}

function rowValues(row: SqlGatewayStatementResult['rows'][number], columns: string[]): unknown[] {
    if (Array.isArray(row.fields)) {
        return row.fields;
    }
    if (columns.length) {
        return columns.map(column => row[column]);
    }
    return Object.entries(row).filter(([key]) => key !== 'kind' && key !== 'rowKind').map(([, value]) => value);
}

function inferredColumns(values: unknown[][]): string[] {
    const count = values.reduce((maximum, row) => Math.max(maximum, row.length), 0);
    return Array.from({ length: count }, (_value, index) => `Column ${index + 1}`);
}

function cellHtml(value: unknown, numeric: boolean): string {
    if (value === null || value === undefined) {
        return `<td class="cell${numeric ? ' num' : ''}"><span class="null">NULL</span></td>`;
    }
    return `<td class="cell${numeric ? ' num' : ''}">${escapeHtml(formatCell(value))}</td>`;
}

function formatCell(value: unknown): string {
    if (value === null || value === undefined) {
        return 'NULL';
    }
    return typeof value === 'string' ? value : JSON.stringify(value);
}

function jobCommandUri(profileId: string, jobId: string): string {
    return `command:ApacheFlink.openSqlJob?${encodeURIComponent(JSON.stringify([profileId, jobId]))}`;
}
