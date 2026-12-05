import * as vscode from 'vscode';
import {
    badge,
    BASE_CSS,
    escapeHtml,
    FILTER_SCRIPT,
    formatBytes,
    formatDuration,
    formatNumber,
    formatRelative,
    formatTimestamp,
    humanize,
    nonce as createNonce,
    pageHeader,
    section,
    segmentedBar,
    smartValue,
    stateTone,
    tile,
    Tone
} from './webviewKit';

export type FlinkPanelType =
    | 'overview'
    | 'job'
    | 'plan'
    | 'exceptions'
    | 'configuration'
    | 'checkpoints'
    | 'checkpoint'
    | 'subtasks'
    | 'vertex'
    | 'backpressure'
    | 'flamegraph'
    | 'watermarks'
    | 'taskManagers'
    | 'taskManager'
    | 'jobManager'
    | 'logs'
    | 'threadDump'
    | 'environment'
    | 'jarPlan'
    | 'savepoint'
    | 'details';

type DataRecord = Record<string, unknown>;

interface Rendered {
    body: string;
    badgeHtml?: string;
    subtitle?: string;
    eyebrow?: string;
    /** Replaces the generic panel title (e.g. "Job Overview") with the resource's own name. */
    heading?: string;
}

const TYPE_LABELS: Record<FlinkPanelType, string> = {
    overview: 'Cluster',
    job: 'Job',
    plan: 'Execution plan',
    exceptions: 'Exceptions',
    configuration: 'Configuration',
    checkpoints: 'Checkpoints',
    checkpoint: 'Checkpoint',
    subtasks: 'Checkpoint subtasks',
    vertex: 'Vertex',
    backpressure: 'Backpressure',
    flamegraph: 'Flame graph',
    watermarks: 'Watermarks',
    taskManagers: 'Task managers',
    taskManager: 'Task manager',
    jobManager: 'Job manager',
    logs: 'Logs',
    threadDump: 'Thread dump',
    environment: 'Environment',
    jarPlan: 'JAR plan',
    savepoint: 'Savepoint',
    details: 'Details'
};

const LONG_MIN = '-9223372036854775808';

export class FlinkDetailPanel {
    private static readonly panels = new Map<string, vscode.WebviewPanel>();

    public static async open(
        clusterId: string,
        resourceId: string,
        title: string,
        type: FlinkPanelType,
        data: unknown
    ): Promise<void> {
        const key = `${clusterId}:${resourceId}`;
        const existing = this.panels.get(key);
        if (existing) {
            existing.title = title;
            existing.webview.html = this.html(title, type, data, resourceId);
            existing.reveal(vscode.ViewColumn.One);
            return;
        }

        const panel = vscode.window.createWebviewPanel(
            'flinkResource',
            title,
            vscode.ViewColumn.One,
            { enableScripts: true, localResourceRoots: [] }
        );
        panel.webview.html = this.html(title, type, data, resourceId);
        this.panels.set(key, panel);
        panel.onDidDispose(() => this.panels.delete(key));
    }

    private static html(title: string, type: FlinkPanelType, data: unknown, resourceId: string): string {
        const scriptNonce = createNonce();
        const rendered = render(type, data);
        const subtitle = rendered.subtitle ?? (resourceId.startsWith('/') ? resourceId : undefined);
        return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${scriptNonce}';">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${escapeHtml(title)}</title>
<style>${BASE_CSS}${DETAIL_CSS}</style>
</head>
<body>
<main>${pageHeader(rendered.eyebrow ?? TYPE_LABELS[type], rendered.heading ?? title, { badgeHtml: rendered.badgeHtml, subtitle })}${rendered.body}</main>
<script nonce="${scriptNonce}">${FILTER_SCRIPT}</script>
</body>
</html>`;
    }
}

const DETAIL_CSS = `
.plan-node{display:flex;flex-direction:column;gap:6px;padding:10px 12px}
.plan-node+.plan-node{border-top:1px solid var(--vscode-panel-border)}
.plan-node-header{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.plan-node-header strong{overflow-wrap:anywhere}
.plan-index{flex:0 0 22px;height:22px;display:grid;place-items:center;border-radius:50%;font-size:.82em;font-weight:600;border:2px solid var(--vscode-panel-border)}
.plan-inputs{font-size:.88em;color:var(--vscode-descriptionForeground)}
.log-toolbar{display:flex;gap:6px;align-items:center;flex-wrap:wrap}
.log{counter-reset:line;max-height:75vh;overflow:auto;padding:8px 0;font-family:var(--vscode-editor-font-family);font-size:var(--vscode-editor-font-size);background:var(--vscode-textCodeBlock-background);border-radius:6px}
.log .line{display:block;white-space:pre;padding:0 12px 0 64px;position:relative;min-height:1.4em}
.log.wrap .line{white-space:pre-wrap;overflow-wrap:anywhere}
.log .line::before{counter-increment:line;content:counter(line);position:absolute;left:0;width:48px;text-align:right;color:var(--vscode-descriptionForeground);opacity:.6}
.log .l-error{color:var(--vscode-errorForeground);background:color-mix(in srgb,var(--vscode-errorForeground) 8%,transparent)}
.log .l-warning{color:var(--vscode-editorWarning-foreground)}
.log[data-level=error] .line:not(.l-error){display:none}
.log[data-level=warning] .line:not(.l-error):not(.l-warning){display:none}
.filter-status{font-size:.85em}
.pct{display:flex;align-items:center;gap:8px;min-width:160px}
.pct .bar{flex:1}
.pct span{min-width:3.5em;text-align:right;font-variant-numeric:tabular-nums}
.split{display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:16px}
.path{display:flex;align-items:center;gap:8px}
.path code{overflow-wrap:anywhere}
`;

function render(type: FlinkPanelType, data: unknown): Rendered {
    switch (type) {
        case 'overview':
            return renderOverview(data);
        case 'job':
            return renderJob(data);
        case 'plan':
        case 'jarPlan':
            return renderPlan(data);
        case 'exceptions':
            return renderExceptions(data);
        case 'configuration':
            return renderConfiguration(data);
        case 'environment':
            return renderEnvironment(data);
        case 'checkpoints':
            return renderCheckpoints(data);
        case 'checkpoint':
        case 'subtasks':
            return renderCheckpointDetails(data);
        case 'vertex':
            return renderVertex(data);
        case 'backpressure':
            return renderBackpressure(data);
        case 'watermarks':
            return renderWatermarks(data);
        case 'taskManagers':
            return renderTaskManagers(data);
        case 'taskManager':
            return renderTaskManager(data);
        case 'logs':
            return renderLogs(data);
        case 'threadDump':
            return renderThreadDump(data);
        case 'savepoint':
            return renderSavepoint(data);
        default:
            return renderDetails(data);
    }
}

function renderOverview(data: unknown): Rendered {
    const record = asRecord(data);
    const overview = asRecord(record['overview'] ?? data);
    const total = num(overview['slots-total']);
    const available = num(overview['slots-available']);
    const used = total !== undefined && available !== undefined ? total - available : undefined;
    const failed = num(overview['jobs-failed']) ?? 0;
    const tiles = [
        tile('Flink version', escapeHtml(text(overview['flink-version'] ?? asRecord(record['config'])['flink-version'])), {
            note: overview['flink-commit'] ? `commit ${text(overview['flink-commit'])}` : undefined
        }),
        tile('Task managers', escapeHtml(formatNumber(overview['taskmanagers']))),
        tile('Slots in use', `${escapeHtml(formatNumber(used))}<span class="muted"> / ${escapeHtml(formatNumber(total))}</span>`, {
            note: available !== undefined ? `${formatNumber(available)} available` : undefined
        }),
        tile('Running jobs', escapeHtml(formatNumber(overview['jobs-running'])), { tone: num(overview['jobs-running']) ? 'ok' : undefined }),
        tile('Finished jobs', escapeHtml(formatNumber(overview['jobs-finished']))),
        tile('Failed jobs', escapeHtml(formatNumber(failed)), { tone: failed ? 'error' : undefined }),
        tile('Canceled jobs', escapeHtml(formatNumber(overview['jobs-cancelled'] ?? overview['jobs-canceled'])))
    ];
    const slots = total
        ? section('Slot usage', `<div class="panel padded">${segmentedBar([
            { label: 'In use', value: used ?? 0, tone: 'info' },
            { label: 'Available', value: available ?? 0, tone: 'neutral' }
        ])}</div>`)
        : '';
    const metrics = array(record['metrics']);
    return {
        body: `<div class="tiles">${tiles.join('')}</div>${slots}`
            + (metrics.length ? section('JobManager metrics', metricsTable(metrics), { count: metrics.length, filter: 'Filter metrics' }) : '')
            + (record['jobManagerConfig'] !== undefined
                ? section('JobManager configuration', keyValueTable(configEntries(record['jobManagerConfig'])), {
                    count: configEntries(record['jobManagerConfig']).length,
                    filter: 'Filter configuration'
                })
                : '')
    };
}

function renderJob(data: unknown): Rendered {
    const job = asRecord(data);
    const vertices = array(job['vertices']).map(asRecord);
    const statusCounts = asRecord(job['status-counts'] ?? job['tasks']);
    const state = text(job['state']);
    const maxParallelism = vertices.reduce((maximum, vertex) => Math.max(maximum, num(vertex['parallelism']) ?? 0), 0);
    const vertexStates = Object.values(statusCounts).reduce<number>((sum, item) => sum + (num(item) ?? 0), 0);
    const totalTasks = vertices.reduce((sum, vertex) => sum + (num(vertex['parallelism']) ?? 0), 0);
    const tiles = [
        tile('Duration', escapeHtml(formatDuration(job['duration'])), { note: relativeNote(job['start-time']) }),
        tile('Started', escapeHtml(formatTimestamp(job['start-time'])), { small: true }),
        tile('Vertices', escapeHtml(formatNumber(vertices.length))),
        tile('Max parallelism', escapeHtml(formatNumber(maxParallelism || undefined))),
        tile('Tasks', escapeHtml(formatNumber(totalTasks || undefined)), {
            note: num(statusCounts['FAILED']) ? `${formatNumber(statusCounts['FAILED'])} vertices failed` : undefined,
            tone: num(statusCounts['FAILED']) ? 'error' : undefined
        })
    ];
    if (num(job['end-time']) !== undefined && (num(job['end-time']) ?? -1) > 0) {
        tiles.push(tile('Ended', escapeHtml(formatTimestamp(job['end-time'])), { small: true }));
    }
    const taskBar = vertexStates
        ? section('Vertex status', `<div class="panel padded">${taskStatusBar(statusCounts)}</div>`)
        : '';
    const vertexRows = vertices.map(vertex => {
        const metrics = asRecord(vertex['metrics']);
        return `<tr data-filter-item><td>${escapeHtml(text(vertex['name']))}<div class="muted mono">${escapeHtml(text(vertex['id']))}</div></td>`
            + `<td>${badge(text(vertex['status']))}</td>`
            + `<td class="num">${escapeHtml(formatNumber(vertex['parallelism']))}</td>`
            + `<td class="num">${escapeHtml(formatNumber(metrics['read-records']))}</td>`
            + `<td class="num">${escapeHtml(formatNumber(metrics['write-records']))}</td>`
            + `<td class="num">${escapeHtml(formatBytes(metrics['read-bytes']))}</td>`
            + `<td class="num">${escapeHtml(formatBytes(metrics['write-bytes']))}</td>`
            + `<td class="num">${escapeHtml(formatDuration(vertex['duration']))}</td>`
            + `<td>${taskStatusBar(asRecord(vertex['tasks']), false)}</td></tr>`;
    }).join('');
    const vertexTable = vertices.length
        ? `<div class="table-wrap"><table><thead><tr><th>Vertex</th><th>Status</th><th class="num">Parallelism</th><th class="num">Records in</th><th class="num">Records out</th><th class="num">Bytes in</th><th class="num">Bytes out</th><th class="num">Duration</th><th>Tasks</th></tr></thead><tbody>${vertexRows}</tbody></table></div>`
        : '';
    const timestamps = Object.entries(asRecord(job['timestamps']))
        .filter(([, value]) => (num(value) ?? 0) > 0)
        .sort(([, left], [, right]) => (num(left) ?? 0) - (num(right) ?? 0));
    const timeline = timestamps.length
        ? section('State history', `<div class="table-wrap"><table><tbody>${timestamps.map(([name, value]) => (
            `<tr><td>${badge(name)}</td><td>${escapeHtml(formatTimestamp(value))}</td><td class="muted">${escapeHtml(formatRelative(value))}</td></tr>`
        )).join('')}</tbody></table></div>`)
        : '';
    return {
        badgeHtml: state !== '—' ? badge(state) : undefined,
        heading: typeof job['name'] === 'string' && job['name'] ? job['name'] : undefined,
        subtitle: [text(job['jid']), job['job-type'] ? humanize(text(job['job-type'])) : ''].filter(item => item && item !== '—').join(' · '),
        body: `<div class="tiles">${tiles.join('')}</div>${taskBar}`
            + section('Vertices', vertexTable, { count: vertices.length, filter: vertices.length > 4 ? 'Filter vertices' : undefined })
            + timeline
            + rawDetails(job, ['vertices', 'plan', 'timestamps', 'status-counts', 'tasks'])
    };
}

function taskStatusBar(counts: DataRecord, legend = true): string {
    const tones: Record<string, Tone> = {
        RUNNING: 'ok',
        FINISHED: 'info',
        FAILED: 'error',
        CANCELED: 'warning',
        CANCELING: 'warning',
        CREATED: 'neutral',
        SCHEDULED: 'neutral',
        DEPLOYING: 'neutral',
        INITIALIZING: 'neutral',
        RECONCILING: 'neutral'
    };
    return segmentedBar(Object.entries(counts)
        .map(([name, value]) => ({ label: humanize(name), value: num(value) ?? 0, tone: tones[name.toUpperCase()] ?? 'neutral' })), legend)
        || '<span class="muted">—</span>';
}

function renderPlan(data: unknown): Rendered {
    const record = asRecord(data);
    const plan = asRecord(record['plan'] ?? data);
    const nodes = array(plan['nodes']).map(asRecord);
    const names = new Map(nodes.map((node, index) => [text(node['id']), `#${index + 1}`]));
    const body = nodes.map((node, index) => {
        const description = text(node['description']).replace(/<br\s*\/?>/gi, '\n');
        const [firstLine] = description.split('\n');
        const inputs = array(node['inputs']).map(asRecord).map(input => (
            `${names.get(text(input['id'])) ?? text(input['id'])} via ${text(input['ship_strategy'])}${input['exchange'] ? ` (${text(input['exchange'])})` : ''}`
        ));
        return `<div class="plan-node" data-filter-item><div class="plan-node-header"><span class="plan-index">${index + 1}</span>`
            + `<strong>${escapeHtml(operatorName(firstLine))}</strong><span class="tag">parallelism ${escapeHtml(formatNumber(node['parallelism']))}</span></div>`
            + `${inputs.length ? `<div class="plan-inputs">← ${escapeHtml(inputs.join(', '))}</div>` : '<div class="plan-inputs">Source</div>'}`
            + `<pre class="code">${escapeHtml(description)}</pre></div>`;
    }).join('');
    return {
        subtitle: [text(plan['name']), plan['type'] ? humanize(text(plan['type'])) : ''].filter(item => item && item !== '—').join(' · ') || undefined,
        body: section('Operators', nodes.length ? `<div class="panel">${body}</div>` : '', { count: nodes.length, filter: nodes.length > 3 ? 'Filter operators' : undefined })
            + rawDetails(record, ['plan'])
    };
}

function operatorName(line: string): string {
    const match = /^\s*(?:\[\d+\]:)?\s*([^([]+)/.exec(line);
    return (match?.[1] ?? line).replace(/^\+-\s*/, '').trim() || 'Operator';
}

function renderExceptions(data: unknown): Rendered {
    const record = asRecord(data);
    const root = record['root-exception'];
    const entries = array(asRecord(record['exceptionHistory'])['entries'] ?? record['all-exceptions'] ?? record['exceptions']).map(asRecord);
    const rootBlock = typeof root === 'string' && root
        ? `<div class="callout error"><div class="callout-title">Root cause${record['timestamp'] ? ` · ${escapeHtml(formatTimestamp(record['timestamp']))}` : ''}</div><pre>${escapeHtml(root)}</pre></div>`
        : '<div class="callout"><div class="callout-title">No failures</div><span class="muted">This job has not reported a root exception.</span></div>';
    const items = entries.map(entry => {
        const name = text(entry['exceptionName'] ?? firstLine(text(entry['exception'] ?? entry['stacktrace'])));
        const task = text(entry['taskName'] ?? entry['task']);
        const when = entry['timestamp'];
        const labels = Object.entries(asRecord(entry['failureLabels'])).map(([key, value]) => `<span class="tag">${escapeHtml(`${key}: ${text(value)}`)}</span>`).join(' ');
        const location = text(entry['endpoint'] ?? entry['location']);
        return `<details class="item" data-filter-item><summary><span class="grow"><strong>${escapeHtml(shortClass(name))}</strong>`
            + `${task !== '—' ? ` <span class="muted">in ${escapeHtml(task)}</span>` : ''}</span>${labels}`
            + `<span class="muted">${escapeHtml(formatRelative(when) || formatTimestamp(when))}</span></summary>`
            + `<div class="item-body"><dl class="nested"><dt>Exception</dt><dd>${escapeHtml(name)}</dd><dt>Time</dt><dd>${escapeHtml(formatTimestamp(when))}</dd>`
            + `${location !== '—' ? `<dt>Location</dt><dd class="mono">${escapeHtml(location)}</dd>` : ''}`
            + `${entry['taskManagerId'] ? `<dt>Task manager</dt><dd class="mono">${escapeHtml(text(entry['taskManagerId']))}</dd>` : ''}</dl>`
            + `<pre class="code">${escapeHtml(text(entry['stacktrace'] ?? entry['exception']))}</pre></div></details>`;
    }).join('');
    return {
        badgeHtml: entries.length ? badge(`${entries.length} failure${entries.length === 1 ? '' : 's'}`, 'error') : badge('No failures', 'ok'),
        body: rootBlock
            + section('Exception history', items, { count: entries.length, filter: entries.length > 3 ? 'Filter exceptions' : undefined })
            + (record['truncated'] === true ? '<p class="muted">Flink truncated the exception history.</p>' : '')
    };
}

function renderConfiguration(data: unknown): Rendered {
    const entries = configEntries(data);
    return {
        body: section('Properties', keyValueTable(entries), { count: entries.length, filter: 'Filter properties' })
    };
}

function renderEnvironment(data: unknown): Rendered {
    const record = asRecord(data);
    if (Array.isArray(record['environment']) || Array.isArray(data)) {
        return renderConfiguration(record['environment'] ?? data);
    }
    const jvm = asRecord(record['jvm']);
    const options = array(jvm['options']).map(String);
    const classpath = array(record['classpath']).map(String);
    const listBody = (items: string[]): string => items.length
        ? `<div class="table-wrap"><table><tbody>${items.map(item => `<tr data-filter-item><td class="id">${escapeHtml(item)}</td></tr>`).join('')}</tbody></table></div>`
        : '';
    return {
        body: `<div class="tiles">${tile('JVM', escapeHtml(text(jvm['version'])), { small: true })}${tile('Architecture', escapeHtml(text(jvm['arch'])), { small: true })}`
            + `${tile('JVM options', escapeHtml(formatNumber(options.length)))}${tile('Classpath entries', escapeHtml(formatNumber(classpath.length)))}</div>`
            + section('JVM options', listBody(options), { count: options.length, filter: 'Filter options' })
            + section('Classpath', listBody(classpath), { count: classpath.length, filter: 'Filter classpath' })
    };
}

function renderCheckpoints(data: unknown): Rendered {
    const record = asRecord(data);
    const counts = asRecord(record['counts']);
    const failed = num(counts['failed']) ?? 0;
    const history = array(record['history']).map(asRecord);
    const summary = asRecord(record['summary']);
    const latest = asRecord(record['latest']);
    const latestCompleted = asRecord(latest['completed']);
    const latestFailed = asRecord(latest['failed']);
    const tiles = [
        tile('Completed', escapeHtml(formatNumber(counts['completed'])), { tone: 'ok' }),
        tile('Failed', escapeHtml(formatNumber(failed)), { tone: failed ? 'error' : undefined }),
        tile('In progress', escapeHtml(formatNumber(counts['in_progress'] ?? counts['in-progress']))),
        tile('Restored', escapeHtml(formatNumber(counts['restored']))),
        tile('Last completed', escapeHtml(latestCompleted['id'] !== undefined ? `#${text(latestCompleted['id'])}` : '—'), {
            note: relativeNote(latestCompleted['latest_ack_timestamp'] ?? latestCompleted['trigger_timestamp'])
        })
    ];
    const statKeys = ['min', 'avg', 'max', 'p50', 'p90', 'p99'].filter(key => Object.values(summary).some(stats => asRecord(stats)[key] !== undefined));
    const summaryRows = Object.entries(summary).map(([name, stats]) => {
        const values = asRecord(stats);
        const format = /size|data/.test(name) ? formatBytes : /duration/.test(name) ? formatDuration : formatNumber;
        return `<tr><td>${escapeHtml(humanize(name))}</td>${statKeys.map(key => `<td class="num">${escapeHtml(values[key] === undefined ? '—' : format(values[key]))}</td>`).join('')}</tr>`;
    }).join('');
    const failedCallout = latestFailed['failure_message']
        ? `<div class="callout error"><div class="callout-title">Latest failure · checkpoint #${escapeHtml(text(latestFailed['id']))} · ${escapeHtml(formatRelative(latestFailed['failure_timestamp']))}</div><pre>${escapeHtml(text(latestFailed['failure_message']))}</pre></div>`
        : '';
    const historyRows = history.map(item => {
        const acked = `${formatNumber(item['num_acknowledged_subtasks'])}/${formatNumber(item['num_subtasks'])}`;
        return `<tr data-filter-item><td class="num">#${escapeHtml(text(item['id']))}</td><td>${badge(text(item['status']))}</td>`
            + `<td>${escapeHtml(item['is_savepoint'] ? 'Savepoint' : humanize(text(item['checkpoint_type'] ?? 'checkpoint')))}</td>`
            + `<td title="${escapeHtml(formatTimestamp(item['trigger_timestamp']))}">${escapeHtml(formatRelative(item['trigger_timestamp']))}</td>`
            + `<td class="num">${escapeHtml(formatDuration(item['end_to_end_duration']))}</td>`
            + `<td class="num">${escapeHtml(formatBytes(item['checkpointed_size'] ?? item['state_size']))}</td>`
            + `<td class="num">${escapeHtml(acked)}</td>`
            + `<td class="id">${escapeHtml(item['external_path'] ? text(item['external_path']) : '')}</td></tr>`;
    }).join('');
    return {
        body: `<div class="tiles">${tiles.join('')}</div>${failedCallout}`
            + (summaryRows ? section('Summary', `<div class="table-wrap"><table><thead><tr><th></th>${statKeys.map(key => `<th class="num">${escapeHtml(key.toUpperCase().startsWith('P') ? key.toUpperCase() : humanize(key))}</th>`).join('')}</tr></thead><tbody>${summaryRows}</tbody></table></div>`) : '')
            + section('History', history.length
                ? `<div class="table-wrap"><table><thead><tr><th class="num">ID</th><th>Status</th><th>Type</th><th>Triggered</th><th class="num">Duration</th><th class="num">Size</th><th class="num">Acknowledged</th><th>Location</th></tr></thead><tbody>${historyRows}</tbody></table></div>`
                : '', { count: history.length, filter: history.length > 5 ? 'Filter checkpoints' : undefined })
    };
}

function renderCheckpointDetails(data: unknown): Rendered {
    const details = asRecord(data);
    const status = text(details['status']);
    const acked = details['num_acknowledged_subtasks'] !== undefined
        ? `${formatNumber(details['num_acknowledged_subtasks'])}/${formatNumber(details['num_subtasks'])}`
        : '—';
    const tiles = [
        tile('Triggered', escapeHtml(formatTimestamp(details['trigger_timestamp'])), { small: true, note: formatRelative(details['trigger_timestamp']) }),
        tile('Duration', escapeHtml(formatDuration(details['end_to_end_duration']))),
        tile('Checkpointed size', escapeHtml(formatBytes(details['checkpointed_size']))),
        tile('Full state size', escapeHtml(formatBytes(details['state_size']))),
        tile('Acknowledged', escapeHtml(acked))
    ];
    const tasks = Object.entries(asRecord(details['tasks'])).map(([id, value]) => ({ vertex: id, ...asRecord(value) }));
    const subtasks = array(details['subtasks']);
    const path = details['external_path']
        ? `<div class="callout"><div class="callout-title">Stored at</div><code>${escapeHtml(text(details['external_path']))}</code></div>`
        : '';
    return {
        badgeHtml: status !== '—' ? badge(status) : undefined,
        subtitle: details['id'] !== undefined ? `Checkpoint #${text(details['id'])}` : undefined,
        body: `<div class="tiles">${tiles.join('')}</div>${path}`
            + (tasks.length ? section('Per vertex', objectTable(tasks), { count: tasks.length }) : '')
            + (subtasks.length ? section('Subtasks', objectTable(subtasks), { count: subtasks.length, filter: 'Filter subtasks' }) : '')
            + rawDetails(details, ['tasks', 'subtasks'])
    };
}

function renderVertex(data: unknown): Rendered {
    const vertex = asRecord(data);
    const subtasks = array(vertex['subtasks']).map(asRecord);
    const counts: DataRecord = {};
    for (const subtask of subtasks) {
        const status = text(subtask['status']).toUpperCase();
        counts[status] = (num(counts[status]) ?? 0) + 1;
    }
    const rows = subtasks.map(subtask => {
        const metrics = asRecord(subtask['metrics']);
        return `<tr data-filter-item><td class="num">${escapeHtml(text(subtask['subtask']))}</td><td>${badge(text(subtask['status']))}</td>`
            + `<td class="num">${escapeHtml(text(subtask['attempt']))}</td><td class="id">${escapeHtml(text(subtask['endpoint'] ?? subtask['host']))}</td>`
            + `<td class="num">${escapeHtml(formatNumber(metrics['read-records']))}</td><td class="num">${escapeHtml(formatNumber(metrics['write-records']))}</td>`
            + `<td class="num">${escapeHtml(formatDuration(subtask['duration']))}</td></tr>`;
    }).join('');
    return {
        subtitle: text(vertex['id']),
        eyebrow: 'Vertex',
        heading: typeof vertex['name'] === 'string' && vertex['name'] ? vertex['name'] : undefined,
        body: `<div class="tiles">${tile('Parallelism', escapeHtml(formatNumber(vertex['parallelism'])))}${tile('Max parallelism', escapeHtml(formatNumber(vertex['maxParallelism'])))}`
            + `${tile('Subtasks', escapeHtml(formatNumber(subtasks.length)))}</div>`
            + (subtasks.length ? section('Subtask status', `<div class="panel padded">${taskStatusBar(counts)}</div>`) : '')
            + section('Subtasks', subtasks.length
                ? `<div class="table-wrap"><table><thead><tr><th class="num">#</th><th>Status</th><th class="num">Attempt</th><th>Endpoint</th><th class="num">Records in</th><th class="num">Records out</th><th class="num">Duration</th></tr></thead><tbody>${rows}</tbody></table></div>`
                : '', { count: subtasks.length, filter: subtasks.length > 8 ? 'Filter subtasks' : undefined })
    };
}

function renderBackpressure(data: unknown): Rendered {
    const result = asRecord(data);
    const subtasks = array(result['subtasks']).map(asRecord);
    const level = text(result['backpressureLevel'] ?? result['backpressure-level']);
    const percent = (value: unknown): number => Math.max(0, Math.min(100, (num(value) ?? 0) * 100));
    const rows = subtasks.map(subtask => {
        const backpressured = percent(subtask['ratio'] ?? subtask['backPressuredRatio']);
        const busy = percent(subtask['busyRatio']);
        const idle = percent(subtask['idleRatio']);
        return `<tr><td class="num">${escapeHtml(text(subtask['subtask']))}</td>`
            + `<td>${badge(text(subtask['backpressureLevel'] ?? subtask['backpressure-level']).toUpperCase())}</td>`
            + `<td>${segmentedBar([
                { label: 'Backpressured', value: backpressured, tone: 'error' },
                { label: 'Busy', value: busy, tone: 'warning' },
                { label: 'Idle', value: idle, tone: 'neutral' }
            ], false)}</td>`
            + `<td class="num">${backpressured.toFixed(0)}%</td><td class="num">${busy.toFixed(0)}%</td><td class="num">${idle.toFixed(0)}%</td></tr>`;
    }).join('');
    const sampling = text(result['status']).toLowerCase() === 'deprecated'
        ? '<div class="callout warning">Flink is still sampling; refresh in a few seconds for current values.</div>'
        : '';
    return {
        badgeHtml: level !== '—' ? badge(`${level.toUpperCase()} backpressure`, stateTone(level)) : undefined,
        body: `<div class="tiles">${tile('Overall level', escapeHtml(level.toUpperCase()), { tone: stateTone(level) === 'neutral' ? 'ok' : stateTone(level) })}`
            + `${tile('Sampled', escapeHtml(formatRelative(result['end-timestamp']) || '—'), { small: true })}${tile('Subtasks', escapeHtml(formatNumber(subtasks.length)))}</div>${sampling}`
            + section('Time spent per subtask', subtasks.length
                ? `<div class="table-wrap"><table><thead><tr><th class="num">#</th><th>Level</th><th>Distribution</th><th class="num">Backpressured</th><th class="num">Busy</th><th class="num">Idle</th></tr></thead><tbody>${rows}</tbody></table></div>`
                + '<div class="legend"><span><i class="error"></i>Backpressured</span><span><i class="warning"></i>Busy</span><span><i class="neutral"></i>Idle</span></div>'
                : '', { count: subtasks.length })
    };
}

function renderWatermarks(data: unknown): Rendered {
    const record = asRecord(data);
    const items = array(Array.isArray(data) ? data : record['watermarks'] ?? record['subtasks']).map(asRecord);
    const now = Date.now();
    const values = items.map(item => text(item['value'])).filter(item => item !== LONG_MIN && Number.isFinite(Number(item))).map(Number);
    const minimum = values.length ? Math.min(...values) : undefined;
    const rows = items.map(item => {
        const id = text(item['id']);
        const subtask = /^(\d+)\./.exec(id)?.[1] ?? id;
        const raw = text(item['value']);
        const value = Number(raw);
        const missing = raw === LONG_MIN || !Number.isFinite(value);
        const lagging = !missing && minimum !== undefined && value === minimum && values.length > 1;
        return `<tr><td class="num">${escapeHtml(subtask)}</td>`
            + `<td>${missing ? '<span class="null">No watermark yet</span>' : escapeHtml(formatTimestamp(value))}${lagging ? ' <span class="tag">lowest</span>' : ''}</td>`
            + `<td class="num">${missing ? '—' : escapeHtml(formatDuration(now - value))}</td></tr>`;
    }).join('');
    return {
        body: `<div class="tiles">${tile('Lowest watermark', escapeHtml(minimum !== undefined ? formatTimestamp(minimum) : 'None yet'), { small: true })}`
            + `${tile('Behind now', escapeHtml(minimum !== undefined ? formatDuration(now - minimum) : '—'))}`
            + `${tile('Without watermark', escapeHtml(formatNumber(items.length - values.length)), { tone: items.length - values.length ? 'warning' : undefined })}</div>`
            + section('Watermark per subtask', items.length
                ? `<div class="table-wrap"><table><thead><tr><th class="num">Subtask</th><th>Watermark</th><th class="num">Behind now</th></tr></thead><tbody>${rows}</tbody></table></div>`
                : '', { count: items.length })
    };
}

function renderTaskManagers(data: unknown): Rendered {
    const record = asRecord(data);
    const managers = array(record['taskmanagers'] ?? record['taskManagers'] ?? data);
    return { body: section('Task managers', objectTable(managers), { count: managers.length, filter: managers.length > 5 ? 'Filter task managers' : undefined }) };
}

function renderTaskManager(data: unknown): Rendered {
    const manager = asRecord(data);
    const hardware = asRecord(manager['hardware']);
    const slots = num(manager['slotsNumber'] ?? manager['slots-number']);
    const free = num(manager['freeSlots'] ?? manager['free-slots']);
    const used = slots !== undefined && free !== undefined ? slots - free : undefined;
    const memory = asRecord(manager['memoryConfiguration']);
    const tiles = [
        tile('Slots in use', `${escapeHtml(formatNumber(used))}<span class="muted"> / ${escapeHtml(formatNumber(slots))}</span>`),
        tile('CPU cores', escapeHtml(formatNumber(hardware['cpuCores']))),
        tile('Physical memory', escapeHtml(formatBytes(hardware['physicalMemory']))),
        tile('Free memory', escapeHtml(formatBytes(hardware['freeMemory']))),
        tile('Managed memory', escapeHtml(formatBytes(hardware['managedMemory']))),
        tile('Last heartbeat', escapeHtml(formatRelative(manager['timeSinceLastHeartbeat']) || '—'), { small: true })
    ];
    // Resource profiles report memory in megabytes; memory configuration is in bytes.
    const resourceTable = (title: string, value: unknown): string => {
        const entries = Object.entries(asRecord(value)).map(([key, item]): [string, unknown] => (
            /memory/i.test(key) && num(item) !== undefined ? [key, `${formatNumber(item)} MB`] : [key, item]
        ));
        return entries.length ? section(title, keyValueTable(entries, true)) : '';
    };
    const memoryRows: Array<[string, unknown]> = Object.entries(memory).map(([key, item]) => [key, formatBytes(item)]);
    return {
        subtitle: text(manager['path'] ?? manager['id']),
        eyebrow: 'Task manager',
        body: `<div class="tiles">${tiles.join('')}</div>`
            + (slots ? section('Slot usage', `<div class="panel padded">${segmentedBar([
                { label: 'In use', value: used ?? 0, tone: 'info' },
                { label: 'Free', value: free ?? 0, tone: 'neutral' }
            ])}</div>`) : '')
            + (memoryRows.length ? section('Memory configuration', keyValueTable(memoryRows, true), { count: memoryRows.length }) : '')
            + `<div class="split">${resourceTable('Total resources', manager['totalResource'])}${resourceTable('Free resources', manager['freeResource'])}</div>`
            + rawDetails(manager, ['hardware', 'memoryConfiguration', 'totalResource', 'freeResource'])
    };
}

function renderLogs(data: unknown): Rendered {
    if (typeof data === 'string') {
        const lines = data.split(/\r?\n/);
        if (lines.at(-1) === '') {
            lines.pop();
        }
        const errors = lines.filter(line => /\b(ERROR|FATAL|Exception)\b/.test(line)).length;
        const warnings = lines.filter(line => /\bWARN(ING)?\b/.test(line)).length;
        const body = lines.map(line => {
            const level = /\b(ERROR|FATAL)\b|^\s*at |Exception/.test(line) ? ' l-error' : /\bWARN(ING)?\b/.test(line) ? ' l-warning' : '';
            return `<span class="line${level}" data-filter-item>${escapeHtml(line)}</span>`;
        }).join('');
        const toolbar = `<div class="log-toolbar"><span class="muted filter-status" data-filter-status></span>`
            + `<button type="button" class="button button-ghost" data-level="error" aria-pressed="false">Errors (${escapeHtml(formatNumber(errors))})</button>`
            + `<button type="button" class="button button-ghost" data-level="warning" aria-pressed="false">Warnings+ (${escapeHtml(formatNumber(errors + warnings))})</button>`
            + `<button type="button" class="button button-ghost" data-toggle-class="wrap" data-target="#log" aria-pressed="false">Wrap lines</button></div>`;
        return {
            badgeHtml: errors ? badge(`${formatNumber(errors)} error line${errors === 1 ? '' : 's'}`, 'error') : undefined,
            subtitle: `${formatNumber(lines.length)} lines`,
            body: section('Log', `<div class="log" id="log">${body}</div>`, { filter: 'Filter lines', actionsHtml: toolbar })
        };
    }
    const record = asRecord(data);
    const logs = array(record['logs'] ?? data).map(asRecord);
    const rows = logs.map(log => (
        `<tr data-filter-item><td class="id">${escapeHtml(text(log['name']))}</td><td class="num">${escapeHtml(formatBytes(log['size']))}</td>`
        + `<td>${escapeHtml(log['mtime'] ? `${formatTimestamp(log['mtime'])} · ${formatRelative(log['mtime'])}` : '—')}</td></tr>`
    )).join('');
    return {
        body: section('Log files', logs.length
            ? `<div class="table-wrap"><table><thead><tr><th>File</th><th class="num">Size</th><th>Modified</th></tr></thead><tbody>${rows}</tbody></table></div>`
            + '<p class="muted">Open a log file from the tree to read it.</p>'
            : '', { count: logs.length })
    };
}

function renderThreadDump(data: unknown): Rendered {
    const record = asRecord(data);
    const threads = array(record['threadInfos'] ?? record['thread-infos']).map(asRecord);
    if (!threads.length) {
        return { body: section('Thread dump', keyValueTable(Object.entries(record))) };
    }
    const parsed = threads.map(thread => {
        const info = text(thread['stringifiedThreadInfo'] ?? thread['stringified-thread-info']);
        const state = /\b(RUNNABLE|BLOCKED|WAITING|TIMED_WAITING|NEW|TERMINATED)\b/.exec(firstLine(info))?.[1] ?? 'UNKNOWN';
        return { name: text(thread['threadName'] ?? thread['thread-name']), state, info };
    });
    const counts = new Map<string, number>();
    for (const thread of parsed) {
        counts.set(thread.state, (counts.get(thread.state) ?? 0) + 1);
    }
    const toneFor = (state: string): Tone => state === 'RUNNABLE' ? 'ok' : state === 'BLOCKED' ? 'error' : state === 'TIMED_WAITING' ? 'info' : 'neutral';
    const items = parsed.map(thread => (
        `<details class="item" data-filter-item><summary><span class="grow">${escapeHtml(thread.name)}</span>${badge(thread.state.replace('_', ' '), toneFor(thread.state))}</summary>`
        + `<div class="item-body"><pre class="code">${escapeHtml(thread.info)}</pre></div></details>`
    )).join('');
    return {
        subtitle: `${formatNumber(parsed.length)} threads`,
        body: `<div class="tiles">${[...counts.entries()].sort((a, b) => b[1] - a[1]).map(([state, count]) => (
            tile(humanize(state), escapeHtml(formatNumber(count)), { tone: state === 'BLOCKED' ? 'error' : undefined })
        )).join('')}</div>`
            + section('Threads', items, { count: parsed.length, filter: 'Filter threads or stack frames' })
    };
}

function renderSavepoint(data: unknown): Rendered {
    const record = asRecord(data);
    const location = record['path'] ?? findString(record, ['location', 'external-path', 'savepoint-path']);
    const status = asRecord(record['status'])['id'] ?? asRecord(asRecord(record['operation'])['status'])['id'];
    const failure = asRecord(asRecord(record['operation'])['failure-cause'])['stack-trace'];
    return {
        badgeHtml: status ? badge(text(status)) : undefined,
        body: `<div class="tiles">${record['jobName'] ? tile('Job', escapeHtml(text(record['jobName'])), { small: true }) : ''}`
            + `${record['createdAt'] ? tile('Created', escapeHtml(formatTimestamp(record['createdAt'])), { small: true, note: formatRelative(record['createdAt']) }) : ''}</div>`
            + (location ? `<div class="callout"><div class="callout-title">Location</div><code>${escapeHtml(text(location))}</code></div>` : '')
            + (failure ? `<div class="callout error"><div class="callout-title">Failure</div><pre>${escapeHtml(text(failure))}</pre></div>` : '')
            + rawDetails(record, ['path', 'jobName', 'createdAt'], true)
    };
}

function renderDetails(data: unknown): Rendered {
    if (typeof data === 'string') {
        return { body: `<pre class="code">${escapeHtml(data)}</pre>` };
    }
    if (Array.isArray(data)) {
        const rows = data.map(asRecord);
        if (rows.length && rows.every(row => typeof row['id'] === 'string')) {
            return { body: section('Metrics', metricsTable(rows), { count: rows.length, filter: 'Filter metrics' }) };
        }
        return { body: section('Items', objectTable(data), { count: data.length, filter: data.length > 10 ? 'Filter' : undefined }) };
    }
    const record = asRecord(data);
    const url = typeof record['url'] === 'string' && /^https?:\/\//.test(record['url']) ? record['url'] : undefined;
    const entries = Object.entries(record);
    return {
        body: (url ? `<div class="callout"><div class="callout-title">URL</div><a href="${escapeHtml(url)}">${escapeHtml(url)}</a></div>` : '')
            + section('Details', keyValueTable(entries), { count: entries.length, filter: entries.length > 15 ? 'Filter' : undefined })
    };
}

function metricsTable(input: unknown[]): string {
    const rows = input.map(asRecord);
    const aggregates = ['min', 'max', 'avg', 'sum', 'skew'].filter(key => rows.some(row => row[key] !== undefined));
    const hasValue = rows.some(row => row['value'] !== undefined);
    const headers = `<th>Metric</th>${hasValue ? '<th class="num">Value</th>' : ''}${aggregates.map(key => `<th class="num">${escapeHtml(humanize(key))}</th>`).join('')}`;
    const body = rows.map(row => {
        const id = text(row['id']);
        return `<tr data-filter-item><td class="id">${escapeHtml(id)}</td>${hasValue ? `<td class="num">${smartValue(id, row['value'])}</td>` : ''}`
            + `${aggregates.map(key => `<td class="num">${smartValue(id, row[key])}</td>`).join('')}</tr>`;
    }).join('');
    return `<div class="table-wrap"><table><thead><tr>${headers}</tr></thead><tbody>${body}</tbody></table></div>`
        + (!hasValue && !aggregates.length ? '<p class="muted">Flink lists metric names here; open “Metrics Chart” to sample values.</p>' : '');
}

function keyValueTable(entries: Array<[string, unknown]>, rawKeys = false): string {
    const visible = entries.filter(([, item]) => item !== undefined);
    if (!visible.length) {
        return '';
    }
    return `<div class="table-wrap"><table class="kv"><tbody>${visible.map(([key, item]) => (
        `<tr data-filter-item><th>${escapeHtml(rawKeys ? humanize(key) : key)}</th><td>${smartValue(key, item)}</td></tr>`
    )).join('')}</tbody></table></div>`;
}

function objectTable(input: unknown): string {
    const rows = Array.isArray(input) ? input : input === undefined || input === null ? [] : [input];
    if (!rows.length) {
        return '';
    }
    if (rows.every(row => typeof row !== 'object' || row === null)) {
        return `<div class="table-wrap"><table><tbody>${rows.map((row, index) => (
            `<tr data-filter-item><td class="num">${index + 1}</td><td>${smartValue('', row)}</td></tr>`
        )).join('')}</tbody></table></div>`;
    }
    const objects = rows.map(asRecord);
    const columns = [...new Set(objects.flatMap(row => Object.keys(row)))];
    const numeric = new Set(columns.filter(column => objects.every(row => row[column] === undefined || row[column] === null || typeof row[column] === 'number')));
    return `<div class="table-wrap"><table><thead><tr>${columns.map(column => (
        `<th${numeric.has(column) ? ' class="num"' : ''}>${escapeHtml(humanize(column))}</th>`
    )).join('')}</tr></thead><tbody>${objects.map(row => (
        `<tr data-filter-item>${columns.map(column => `<td${numeric.has(column) ? ' class="num"' : /id$/i.test(column) ? ' class="id"' : ''}>${smartValue(column, row[column])}</td>`).join('')}</tr>`
    )).join('')}</tbody></table></div>`;
}

/** Collapsed "all fields" view so nothing in the REST response is hidden by the curated layout. */
function rawDetails(record: DataRecord, omitted: string[], open = false): string {
    const entries = Object.entries(record).filter(([key, item]) => !omitted.includes(key) && item !== undefined);
    if (!entries.length) {
        return '';
    }
    return `<details class="item"${open ? ' open' : ''}><summary><span class="grow">All fields</span><span class="count">${entries.length}</span></summary>`
        + `<div class="item-body">${keyValueTable(entries)}</div></details>`;
}

function configEntries(data: unknown): Array<[string, unknown]> {
    if (Array.isArray(data)) {
        return data.map(asRecord).map(item => [text(item['key'] ?? item['name']), item['value']]);
    }
    const flattened: Array<[string, unknown]> = [];
    const walk = (value: unknown, prefix: string): void => {
        const record = asRecord(value);
        if (prefix && (typeof value !== 'object' || value === null || Array.isArray(value) || !Object.keys(record).length)) {
            flattened.push([prefix, value]);
            return;
        }
        for (const [key, item] of Object.entries(record)) {
            walk(item, prefix ? `${prefix}.${key}` : key);
        }
    };
    walk(data, '');
    return flattened;
}

function findString(record: DataRecord, keys: string[]): string | undefined {
    for (const value of Object.values(record)) {
        if (typeof value === 'object' && value !== null) {
            const nested = asRecord(value);
            for (const key of keys) {
                if (typeof nested[key] === 'string') {
                    return nested[key] as string;
                }
            }
            const deeper = findString(nested, keys);
            if (deeper) {
                return deeper;
            }
        }
    }
    return undefined;
}

function relativeNote(value: unknown): string | undefined {
    return formatRelative(value) || undefined;
}

function firstLine(value: string): string {
    return value.split('\n')[0] ?? '';
}

function shortClass(name: string): string {
    const head = name.split(':')[0];
    return head.includes('.') ? head.slice(head.lastIndexOf('.') + 1) : head;
}

function asRecord(value: unknown): DataRecord {
    if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
        return value as DataRecord;
    }
    return {};
}

function array(value: unknown): unknown[] {
    return Array.isArray(value) ? value : [];
}

function num(value: unknown): number | undefined {
    if (value === null || value === undefined || value === '') {
        return undefined;
    }
    const number = Number(value);
    return Number.isFinite(number) ? number : undefined;
}

function text(value: unknown): string {
    if (value === undefined || value === null || value === '') {
        return '—';
    }
    return typeof value === 'object' ? JSON.stringify(value) : String(value);
}
