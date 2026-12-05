import { applyChangelog, PreviewRow } from '../preview.js';

interface Column {
    name: string;
    type: string;
}

interface JobSpec {
    version: 1;
    name: string;
    source: Record<string, unknown>;
    steps: Array<Record<string, unknown>>;
    sink: Record<string, unknown>;
    settings: Record<string, unknown>;
}

interface ValidationIssue {
    path: string;
    severity: 'error' | 'warning';
    message: string;
}

interface PipelineMetadata {
    schema: Column[];
    timeAttribute?: string;
    lostTimeAttributeAt?: string;
    changelogMode: 'APPEND-ONLY' | 'UPDATING';
}

interface PreviewColumn {
    name: string;
    type: string;
}

interface PreviewResult {
    target: 'source' | number;
    columns: PreviewColumn[];
    rows: Array<Record<string, unknown> & { fields?: unknown[]; kind?: string; rowKind?: string }>;
    rowCount: number;
    truncated: boolean;
    durationMs: number;
    changelogMode: 'APPEND-ONLY' | 'UPDATING';
    keyColumns?: string[];
    error?: string;
}

interface InferenceField {
    name: string;
    type: string;
    confidence?: string;
}

interface InferenceResult {
    format: 'json' | 'csv';
    fields: InferenceField[];
    delimiter?: string;
    timestampFormat?: 'SQL' | 'ISO-8601';
    eventTimeSuggestion?: { column: string; lateness: { value: number; unit: string } };
    truncated: boolean;
    sampledBytes: number;
    sampledRows: number;
}

type HostMessage =
    | { type: 'initialize'; spec: JobSpec; readOnly: boolean; clusterName?: string }
    | {
        type: 'update';
        issues: ValidationIssue[];
        sql: string[];
        sourceSchema?: Column[];
        schemaByStep?: Column[][];
        sourceMetadata?: PipelineMetadata;
        pipelineByStep?: PipelineMetadata[];
        changelogMode?: 'APPEND-ONLY' | 'UPDATING';
        schemaError?: string;
    }
    | { type: 'result'; action: 'validate' | 'submit'; message: string; jobID?: string }
    | { type: 'previewStarted'; target: 'source' | number }
    | { type: 'previewFinished'; target: 'source' | number }
    | { type: 'previewResult'; target: 'source' | number; columns: PreviewColumn[]; rows: PreviewResult['rows']; rowCount: number; truncated: boolean; durationMs: number; changelogMode: PreviewResult['changelogMode']; keyColumns?: string[]; error?: string }
    | { type: 'previewWarning'; target: 'source' | number; message: string }
    | { type: 'inference'; inference: InferenceResult; fileName: string }
    | { type: 'inferenceError'; message: string };

type WebviewMessage =
    | { type: 'ready' }
    | { type: 'change'; spec: JobSpec }
    | { type: 'validate' | 'submit' | 'save' | 'copySql'; spec: JobSpec }
    | { type: 'preview'; spec: JobSpec; target: 'source' | number }
    | { type: 'cancelPreview' }
    | { type: 'inferSample' }
    | { type: 'load' }
    | { type: 'openJob'; jobID: string };

declare function acquireVsCodeApi(): { postMessage(message: WebviewMessage): void };

const vscode = acquireVsCodeApi();
const root = document.querySelector<HTMLElement>('#app');
if (!root) {
    throw new Error('Job designer root element was not found.');
}

let spec: JobSpec;
let issues: ValidationIssue[] = [];
let sql: string[] = [];
let sourceSchema: Column[] = [];
let schemaByStep: Column[][] = [];
let sourceMetadata: PipelineMetadata | undefined;
let pipelineByStep: PipelineMetadata[] = [];
let changelogMode: 'APPEND-ONLY' | 'UPDATING' = 'APPEND-ONLY';
let schemaError = '';
let readOnly = false;
let resultMessage = '';
let resultJobId: string | undefined;
let previewRunning = false;
let previewResult: PreviewResult | undefined;
let previewWarning = '';
let showFinalState = false;
let inferenceResult: InferenceResult | undefined;
let inferenceFileName = '';
let inferenceFieldsJson = '';
let inferenceError = '';
let inferenceApplied = false;
let inferenceTimestampFormat: 'SQL' | 'ISO-8601' | undefined;
let activeStage: StageKey = 'source';
let inspectorTab: 'schema' | 'preview' | 'sql' = 'schema';
let clusterName = '';

window.addEventListener('message', event => {
    const message = event.data as HostMessage;
    switch (message.type) {
        case 'initialize':
            spec = message.spec;
            readOnly = message.readOnly;
            clusterName = message.clusterName ?? '';
            break;
        case 'update':
            issues = message.issues;
            sql = message.sql;
            sourceSchema = message.sourceSchema ?? [];
            schemaByStep = message.schemaByStep ?? [];
            sourceMetadata = message.sourceMetadata;
            pipelineByStep = message.pipelineByStep ?? [];
            changelogMode = message.changelogMode ?? pipelineByStep.at(-1)?.changelogMode ?? 'APPEND-ONLY';
            schemaError = message.schemaError ?? '';
            break;
        case 'result':
            resultMessage = message.message;
            resultJobId = message.jobID;
            break;
        case 'previewStarted':
            previewRunning = true;
            previewResult = undefined;
            previewWarning = '';
            showFinalState = false;
            inspectorTab = 'preview';
            break;
        case 'previewFinished':
            previewRunning = false;
            break;
        case 'previewResult':
            previewResult = message;
            showFinalState = false;
            break;
        case 'previewWarning':
            previewWarning = message.message;
            break;
        case 'inference':
            inferenceResult = message.inference;
            inferenceFileName = message.fileName;
            inferenceFieldsJson = JSON.stringify(
                message.inference.fields.map(({ name, type }) => ({ name, type })),
                null,
                2
            );
            inferenceError = '';
            inferenceApplied = false;
            inferenceTimestampFormat = message.inference.timestampFormat;
            break;
        case 'inferenceError':
            inferenceError = message.message;
            break;
    }
    render();
});
post({ type: 'ready' });

const STEP_TYPES = ['filter', 'select', 'parse', 'aggregate', 'windowAggregate', 'topN', 'deduplicate'];

const OPTION_LABELS: Record<string, string> = {
    filter: 'Filter',
    select: 'Select columns',
    parse: 'Parse',
    aggregate: 'Aggregate',
    windowAggregate: 'Window aggregate',
    topN: 'Top-N',
    deduplicate: 'Deduplicate',
    datagen: 'Data generator',
    filesystem: 'Filesystem',
    print: 'Print (TaskManager logs)',
    blackhole: 'Blackhole (discard rows)',
    none: 'None',
    processingTime: 'Processing time',
    eventTime: 'Event time',
    tumble: 'Tumble',
    hop: 'Hop (sliding)',
    cumulate: 'Cumulate',
    session: 'Session',
    jsonValue: 'Extract JSON fields',
    splitToRows: 'Split into rows',
    all: 'All conditions match',
    any: 'Any condition matches',
    first: 'First row',
    last: 'Last row',
    raw: 'Raw text',
    json: 'JSON',
    csv: 'CSV'
};

type StageKey = 'source' | 'sink' | 'settings' | `step:${number}`;

interface StageInfo {
    key: StageKey;
    number: string;
    title: string;
    summary: string;
    metadata?: PipelineMetadata;
    columnCount?: number;
}

function render(): void {
    if (!spec || !root) {
        return;
    }
    if (!stageKeys().includes(activeStage)) {
        activeStage = 'source';
    }
    const focusKey = document.activeElement instanceof HTMLElement
        ? document.activeElement.dataset['focusKey']
        : undefined;
    root.replaceChildren(topBar(), ...banners(), workspace());
    if (focusKey) {
        root.querySelector<HTMLElement>(`[data-focus-key="${focusKey}"]`)?.focus();
    }
}

function stageKeys(): StageKey[] {
    return ['source', ...spec.steps.map((_, index) => `step:${index}` as StageKey), 'sink', 'settings'];
}

function errorCount(): number {
    return issues.filter(item => item.severity === 'error').length;
}

function topBar(): HTMLElement {
    const bar = element('header', 'topbar');
    const identity = element('div', 'identity');
    const name = textInput(spec.name, value => {
        spec.name = value;
        changed();
    }, 'job_name');
    name.classList.add('job-name');
    name.setAttribute('aria-label', 'Job name');
    const nameIssues = issues.filter(item => item.path === 'name');
    if (nameIssues.length) {
        name.classList.add('invalid');
        name.title = nameIssues.map(item => item.message).join(' ');
    }
    const meta = element('div', 'identity-meta');
    meta.append(statusPill());
    if (clusterName) {
        meta.append(textSpan(clusterName, 'muted cluster-name'));
    }
    if (readOnly) {
        meta.append(textSpan('Read-only', 'badge badge-warning'));
    }
    identity.append(name, meta);

    const errors = errorCount();
    const submit = button('Submit job', () => post({ type: 'submit', spec }), readOnly || errors > 0, 'primary');
    submit.title = readOnly
        ? 'This cluster profile is read-only.'
        : errors
            ? `Fix ${errors} error${errors === 1 ? '' : 's'} before submitting.`
            : 'Create the tables and submit the INSERT job to Flink.';
    const validate = button('Validate', () => post({ type: 'validate', spec }), readOnly || errors > 0);
    validate.title = readOnly
        ? 'Gateway validation needs temporary DDL, which read-only profiles do not allow.'
        : 'Run EXPLAIN on the SQL Gateway without submitting a job.';
    const toolbar = element('div', 'toolbar');
    toolbar.append(
        button('Load…', () => post({ type: 'load' }), false, 'ghost'),
        button('Save…', () => post({ type: 'save', spec }), false, 'ghost'),
        button('Copy SQL', () => post({ type: 'copySql', spec }), errors > 0, 'ghost'),
        element('span', 'toolbar-divider'),
        validate,
        submit
    );
    bar.append(identity, toolbar);
    return bar;
}

function statusPill(): HTMLElement {
    const errors = errorCount();
    const warnings = issues.length - errors;
    if (errors) {
        return textSpan(`${errors} error${errors === 1 ? '' : 's'}`, 'pill pill-error');
    }
    if (warnings) {
        return textSpan(`${warnings} warning${warnings === 1 ? '' : 's'}`, 'pill pill-warning');
    }
    return textSpan('Ready', 'pill pill-ok');
}

function banners(): HTMLElement[] {
    const result: HTMLElement[] = [];
    if (resultMessage) {
        const tone = resultJobId || /succeeded/i.test(resultMessage)
            ? 'success'
            : /cancelled/i.test(resultMessage) ? 'info' : 'error';
        const banner = element('div', `banner banner-${tone}`);
        banner.setAttribute('role', tone === 'error' ? 'alert' : 'status');
        const text = element('pre', 'banner-text');
        text.textContent = resultMessage;
        const actions = element('div', 'banner-actions');
        if (resultJobId) {
            const jobId = resultJobId;
            actions.append(button('Open job', () => post({ type: 'openJob', jobID: jobId }), false, 'primary'));
        }
        const dismiss = button('✕', () => {
            resultMessage = '';
            resultJobId = undefined;
            render();
        }, false, 'icon');
        dismiss.setAttribute('aria-label', 'Dismiss message');
        actions.append(dismiss);
        banner.append(text, actions);
        result.push(banner);
    }
    const general = issues.filter(item => item.path !== 'name' && stageForPath(item.path) === undefined);
    if (general.length) {
        const banner = element('div', 'banner banner-error');
        const list = element('ul', 'issue-list');
        for (const item of general) {
            const entry = element('li', item.severity);
            entry.textContent = item.path === '$' ? item.message : `${item.path}: ${item.message}`;
            list.append(entry);
        }
        banner.append(list);
        result.push(banner);
    }
    return result;
}

function stageForPath(path: string): StageKey | undefined {
    if (path === 'source' || path.startsWith('source.')) {
        return 'source';
    }
    if (path === 'sink' || path.startsWith('sink.')) {
        return 'sink';
    }
    if (path === 'settings' || path.startsWith('settings.')) {
        return 'settings';
    }
    const step = /^steps\[(\d+)\]/.exec(path);
    if (step && Number(step[1]) < spec.steps.length) {
        return `step:${Number(step[1])}`;
    }
    return undefined;
}

function workspace(): HTMLElement {
    const container = element('div', 'workspace');
    container.append(pipelineRail(), stageEditor(), inspector());
    return container;
}

function stageInfo(key: StageKey): StageInfo {
    if (key === 'source') {
        const source = spec.source;
        const timeAttribute = isRecord(source['timeAttribute']) ? source['timeAttribute'] : undefined;
        const time = timeAttribute?.['kind'] === 'eventTime'
            ? ` · event time ${String(timeAttribute['column'] ?? '')}`
            : timeAttribute?.['kind'] === 'processingTime' ? ' · processing time' : '';
        const summary = source['type'] === 'datagen'
            ? `Data generator · ${String(source['rowsPerSecond'] ?? '?')} rows/s`
            : `${String(source['format'] ?? '').toUpperCase()} files · ${String(source['path'] || 'no path')}`;
        const metadata = sourceMetadata;
        return {
            key,
            number: '1',
            title: 'Source',
            summary: summary + time,
            metadata,
            columnCount: (metadata?.schema ?? sourceSchema).length || undefined
        };
    }
    if (key === 'sink') {
        const sink = spec.sink;
        const metadata = pipelineByStep.at(-1) ?? sourceMetadata;
        return {
            key,
            number: String(spec.steps.length + 2),
            title: 'Sink',
            summary: sink['type'] === 'filesystem'
                ? `${String(sink['format'] ?? '').toUpperCase()} files · ${String(sink['path'] || 'no path')}`
                : OPTION_LABELS[String(sink['type'])] ?? String(sink['type']),
            metadata
        };
    }
    if (key === 'settings') {
        const settings = spec.settings;
        const parts = [
            settings['parallelism'] ? `parallelism ${String(settings['parallelism'])}` : '',
            settings['checkpointIntervalSeconds'] ? `checkpoint ${String(settings['checkpointIntervalSeconds'])}s` : '',
            settings['stateTtlSeconds'] ? `state TTL ${String(settings['stateTtlSeconds'])}s` : '',
            settings['idleTimeoutSeconds'] ? `idle ${String(settings['idleTimeoutSeconds'])}s` : ''
        ].filter(Boolean);
        return { key, number: '⚙', title: 'Run settings', summary: parts.join(' · ') || 'Cluster defaults' };
    }
    const index = Number(key.slice('step:'.length));
    const step = spec.steps[index];
    const metadata = pipelineByStep[index];
    return {
        key,
        number: String(index + 2),
        title: stepTypeLabel(step?.['type']),
        summary: step ? stepSummary(step) : '',
        metadata,
        columnCount: (metadata?.schema ?? schemaByStep[index] ?? []).length || undefined
    };
}

function stepSummary(step: Record<string, unknown>): string {
    const list = (value: unknown): string[] => Array.isArray(value) ? value.map(String) : [];
    const count = (value: unknown): number => Array.isArray(value) ? value.length : 0;
    const plural = (value: number, word: string): string => `${value} ${word}${value === 1 ? '' : 's'}`;
    switch (step['type']) {
        case 'filter':
            return count(step['conditions'])
                ? `${plural(count(step['conditions']), 'condition')}, ${step['mode'] === 'any' ? 'any' : 'all'} must match`
                : 'No conditions yet';
        case 'select': {
            const columns = count(step['columns']);
            const computed = count(step['computed']);
            return computed ? `${plural(columns, 'column')} + ${computed} computed` : plural(columns, 'column');
        }
        case 'parse':
            return step['kind'] === 'splitToRows'
                ? `Split ${String(step['column'] || '?')} into rows`
                : `Extract JSON from ${String(step['column'] || '?')}`;
        case 'aggregate': {
            const groupBy = list(step['groupBy']);
            return `${groupBy.length ? `By ${groupBy.join(', ')}` : 'Global'} · ${plural(count(step['aggregates']), 'aggregate')}`;
        }
        case 'windowAggregate': {
            const window = isRecord(step['window']) ? step['window'] : {};
            const kind = String(window['kind'] ?? 'tumble');
            const length = kind === 'hop' ? window['size'] : kind === 'cumulate' ? window['maxSize'] : kind === 'session' ? window['gap'] : window['size'];
            return `${OPTION_LABELS[kind] ?? kind} ${shortDuration(length)} · ${plural(count(step['aggregates']), 'aggregate')}`;
        }
        case 'topN': {
            const orderBy = isRecord(step['orderBy']) ? step['orderBy'] : {};
            return `Top ${String(step['n'] ?? '?')} by ${String(orderBy['column'] || '?')} ${String(orderBy['direction'] ?? 'DESC')}`;
        }
        case 'deduplicate': {
            const keys = list(step['keyColumns']);
            return `Keep ${String(step['keep'] ?? 'first')} per ${keys.length ? keys.join(', ') : 'key'}`;
        }
        default:
            return '';
    }
}

function shortDuration(raw: unknown): string {
    if (!isRecord(raw)) {
        return '';
    }
    const units: Record<string, string> = { SECOND: 's', MINUTE: 'm', HOUR: 'h', DAY: 'd' };
    return `${String(raw['value'] ?? '?')}${units[String(raw['unit'])] ?? ''}`;
}

function pipelineRail(): HTMLElement {
    const nav = element('nav', 'pipeline');
    nav.setAttribute('aria-label', 'Pipeline stages');
    const title = element('div', 'pane-title');
    title.textContent = 'Pipeline';
    const list = element('ol', 'stage-list');
    list.append(stageItem('source'));
    spec.steps.forEach((_, index) => list.append(stageItem(`step:${index}`)));
    const add = element('li', 'stage-add');
    const addStep = selectInput(STEP_TYPES, '', value => {
        if (value) {
            spec.steps.push(defaultStep(value));
            activeStage = `step:${spec.steps.length - 1}`;
            changed();
        }
    }, '+ Add step…', OPTION_LABELS);
    addStep.setAttribute('aria-label', 'Add a step');
    addStep.dataset['focusKey'] = 'add-step';
    add.append(addStep);
    if (!spec.steps.length) {
        add.append(textSpan('Steps transform rows between the source and the sink.', 'muted hint'));
    }
    list.append(add, stageItem('sink'));
    const settings = element('div', 'stage-settings');
    settings.append(stageButton('settings'));
    nav.append(title, list, settings);
    return nav;
}

function stageItem(key: StageKey): HTMLElement {
    const item = element('li', 'stage-item');
    item.append(stageButton(key));
    return item;
}

function stageButton(key: StageKey): HTMLButtonElement {
    const info = stageInfo(key);
    const control = element('button', 'stage');
    control.type = 'button';
    control.dataset['focusKey'] = `stage-${key}`;
    if (key === activeStage) {
        control.classList.add('selected');
        control.setAttribute('aria-current', 'step');
    }
    const number = textSpan(info.number, 'stage-number');
    const body = element('span', 'stage-body');
    body.append(textSpan(info.title, 'stage-title'), textSpan(info.summary, 'stage-summary'));
    const meta = element('span', 'stage-meta');
    if (info.columnCount) {
        meta.append(textSpan(`${info.columnCount} col${info.columnCount === 1 ? '' : 's'}`, 'tag'));
    }
    if (info.metadata?.changelogMode === 'UPDATING' && key !== 'sink') {
        meta.append(textSpan('updating', 'tag tag-accent'));
    }
    if (meta.childElementCount) {
        body.append(meta);
    }
    control.append(number, body);
    const stageIssues = issues.filter(item => stageForPath(item.path) === key);
    if (stageIssues.length) {
        const hasError = stageIssues.some(item => item.severity === 'error');
        const count = textSpan(String(stageIssues.length), `issue-count ${hasError ? 'error' : 'warning'}`);
        count.title = stageIssues.map(item => item.message).join('\n');
        control.append(count);
    }
    control.title = `${info.title}: ${info.summary}`;
    control.addEventListener('click', () => {
        activeStage = key;
        render();
    });
    control.addEventListener('keydown', event => {
        const keys = stageKeys();
        const position = keys.indexOf(key);
        let next: number | undefined;
        if (event.key === 'ArrowDown') {
            next = Math.min(keys.length - 1, position + 1);
        } else if (event.key === 'ArrowUp') {
            next = Math.max(0, position - 1);
        } else if (event.key === 'Home') {
            next = 0;
        } else if (event.key === 'End') {
            next = keys.length - 1;
        }
        if (next === undefined) {
            return;
        }
        event.preventDefault();
        activeStage = keys[next];
        render();
        root?.querySelector<HTMLElement>(`[data-focus-key="stage-${activeStage}"]`)?.focus();
    });
    return control;
}

function stageEditor(): HTMLElement {
    const main = element('section', 'editor');
    const info = stageInfo(activeStage);
    main.setAttribute('aria-label', `${info.title} settings`);
    const header = element('div', 'stage-header');
    const titles = element('div', 'stage-heading');
    const eyebrow = textSpan(
        activeStage === 'source'
            ? 'Input'
            : activeStage === 'sink'
                ? 'Output'
                : activeStage === 'settings'
                    ? 'Job'
                    : `Transform · ${Number(activeStage.slice('step:'.length)) + 1} of ${spec.steps.length}`,
        'eyebrow'
    );
    const title = element('h2');
    title.textContent = activeStage.startsWith('step:') ? `Step ${Number(activeStage.slice(5)) + 1}` : info.title;
    titles.append(eyebrow, title);
    const actions = element('div', 'stage-actions');
    let body: HTMLElement;

    if (activeStage === 'source') {
        actions.append(previewButton('source', 'Preview source'));
        body = sourceForm();
    } else if (activeStage === 'sink') {
        actions.append(previewButton(finalTarget(), 'Preview final result'));
        body = sinkForm();
    } else if (activeStage === 'settings') {
        body = settingsForm();
    } else {
        const index = Number(activeStage.slice('step:'.length));
        const step = spec.steps[index];
        const typeSelect = selectInput(STEP_TYPES, String(step['type']), value => {
            spec.steps[index] = defaultStep(value);
            changed();
        }, undefined, OPTION_LABELS);
        typeSelect.setAttribute('aria-label', 'Step type');
        typeSelect.classList.add('type-select');
        titles.append(typeSelect);
        const up = button('↑', () => moveStep(index, -1), index === 0, 'icon');
        up.setAttribute('aria-label', 'Move step up');
        up.title = 'Move up';
        const down = button('↓', () => moveStep(index, 1), index === spec.steps.length - 1, 'icon');
        down.setAttribute('aria-label', 'Move step down');
        down.title = 'Move down';
        actions.append(
            up,
            down,
            button('Delete', () => deleteStep(index), false, 'danger'),
            previewButton(index, 'Preview step')
        );
        body = element('div', 'card');
        body.append(stepForm(step, index));
    }
    header.append(titles, actions);
    main.append(header);

    const renderedPaths = new Set(
        [...body.querySelectorAll<HTMLElement>('[data-issue-path]')].map(node => node.dataset['issuePath'])
    );
    const unplaced = issues.filter(item => stageForPath(item.path) === activeStage && !renderedPaths.has(item.path));
    if (unplaced.length) {
        const list = element('ul', 'issue-list stage-issue-list');
        for (const item of unplaced) {
            const entry = element('li', item.severity);
            entry.textContent = item.message;
            list.append(entry);
        }
        main.append(list);
    }
    main.append(body);
    return main;
}

function finalTarget(): 'source' | number {
    return spec.steps.length ? spec.steps.length - 1 : 'source';
}

function stageTarget(key: StageKey): 'source' | number {
    if (key === 'source') {
        return 'source';
    }
    if (key.startsWith('step:')) {
        return Number(key.slice('step:'.length));
    }
    return finalTarget();
}

function previewButton(target: 'source' | number, title: string): HTMLButtonElement {
    return button(`▶ ${title}`, () => {
        inspectorTab = 'preview';
        post({ type: 'preview', spec, target });
    }, previewRunning || errorCount() > 0);
}

function inspector(): HTMLElement {
    const aside = element('aside', 'inspector');
    aside.setAttribute('aria-label', 'Stage output');
    const tabs = element('div', 'inspector-tabs');
    tabs.setAttribute('role', 'tablist');
    const entries: Array<[typeof inspectorTab, string]> = [
        ['schema', 'Schema'],
        ['preview', previewRunning ? 'Preview ●' : 'Preview'],
        ['sql', 'SQL']
    ];
    for (const [index, [key, label]] of entries.entries()) {
        const tab = element('button', 'inspector-tab');
        tab.type = 'button';
        tab.textContent = label;
        tab.dataset['focusKey'] = `inspector-${key}`;
        tab.setAttribute('role', 'tab');
        tab.setAttribute('aria-selected', String(key === inspectorTab));
        tab.tabIndex = key === inspectorTab ? 0 : -1;
        tab.addEventListener('click', () => {
            inspectorTab = key;
            render();
        });
        tab.addEventListener('keydown', event => {
            const offset = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
            if (!offset) {
                return;
            }
            event.preventDefault();
            inspectorTab = entries[(index + offset + entries.length) % entries.length][0];
            render();
            root?.querySelector<HTMLElement>(`[data-focus-key="inspector-${inspectorTab}"]`)?.focus();
        });
        tabs.append(tab);
    }
    const body = element('div', 'inspector-body');
    body.setAttribute('role', 'tabpanel');
    if (inspectorTab === 'schema') {
        body.append(schemaTable(activeStage));
    } else if (inspectorTab === 'preview') {
        body.append(previewPanel());
    } else {
        const toolbar = element('div', 'inspector-toolbar');
        toolbar.append(
            textSpan(sql.length ? `${sql.length} statement${sql.length === 1 ? '' : 's'}` : 'No SQL yet', 'muted'),
            button('Copy', () => post({ type: 'copySql', spec }), !sql.length, 'ghost')
        );
        body.append(
            toolbar,
            textBlock(sql.length ? `${sql.join(';\n\n')};` : 'Fix the validation errors to generate SQL.', 'sql')
        );
    }
    aside.append(tabs, body);
    return aside;
}

function stepTypeLabel(value: unknown): string {
    return OPTION_LABELS[String(value)] ?? 'Step';
}

function sourceForm(): HTMLElement {
    const container = element('div', 'stage-sections');
    const connection = section('Connection');
    const grid = element('div', 'form-grid');
    grid.append(labelled('Source type', selectInput(
        ['datagen', 'filesystem'],
        String(spec.source['type']),
        value => setSource(value),
        undefined,
        OPTION_LABELS
    ), 'source.type'));

    const schema = section('Columns');
    const schemaGrid = element('div', 'form-grid');
    if (spec.source['type'] === 'datagen') {
        grid.append(labelled('Rows per second', numberInput(spec.source['rowsPerSecond'], value => {
            spec.source['rowsPerSecond'] = value;
            changed();
        }), 'source.rowsPerSecond'));
        schemaGrid.append(jsonField('Fields (JSON)', spec.source['fields'], value => {
            spec.source['fields'] = value;
            changed();
        }, 'source.fields'));
    } else {
        const path = labelled('Path', textInput(String(spec.source['path'] ?? ''), value => {
            spec.source['path'] = value;
            changed();
        }, '/opt/flink/data/input'), 'source.path');
        path.classList.add('wide');
        grid.append(
            path,
            labelled('Format', selectInput(['raw', 'json', 'csv'], String(spec.source['format']), value => setSourceFormat(value), undefined, OPTION_LABELS), 'source.format'),
            labelled('Watch directory for new files', checkboxInput(Boolean(spec.source['watch']), value => {
                spec.source['watch'] = value;
                changed();
            }), 'source.watch')
        );
        if (spec.source['format'] === 'raw') {
            schemaGrid.append(labelled('Column name', textInput(String(spec.source['columnName'] ?? 'line'), value => {
                spec.source['columnName'] = value;
                changed();
            }), 'source.columnName'));
        } else {
            schemaGrid.append(
                jsonField('Fields (JSON)', spec.source['fields'], value => {
                    spec.source['fields'] = value;
                    changed();
                }, 'source.fields'),
                jsonField('Format options (JSON)', spec.source['options'] ?? {}, value => {
                    spec.source['options'] = value;
                    changed();
                }, 'source.options')
            );
        }
    }
    connection.append(grid);
    schema.append(schemaGrid);
    if (spec.source['type'] === 'filesystem' && spec.source['format'] !== 'raw') {
        const actions = element('div', 'actions');
        actions.append(
            button('Infer from sample file…', () => post({ type: 'inferSample' })),
            textSpan('Reads up to 64 KB locally; nothing is sent to Flink.', 'muted')
        );
        schema.append(actions);
    }
    if (inferenceError) {
        const error = element('p', 'error');
        error.textContent = inferenceError;
        schema.append(error);
    }
    if (inferenceResult) {
        schema.append(inferenceReviewForm());
    }
    const time = section('Time');
    time.append(sourceTimeAttributeForm());
    container.append(connection, schema, time);
    return container;
}

function section(title: string): HTMLElement {
    const card = element('section', 'card');
    const heading = element('h3');
    heading.textContent = title;
    card.append(heading);
    return card;
}

function sourceTimeAttributeForm(): HTMLElement {
    const wrapper = element('div', 'form-grid');
    const current = isRecord(spec.source['timeAttribute'])
        ? spec.source['timeAttribute'] as Record<string, unknown>
        : undefined;
    const kind = String(current?.['kind'] ?? 'none');
    wrapper.append(labelled('Time attribute', selectInput(
        ['none', 'processingTime', 'eventTime'],
        kind,
        value => {
            if (value === 'none') {
                delete spec.source['timeAttribute'];
            } else if (value === 'processingTime') {
                spec.source['timeAttribute'] = { kind: value };
            } else {
                const timestampColumns = sourceColumns().filter(column => column.type === 'TIMESTAMP(3)');
                const existing = isRecord(spec.source['timeAttribute'])
                    ? spec.source['timeAttribute'] as Record<string, unknown>
                    : undefined;
                spec.source['timeAttribute'] = {
                    kind: 'eventTime',
                    column: timestampColumns.some(column => column.name === existing?.['column'])
                        ? existing?.['column']
                        : timestampColumns[0]?.name ?? '',
                    maxOutOfOrderness: isRecord(existing?.['maxOutOfOrderness'])
                        ? existing?.['maxOutOfOrderness']
                        : { value: 2, unit: 'SECOND' }
                };
            }
            changed();
        },
        undefined,
        OPTION_LABELS
    ), 'source.timeAttribute'));
    if (kind === 'eventTime') {
        const timestampColumns = sourceColumns().filter(column => column.type === 'TIMESTAMP(3)');
        wrapper.append(
            labelled('Event-time column', selectInput(
                timestampColumns.map(column => column.name),
                String(current?.['column'] ?? ''),
                value => {
                    current!['column'] = value;
                    changed();
                },
                'Choose a TIMESTAMP(3) column'
            ), 'source.timeAttribute.column'),
            durationInput('Maximum out-of-orderness', current?.['maxOutOfOrderness'], duration => {
                current!['maxOutOfOrderness'] = duration;
                changed();
            }, 'source.timeAttribute.maxOutOfOrderness')
        );
        const hint = element('p', 'muted');
        hint.textContent = 'Windows close only when newer data advances the watermark. For a watched folder, set an idle timeout so quiet sources do not hold windows open.';
        wrapper.append(hint);
    }
    return wrapper;
}

function sourceColumns(): Column[] {
    if (spec.source['type'] === 'filesystem' && spec.source['format'] === 'raw') {
        return [{ name: String(spec.source['columnName'] ?? 'line'), type: 'STRING' }];
    }
    if (!Array.isArray(spec.source['fields'])) {
        return [];
    }
    return (spec.source['fields'] as Array<Record<string, unknown>>)
        .filter(field => typeof field['name'] === 'string' && typeof field['type'] === 'string')
        .map(field => ({ name: String(field['name']), type: String(field['type']) }));
}

function inferenceReviewForm(): HTMLElement {
    const result = inferenceResult!;
    const card = element('section', 'inference-review');
    const title = element('p', 'muted');
    title.textContent = `Review inferred fields from ${inferenceFileName} (${result.sampledRows} sampled rows${result.truncated ? ', sample truncated' : ''}).`;
    card.append(title);
    for (const field of result.fields) {
        const note = element('p', 'muted');
        note.textContent = `${field.name}: ${field.type}${field.confidence ? ` — ${field.confidence}` : ''}`;
        card.append(note);
    }
    const fields = element('textarea');
    fields.value = inferenceFieldsJson;
    fields.setAttribute('aria-label', 'Edit inferred field definitions as JSON');
    fields.addEventListener('input', () => {
        inferenceFieldsJson = fields.value;
    });
    card.append(labelled('Edit fields before applying', fields));
    if (result.timestampFormat) {
        card.append(labelled('Timestamp format', selectInput(
            ['SQL', 'ISO-8601'],
            inferenceTimestampFormat ?? result.timestampFormat,
            value => {
                inferenceTimestampFormat = value as 'SQL' | 'ISO-8601';
            }
        )));
    }
    const actions = element('div', 'actions');
    actions.append(button(
        inferenceApplied ? 'Fields applied' : 'Apply inferred fields',
        applyInferredFields,
        inferenceApplied,
        'primary'
    ));
    if (result.eventTimeSuggestion) {
        const suggestion = result.eventTimeSuggestion;
        const available = sourceColumns().some(column =>
            column.name === suggestion.column && column.type === 'TIMESTAMP(3)'
        );
        actions.append(
            button(
                `Use ${suggestion.column} as event time (2 second lateness)`,
                () => {
                    spec.source['timeAttribute'] = {
                        kind: 'eventTime',
                        column: suggestion.column,
                        maxOutOfOrderness: suggestion.lateness
                    };
                    changed();
                },
                !available
            )
        );
        if (!available) {
            const hint = element('p', 'muted');
            hint.textContent = 'Apply the inferred TIMESTAMP(3) field first; the event-time suggestion is never applied automatically.';
            card.append(hint);
        }
    }
    card.append(actions);
    return card;
}

function applyInferredFields(): void {
    if (!inferenceResult) {
        return;
    }
    let fields: unknown;
    try {
        fields = JSON.parse(inferenceFieldsJson) as unknown;
    } catch {
        inferenceError = 'Enter a valid JSON field list before applying the inference.';
        render();
        return;
    }
    if (!Array.isArray(fields)) {
        inferenceError = 'Inferred fields must be a JSON array.';
        render();
        return;
    }
    const source = spec.source['type'] === 'filesystem'
        ? spec.source
        : { type: 'filesystem', path: '', watch: false };
    const next: Record<string, unknown> = {
        type: 'filesystem',
        path: String(source['path'] ?? ''),
        watch: Boolean(source['watch']),
        format: inferenceResult.format,
        fields
    };
    if (inferenceResult.format === 'json') {
        const oldOptions = isRecord(source['options']) ? source['options'] : {};
        next['options'] = {
            ...(oldOptions['ignoreParseErrors'] === undefined ? {} : { ignoreParseErrors: oldOptions['ignoreParseErrors'] }),
            ...(inferenceTimestampFormat ? { timestampFormat: inferenceTimestampFormat } : {})
        };
    } else {
        next['options'] = { delimiter: inferenceResult.delimiter ?? ',' };
    }
    spec.source = next;
    inferenceApplied = true;
    inferenceError = '';
    changed();
}

function stepForm(step: Record<string, unknown>, index: number): HTMLElement {
    const wrapper = element('div', 'form-grid');
    const columns = schemaAt(index);
    if (step['type'] === 'filter') {
        wrapper.append(labelled('Match', selectInput(['all', 'any'], String(step['mode']), value => {
            step['mode'] = value;
            changed();
        }, undefined, OPTION_LABELS), `steps[${index}].mode`));
        const conditions = Array.isArray(step['conditions']) ? step['conditions'] as Array<Record<string, unknown>> : [];
        conditions.forEach((condition, conditionIndex) => {
            const row = element('div', 'row');
            const column = columns.find(item => item.name === condition['column']);
            row.append(
                selectInput(columns.map(column => column.name), String(condition['column'] ?? ''), value => {
                    condition['column'] = value;
                    const selectedColumn = columns.find(item => item.name === value);
                    if (condition['op'] !== 'IS NULL' && condition['op'] !== 'IS NOT NULL') {
                        condition['value'] = defaultConditionValue(selectedColumn?.type);
                    }
                    changed();
                }, 'Column'),
                selectInput(['=', '<>', '<', '<=', '>', '>=', 'IS NULL', 'IS NOT NULL', 'LIKE', 'IN'], String(condition['op']), value => {
                    condition['op'] = value;
                    if (value === 'IS NULL' || value === 'IS NOT NULL') {
                        delete condition['value'];
                    } else if (condition['value'] === undefined) {
                        condition['value'] = defaultConditionValue(column?.type);
                    }
                    changed();
                })
            );
            if (condition['op'] !== 'IS NULL' && condition['op'] !== 'IS NOT NULL') {
                row.append(textInput(
                    Array.isArray(condition['value']) ? (condition['value'] as unknown[]).join(',') : String(condition['value'] ?? ''),
                    value => {
                        condition['value'] = typedConditionValue(value, column?.type, condition['op'] === 'IN');
                        changed();
                    },
                    condition['op'] === 'IN' ? 'Comma-separated values' : 'Value'
                ));
            }
            row.append(removeButton('Remove condition', () => {
                conditions.splice(conditionIndex, 1);
                changed();
            }));
            wrapper.append(
                row,
                issueView(`steps[${index}].conditions[${conditionIndex}].column`),
                issueView(`steps[${index}].conditions[${conditionIndex}].value`)
            );
        });
        wrapper.append(button('+ Add condition', () => {
            conditions.push({ column: columns[0]?.name ?? '', op: '=', value: '' });
            step['conditions'] = conditions;
            changed();
        }));
    } else if (step['type'] === 'select') {
        const selected = Array.isArray(step['columns']) ? step['columns'] as Array<Record<string, unknown>> : [];
        columns.forEach(column => {
            const match = selected.find(item => item['name'] === column.name);
            const selection = labelled(column.name, checkboxInput(Boolean(match), checked => {
                if (checked && !match) {
                    selected.push({ name: column.name });
                } else if (!checked && match) {
                    selected.splice(selected.indexOf(match), 1);
                }
                step['columns'] = selected;
                changed();
            }), `steps[${index}].columns`);
            if (match) {
                selection.append(textInput(String(match['as'] ?? ''), value => {
                    if (value) {
                        match['as'] = value;
                    } else {
                        delete match['as'];
                    }
                    changed();
                }, 'Alias (optional)'));
                wrapper.append(issueView(`steps[${index}].columns[${selected.indexOf(match)}].as`));
            }
            wrapper.append(selection);
        });
        const computed = Array.isArray(step['computed']) ? step['computed'] as Array<Record<string, unknown>> : [];
        computed.forEach((item, computedIndex) => {
            const row = element('div', 'row');
            row.append(
                textInput(String(item['as'] ?? ''), value => {
                    item['as'] = value;
                    changed();
                }, 'Output name'),
                selectInput(['column', 'literal', 'binary', 'call', 'raw'], String((item['expr'] as Record<string, unknown>)?.['type'] ?? 'column'), value => {
                    item['expr'] = defaultExpression(value, columns);
                    changed();
                }, 'Expression')
            );
            row.append(...expressionFields(item, columns));
            row.append(removeButton('Remove computed column', () => {
                computed.splice(computedIndex, 1);
                changed();
            }));
            wrapper.append(row);
        });
        wrapper.append(button('+ Add computed column', () => {
            computed.push({ as: '', expr: defaultExpression('column', columns) });
            step['computed'] = computed;
            changed();
        }));
    } else if (step['type'] === 'parse') {
        wrapper.append(
            labelled('Parse type', selectInput(['jsonValue', 'splitToRows'], String(step['kind']), value => {
                step['kind'] = value;
                changed();
            }, undefined, OPTION_LABELS), `steps[${index}].kind`),
            labelled('Input column', selectInput(columns.map(column => column.name), String(step['column'] ?? ''), value => {
                step['column'] = value;
                changed();
            }), `steps[${index}].column`)
        );
        if (step['kind'] === 'splitToRows') {
            wrapper.append(
                labelled('Delimiter', textInput(String(step['delimiter'] ?? ' '), value => {
                    step['delimiter'] = value;
                    changed();
                }), `steps[${index}].delimiter`),
                labelled('Output column', textInput(String(step['as'] ?? ''), value => {
                    step['as'] = value;
                    changed();
                }), `steps[${index}].as`)
            );
        } else {
            wrapper.append(jsonField('JSON fields (JSON)', step['fields'], value => {
                step['fields'] = value;
                changed();
            }, `steps[${index}].fields`));
        }
    } else if (step['type'] === 'aggregate') {
        wrapper.append(
            ...groupByEditor(step, columns, index, 'groupBy'),
            ...aggregateEditor(step, columns, index)
        );
    } else if (step['type'] === 'windowAggregate') {
        wrapper.append(...windowAggregateForm(step, columns, index));
    } else if (step['type'] === 'topN') {
        const partitionBy = Array.isArray(step['partitionBy']) ? step['partitionBy'] as string[] : [];
        wrapper.append(...groupByEditor(step, columns, index, 'partitionBy', 'Partition by'));
        const orderBy = isRecord(step['orderBy']) ? step['orderBy'] as Record<string, unknown> : {};
        wrapper.append(
            labelled('Order column', selectInput(
                columns.map(column => column.name),
                String(orderBy['column'] ?? ''),
                value => {
                    step['orderBy'] = { ...orderBy, column: value };
                    changed();
                },
                'Choose a column'
            ), `steps[${index}].orderBy.column`),
            labelled('Direction', selectInput(['ASC', 'DESC'], String(orderBy['direction'] ?? 'DESC'), value => {
                step['orderBy'] = { ...orderBy, direction: value };
                changed();
            }), `steps[${index}].orderBy.direction`),
            labelled('Keep first N rows', numberInput(step['n'] ?? 2, value => {
                step['n'] = value;
                changed();
            }), `steps[${index}].n`),
            labelled('Rank column (optional)', textInput(String(step['rankColumn'] ?? ''), value => {
                step['rankColumn'] = value || undefined;
                changed();
            }), `steps[${index}].rankColumn`)
        );
        if (partitionBy.includes('window_start') && partitionBy.includes('window_end')) {
            const note = element('p', 'muted');
            note.textContent = 'Partitioning by both window boundaries makes this an append-only window Top-N.';
            wrapper.append(note);
        }
    } else if (step['type'] === 'deduplicate') {
        const inputMetadata = index === 0 ? sourceMetadata : pipelineByStep[index - 1];
        const timeColumn = inputMetadata?.timeAttribute;
        wrapper.append(
            ...groupByEditor(step, columns, index, 'keyColumns', 'Key'),
            labelled('Keep', selectInput(['first', 'last'], String(step['keep'] ?? 'first'), value => {
                step['keep'] = value;
                changed();
            }, undefined, OPTION_LABELS), `steps[${index}].keep`),
            labelled('Order by time attribute', selectInput(
                timeColumn ? [timeColumn] : [],
                String(step['orderColumn'] ?? timeColumn ?? ''),
                value => {
                    step['orderColumn'] = value;
                    changed();
                },
                timeColumn ? undefined : 'No time attribute is available'
            ), `steps[${index}].orderColumn`)
        );
    }
    return wrapper;
}

function groupByEditor(
    step: Record<string, unknown>,
    columns: Column[],
    index: number,
    property: string,
    labelPrefix = 'Group by'
): HTMLElement[] {
    const selected = Array.isArray(step[property]) ? step[property] as string[] : [];
    const group = element('fieldset', 'chip-group');
    const legend = element('legend');
    legend.textContent = labelPrefix;
    group.append(legend);
    const chips = element('div', 'chips');
    if (!columns.length) {
        chips.append(textSpan('Columns appear once the previous stage is valid.', 'muted'));
    }
    columns.forEach((column, columnIndex) => {
        const chip = element('label', 'chip');
        const input = checkboxInput(selected.includes(column.name), checked => {
            step[property] = checked
                ? [...selected, column.name]
                : selected.filter(name => name !== column.name);
            changed();
        });
        chip.append(input, textSpan(column.name, ''), textSpan(column.type, 'chip-type'));
        chips.append(chip, issueView(`steps[${index}].${property}[${columnIndex}]`));
    });
    group.append(chips, issueView(`steps[${index}].${property}`));
    return [group];
}

function aggregateEditor(step: Record<string, unknown>, columns: Column[], index: number): HTMLElement[] {
    const wrapper = element('fieldset', 'fields');
    const legend = element('legend');
    legend.textContent = 'Aggregates';
    wrapper.append(legend);
    const aggregates = Array.isArray(step['aggregates'])
        ? step['aggregates'] as Array<Record<string, unknown>>
        : [];
    aggregates.forEach((aggregate, aggregateIndex) => {
        const row = element('div', 'row');
        row.append(
            selectInput(['COUNT', 'SUM', 'AVG', 'MIN', 'MAX'], String(aggregate['fn']), value => {
                aggregate['fn'] = value;
                changed();
            }),
            selectInput(['*', ...columns.map(column => column.name)], String(aggregate['column'] ?? '*'), value => {
                aggregate['column'] = value === '*' ? undefined : value;
                changed();
            }, 'Column'),
            textInput(String(aggregate['as'] ?? ''), value => {
                aggregate['as'] = value;
                changed();
            }, 'Output name'),
            removeButton('Remove aggregate', () => {
                aggregates.splice(aggregateIndex, 1);
                changed();
            })
        );
        wrapper.append(
            row,
            issueView(`steps[${index}].aggregates[${aggregateIndex}].column`),
            issueView(`steps[${index}].aggregates[${aggregateIndex}].as`)
        );
    });
    wrapper.append(button('+ Add aggregate', () => {
        aggregates.push({ fn: 'COUNT', as: '' });
        step['aggregates'] = aggregates;
        changed();
    }));
    return [wrapper];
}

function windowAggregateForm(step: Record<string, unknown>, columns: Column[], index: number): HTMLElement[] {
    const window = isRecord(step['window']) ? step['window'] as Record<string, unknown> : {};
    const kind = String(window['kind'] ?? 'tumble');
    const controls: HTMLElement[] = [
        labelled('Window type', selectInput(['tumble', 'hop', 'cumulate', 'session'], kind, value => {
            step['window'] = defaultWindow(value);
            changed();
        }, undefined, OPTION_LABELS), `steps[${index}].window.kind`)
    ];
    if (kind === 'tumble') {
        controls.push(durationInput('Window size', window['size'], value => {
            window['size'] = value;
            changed();
        }, `steps[${index}].window.size`));
    } else if (kind === 'hop') {
        controls.push(
            durationInput('Slide', window['slide'], value => {
                window['slide'] = value;
                changed();
            }, `steps[${index}].window.slide`),
            durationInput('Window size', window['size'], value => {
                window['size'] = value;
                changed();
            }, `steps[${index}].window.size`)
        );
    } else if (kind === 'cumulate') {
        controls.push(
            durationInput('Step', window['step'], value => {
                window['step'] = value;
                changed();
            }, `steps[${index}].window.step`),
            durationInput('Maximum size', window['maxSize'], value => {
                window['maxSize'] = value;
                changed();
            }, `steps[${index}].window.maxSize`)
        );
    } else {
        controls.push(durationInput('Session gap', window['gap'], value => {
            window['gap'] = value;
            changed();
        }, `steps[${index}].window.gap`));
    }
    controls.push(
        ...groupByEditor(step, columns, index, 'groupBy'),
        ...aggregateEditor(step, columns, index),
        labelled('Include window start', checkboxInput(Boolean(step['includeWindowStart']), value => {
            step['includeWindowStart'] = value;
            changed();
        }), `steps[${index}].includeWindowStart`),
        labelled('Include window end', checkboxInput(Boolean(step['includeWindowEnd']), value => {
            step['includeWindowEnd'] = value;
            changed();
        }), `steps[${index}].includeWindowEnd`),
        windowExplanation(kind, window),
        windowTimeline(kind, window)
    );
    return controls;
}

function windowExplanation(kind: string, window: Record<string, unknown>): HTMLElement {
    const note = element('p', 'muted');
    if (kind === 'tumble') {
        note.textContent = `Tumble emits one non-overlapping result every ${formatDuration(window['size'])}.`;
    } else if (kind === 'hop') {
        note.textContent = `Hop emits overlapping results every ${formatDuration(window['slide'])}, each covering ${formatDuration(window['size'])}.`;
    } else if (kind === 'cumulate') {
        note.textContent = `Cumulate grows a result by ${formatDuration(window['step'])} until it reaches ${formatDuration(window['maxSize'])}.`;
    } else {
        note.textContent = `Session groups nearby events until there is a gap of ${formatDuration(window['gap'])}.`;
    }
    return note;
}

function defaultWindow(kind: string): Record<string, unknown> {
    switch (kind) {
        case 'hop':
            return {
                kind,
                slide: { value: 30, unit: 'SECOND' },
                size: { value: 1, unit: 'MINUTE' }
            };
        case 'cumulate':
            return {
                kind,
                step: { value: 1, unit: 'MINUTE' },
                maxSize: { value: 1, unit: 'HOUR' }
            };
        case 'session':
            return { kind, gap: { value: 1, unit: 'MINUTE' } };
        default:
            return { kind: 'tumble', size: { value: 1, unit: 'MINUTE' } };
    }
}

function durationInput(
    title: string,
    raw: unknown,
    onChange: (duration: { value: number; unit: string }) => void,
    path: string
): HTMLElement {
    const duration = isRecord(raw) ? raw : { value: 1, unit: 'MINUTE' };
    const row = element('div', 'row');
    const amount = numberInput(duration['value'], value => {
        onChange({ value, unit: String(duration['unit'] ?? 'MINUTE') });
    });
    amount.min = '1';
    const unit = selectInput(
        ['SECOND', 'MINUTE', 'HOUR', 'DAY'],
        String(duration['unit'] ?? 'MINUTE'),
        value => onChange({ value: Number(duration['value'] ?? 1), unit: value })
    );
    row.append(amount, unit);
    return labelled(title, row, path);
}

function formatDuration(raw: unknown): string {
    if (!isRecord(raw)) {
        return 'the selected duration';
    }
    return `${String(raw['value'] ?? '?')} ${String(raw['unit'] ?? '')}`;
}

function windowTimeline(kind: string, window: Record<string, unknown>): HTMLElement {
    const namespace = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(namespace, 'svg');
    svg.classList.add('timeline');
    svg.setAttribute('viewBox', '0 0 360 92');
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', `${kind} window timeline`);
    const axis = document.createElementNS(namespace, 'line');
    axis.setAttribute('x1', '16');
    axis.setAttribute('x2', '344');
    axis.setAttribute('y1', '70');
    axis.setAttribute('y2', '70');
    svg.append(axis);
    if (kind === 'hop') {
        addTimelineRect(svg, 30, 30, 160, 28, `size ${formatDuration(window['size'])}`);
        addTimelineRect(svg, 110, 30, 160, 28, `slide ${formatDuration(window['slide'])}`);
    } else if (kind === 'cumulate') {
        addTimelineRect(svg, 26, 42, 75, 16, formatDuration(window['step']));
        addTimelineRect(svg, 101, 30, 150, 28, formatDuration(window['maxSize']));
        addTimelineRect(svg, 251, 18, 83, 40, 'growing window');
    } else if (kind === 'session') {
        for (const x of [70, 105, 235, 270]) {
            const event = document.createElementNS(namespace, 'circle');
            event.setAttribute('cx', String(x));
            event.setAttribute('cy', '49');
            event.setAttribute('r', '7');
            event.setAttribute('fill', 'var(--vscode-button-background)');
            svg.append(event);
        }
        addTimelineRect(svg, 52, 29, 71, 8, `gap ${formatDuration(window['gap'])}`);
        addTimelineRect(svg, 217, 29, 71, 8, 'new session');
    } else {
        addTimelineRect(svg, 30, 30, 92, 28, formatDuration(window['size']));
        addTimelineRect(svg, 134, 30, 92, 28, formatDuration(window['size']));
        addTimelineRect(svg, 238, 30, 92, 28, formatDuration(window['size']));
    }
    const container = element('div', 'timeline-container');
    container.append(svg);
    return container;
}

function addTimelineRect(svg: SVGSVGElement, x: number, y: number, width: number, height: number, text: string): void {
    const namespace = 'http://www.w3.org/2000/svg';
    const rect = document.createElementNS(namespace, 'rect');
    rect.setAttribute('x', String(x));
    rect.setAttribute('y', String(y));
    rect.setAttribute('width', String(width));
    rect.setAttribute('height', String(height));
    rect.setAttribute('rx', '3');
    const label = document.createElementNS(namespace, 'text');
    label.setAttribute('x', String(x + width / 2));
    label.setAttribute('y', String(y + height / 2 + 4));
    label.setAttribute('text-anchor', 'middle');
    label.textContent = text;
    svg.append(rect, label);
}

function sinkForm(): HTMLElement {
    const wrapper = element('div', 'card form-grid');
    wrapper.append(labelled('Sink type', selectInput(['print', 'blackhole', 'filesystem'], String(spec.sink['type']), value => {
        spec.sink = value === 'filesystem'
            ? { type: value, path: '', format: 'json' }
            : { type: value };
        changed();
    }, undefined, OPTION_LABELS), 'sink.type'));
    if (spec.sink['type'] === 'filesystem') {
        const path = labelled('Path', textInput(String(spec.sink['path'] ?? ''), value => {
            spec.sink['path'] = value;
            changed();
        }, '/opt/flink/data/output'), 'sink.path');
        path.classList.add('wide');
        wrapper.append(
            path,
            labelled('Format', selectInput(['json', 'csv'], String(spec.sink['format']), value => {
                spec.sink['format'] = value;
                changed();
            }, undefined, OPTION_LABELS), 'sink.format')
        );
    }
    return wrapper;
}

function settingsForm(): HTMLElement {
    const wrapper = element('div', 'card form-grid');
    for (const [key, title] of [
        ['parallelism', 'Parallelism'],
        ['checkpointIntervalSeconds', 'Checkpoint interval (seconds)'],
        ['stateTtlSeconds', 'State TTL (seconds)'],
        ['idleTimeoutSeconds', 'Source idle timeout (seconds)']
    ]) {
        wrapper.append(labelled(title, numberInput(spec.settings[key], value => {
            spec.settings[key] = value || undefined;
            changed();
        }, true), `settings.${key}`));
    }
    const hint = textSpan('Leave a value empty to use the cluster default.', 'muted wide');
    wrapper.append(hint);
    return wrapper;
}

function schemaTable(stage: StageKey): HTMLElement {
    const section = element('div', 'schema-view');
    if (schemaError) {
        const error = element('p', 'warning');
        error.textContent = schemaError;
        section.append(error);
    }
    const stepIndex = stage.startsWith('step:') ? Number(stage.slice('step:'.length)) : undefined;
    const metadata = stage === 'source'
        ? sourceMetadata
        : stepIndex !== undefined ? pipelineByStep[stepIndex] : pipelineByStep.at(-1) ?? sourceMetadata;
    const schema = metadata?.schema
        ?? (stage === 'source' ? sourceSchema : stepIndex !== undefined ? schemaByStep[stepIndex] : schemaByStep.at(-1) ?? sourceSchema)
        ?? [];
    const caption = element('p', 'muted');
    caption.textContent = stage === 'source'
        ? 'Columns produced by the source.'
        : stepIndex !== undefined ? `Columns after step ${stepIndex + 1}.` : 'Columns written to the sink.';
    const facts = element('div', 'facts');
    facts.append(
        fact('Result mode', metadata?.changelogMode ?? changelogMode, (metadata?.changelogMode ?? changelogMode) === 'UPDATING' ? 'tag tag-accent' : 'tag'),
        fact('Time attribute', metadata?.timeAttribute ?? 'none', metadata?.timeAttribute ? 'tag' : 'tag tag-muted')
    );
    section.append(caption, facts);
    if (metadata?.lostTimeAttributeAt) {
        const lost = element('p', 'warning');
        lost.textContent = `The time attribute was lost at ${metadata.lostTimeAttributeAt}.`;
        section.append(lost);
    }
    if (spec.sink['type'] === 'filesystem' && (metadata?.changelogMode ?? changelogMode) === 'UPDATING') {
        const incompatible = element('p', 'error');
        incompatible.textContent = 'This filesystem sink requires append-only rows, but the current steps produce updates.';
        section.append(incompatible);
    }
    if (!schema.length) {
        const empty = element('p', 'muted');
        empty.textContent = 'Schema is resolved from Flink when the source and steps are valid.';
        section.append(empty);
        return section;
    }
    const table = element('table', 'data-table');
    const header = element('tr');
    for (const title of ['Column', 'Type', '']) {
        const cell = element('th');
        cell.textContent = title;
        header.append(cell);
    }
    const head = element('thead');
    head.append(header);
    const body = element('tbody');
    for (const column of schema) {
        const row = element('tr');
        const name = element('td');
        name.textContent = column.name;
        const type = element('td');
        type.textContent = column.type;
        const time = element('td');
        if (column.name === metadata?.timeAttribute) {
            time.append(textSpan('time', 'tag'));
        }
        row.append(name, type, time);
        body.append(row);
    }
    table.append(head, body);
    section.append(table);
    return section;
}

function fact(label: string, value: string, className: string): HTMLElement {
    const wrapper = element('div', 'fact');
    wrapper.append(textSpan(label, 'muted'), textSpan(value, className));
    return wrapper;
}

function previewPanel(): HTMLElement {
    const section = element('section', 'preview-results');
    const target = stageTarget(activeStage);
    const toolbar = element('div', 'inspector-toolbar');
    if (previewRunning) {
        toolbar.append(
            textSpan('Running preview…', 'muted running'),
            button('Cancel', () => post({ type: 'cancelPreview' }), false, 'ghost')
        );
    } else {
        toolbar.append(previewButton(target, `Preview ${targetLabel(target).toLowerCase()}`));
    }
    section.append(toolbar);
    if (previewWarning) {
        const warning = element('p', 'warning');
        warning.textContent = previewWarning;
        section.append(warning);
    }
    if (!previewResult) {
        if (!previewRunning) {
            const hint = element('p', 'empty');
            hint.textContent = errorCount()
                ? 'Fix the validation errors, then preview this stage to see sample rows.'
                : 'Run a bounded preview on the SQL Gateway to see sample rows for this stage. Nothing is written to the sink.';
            section.append(hint);
        }
        return section;
    }
    const result = previewResult;
    const summary = element('p', 'muted');
    summary.textContent = `${targetLabel(result.target)} · ${result.error ? 'failed' : 'completed'} in ${(result.durationMs / 1000).toFixed(1)} s · ${result.rowCount} row${result.rowCount === 1 ? '' : 's'}`;
    section.append(summary);
    if (result.target !== target) {
        const other = element('p', 'muted');
        other.textContent = `This result is for ${targetLabel(result.target).toLowerCase()}, not the selected stage.`;
        section.append(other);
    }
    if (result.error) {
        const error = element('pre', 'error');
        error.textContent = result.error;
        section.append(error);
        return section;
    }
    const originalRows = result.rows;
    const hasKinds = originalRows.some(row =>
        typeof row.kind === 'string' || typeof row.rowKind === 'string'
    );
    if (result.changelogMode === 'UPDATING' && result.keyColumns?.length) {
        const toggle = labelled(
            'Show final state',
            checkboxInput(showFinalState, value => {
                showFinalState = value;
                render();
            })
        );
        section.append(toggle);
    }
    const namedRows = originalRows.map(row => namedPreviewRow(row, result.columns));
    const displayedRows = showFinalState && result.keyColumns?.length
        ? applyChangelog(namedRows, result.keyColumns) ?? []
        : namedRows;
    if (showFinalState) {
        const rowCount = element('p', 'muted');
        rowCount.textContent = `${displayedRows.length} row${displayedRows.length === 1 ? '' : 's'} in the final state.`;
        section.append(rowCount);
    }
    if (result.truncated) {
        const truncated = element('p', 'warning');
        truncated.textContent = `Truncated at ${originalRows.length} rows.`;
        section.append(truncated);
    }
    if (!displayedRows.length) {
        const hint = element('p', 'muted');
        hint.textContent = previewEmptyHint(result.target);
        section.append(hint);
    }
    const scroller = element('div', 'table-scroll');
    const table = element('table', 'data-table');
    const header = element('tr');
    const showKind = !showFinalState
        && (result.changelogMode === 'UPDATING' || hasKinds);
    if (showKind) {
        const cell = element('th');
        cell.textContent = 'kind';
        header.append(cell);
    }
    for (const column of result.columns) {
        const cell = element('th');
        cell.append(textSpan(column.name, ''), textSpan(column.type, 'column-type'));
        header.append(cell);
    }
    const head = element('thead');
    head.append(header);
    const body = element('tbody');
    for (const row of displayedRows) {
        const tr = element('tr');
        if (showKind) {
            const cell = element('td');
            cell.textContent = String(row.$rowKind ?? '');
            tr.append(cell);
        }
        for (const column of result.columns) {
            const cell = element('td');
            cell.textContent = formatPreviewValue(row[column.name]);
            tr.append(cell);
        }
        body.append(tr);
    }
    table.append(head, body);
    scroller.append(table);
    section.append(scroller);
    return section;
}

function namedPreviewRow(
    row: PreviewResult['rows'][number],
    columns: PreviewColumn[]
): PreviewRow {
    const named: PreviewRow = {};
    const values = Array.isArray(row.fields)
        ? row.fields
        : columns.map(column => row[column.name]);
    columns.forEach((column, index) => {
        named[column.name] = values[index];
    });
    const kind = row.kind ?? row.rowKind;
    if (typeof kind === 'string') {
        named.$rowKind = kind;
    }
    return named;
}

function formatPreviewValue(value: unknown): string {
    if (value === null) {
        return 'NULL';
    }
    if (value === undefined) {
        return '';
    }
    return typeof value === 'string' ? value : JSON.stringify(value);
}

function previewEmptyHint(target: 'source' | number): string {
    const activeSteps = target === 'source' ? [] : spec.steps.slice(0, target + 1);
    const hasWindow = activeSteps.some(step => step.type === 'windowAggregate');
    if (hasWindow && isRecord(spec.source['timeAttribute'])) {
        const timeAttribute = spec.source['timeAttribute'];
        if (timeAttribute['kind'] === 'processingTime') {
            return 'Processing-time windows need real time to pass. Check that the source is producing rows and wait for the window interval.';
        }
        if (timeAttribute['kind'] === 'eventTime') {
            return 'Event-time windows close only when later data advances the watermark. Check that later event timestamps are present.';
        }
    }
    if (spec.source['type'] === 'filesystem') {
        return 'No rows were returned. The folder may be empty, or the source path may be wrong inside the Flink container.';
    }
    return 'No rows were returned. Check the source settings and whether earlier steps filter out all rows.';
}

function targetLabel(target: 'source' | number): string {
    if (target === 'source') {
        return 'Source';
    }
    return target === spec.steps.length - 1 ? `Step ${target + 1} (final result)` : `Step ${target + 1}`;
}

function issueView(path: string): HTMLElement {
    const wrapper = element('span', 'inline-issue');
    wrapper.dataset['issuePath'] = path;
    wrapper.textContent = issues.filter(item => item.path === path).map(item => item.message).join(' ');
    return wrapper;
}

function jsonField(
    title: string,
    value: unknown,
    onValue: (value: unknown) => void,
    path: string
): HTMLElement {
    const wrapper = element('div', 'field-group wide');
    const textarea = element('textarea');
    textarea.spellcheck = false;
    textarea.rows = Math.min(12, Math.max(4, JSON.stringify(value ?? [], null, 2).split('\n').length));
    textarea.value = JSON.stringify(value ?? [], null, 2);
    textarea.addEventListener('change', () => {
        try {
            onValue(JSON.parse(textarea.value) as unknown);
        } catch {
            textarea.classList.add('invalid');
            jsonError.textContent = 'Enter valid JSON. The last valid value is still used.';
        }
    });
    const jsonError = element('span', 'inline-issue');
    wrapper.append(labelled(title, textarea, path), jsonError);
    return wrapper;
}

function schemaAt(stepIndex: number): Column[] {
    if (stepIndex === 0) {
        return sourceSchema.length ? sourceSchema : sourceColumns();
    }
    return schemaByStep[stepIndex - 1] ?? [];
}

function setSource(type: string): void {
    spec.source = type === 'datagen'
        ? { type, rowsPerSecond: 1, fields: [{ name: 'line', type: 'STRING', kind: 'random' }] }
        : { type, path: '', format: 'raw', watch: false };
    changed();
}

function setSourceFormat(format: string): void {
    spec.source['format'] = format;
    if (format === 'raw') {
        delete spec.source['fields'];
        delete spec.source['options'];
    } else if (!Array.isArray(spec.source['fields'])) {
        spec.source['fields'] = [{ name: 'line', type: 'STRING' }];
    }
    changed();
}

function defaultStep(type: string): Record<string, unknown> {
    switch (type) {
        case 'filter':
            return { type, mode: 'all', conditions: [] };
        case 'select':
            return { type, columns: [], computed: [] };
        case 'parse':
            return { type, kind: 'splitToRows', column: '', delimiter: ' ', as: '' };
        case 'aggregate':
            return { type, groupBy: [], aggregates: [] };
        case 'windowAggregate':
            return {
                type,
                window: defaultWindow('tumble'),
                groupBy: [],
                aggregates: [],
                includeWindowStart: true,
                includeWindowEnd: true
            };
        case 'topN':
            return {
                type,
                partitionBy: [],
                orderBy: { column: '', direction: 'DESC' },
                n: 2
            };
        case 'deduplicate':
            return { type, keyColumns: [], keep: 'first', orderColumn: '' };
        default:
            return {};
    }
}

function defaultExpression(type: string, columns: Column[]): Record<string, unknown> {
    const columnName = columns[0]?.name ?? '';
    switch (type) {
        case 'literal':
            return { type, value: '' };
        case 'binary':
            return {
                type,
                op: '+',
                left: { type: 'column', name: columnName },
                right: { type: 'literal', value: 0 }
            };
        case 'call':
            return { type, fn: 'UPPER', args: [{ type: 'column', name: columnName }] };
        case 'raw':
            return { type, text: '' };
        default:
            return { type: 'column', name: columnName };
    }
}

function expressionFields(item: Record<string, unknown>, columns: Column[]): HTMLElement[] {
    const expr = item['expr'] as Record<string, unknown> | undefined;
    if (!expr) {
        return [];
    }
    if (expr['type'] === 'column') {
        return [selectInput(columns.map(column => column.name), String(expr['name'] ?? ''), value => {
            expr['name'] = value;
            changed();
        }, 'Column')];
    }
    if (expr['type'] === 'literal') {
        return [textInput(String(expr['value'] ?? ''), value => {
            expr['value'] = value;
            changed();
        }, 'String literal')];
    }
    if (expr['type'] === 'binary') {
        const left = expr['left'] as Record<string, unknown>;
        const right = expr['right'] as Record<string, unknown>;
        return [
            selectInput(['+', '-', '*', '/'], String(expr['op']), value => {
                expr['op'] = value;
                changed();
            }),
            selectInput(columns.map(column => column.name), String(left['name'] ?? ''), value => {
                expr['left'] = { type: 'column', name: value };
                changed();
            }, 'Left column'),
            selectInput(columns.map(column => column.name), String(right['name'] ?? ''), value => {
                expr['right'] = { type: 'column', name: value };
                changed();
            }, 'Right column')
        ];
    }
    if (expr['type'] === 'call') {
        const args = Array.isArray(expr['args']) ? expr['args'] as Array<Record<string, unknown>> : [];
        const firstArgument = args[0] ?? { type: 'column', name: columns[0]?.name ?? '' };
        const controls: HTMLElement[] = [
            selectInput(['UPPER', 'LOWER', 'TRIM', 'CONCAT', 'ABS', 'ROUND', 'CAST'], String(expr['fn']), value => {
                expr['fn'] = value;
                if (value === 'CAST') {
                    expr['to'] = 'STRING';
                } else {
                    delete expr['to'];
                }
                expr['args'] = value === 'CONCAT'
                    ? [
                        { type: 'column', name: columns[0]?.name ?? '' },
                        { type: 'column', name: columns[1]?.name ?? columns[0]?.name ?? '' }
                    ]
                    : [{ type: 'column', name: columns[0]?.name ?? '' }];
                changed();
            }),
            selectInput(columns.map(column => column.name), String(firstArgument['name'] ?? ''), value => {
                expr['args'] = [{ type: 'column', name: value }];
                changed();
            }, 'Argument column')
        ];
        if (expr['fn'] === 'CONCAT') {
            const secondArgument = args[1] ?? { type: 'column', name: columns[1]?.name ?? '' };
            controls.push(selectInput(
                columns.map(column => column.name),
                String(secondArgument['name'] ?? ''),
                value => {
                    expr['args'] = [firstArgument, { type: 'column', name: value }];
                    changed();
                },
                'Second argument'
            ));
        }
        if (expr['fn'] === 'CAST') {
            controls.push(selectInput(
                ['STRING', 'INT', 'BIGINT', 'DOUBLE', 'DECIMAL(10,2)', 'BOOLEAN', 'DATE', 'TIMESTAMP(3)'],
                String(expr['to'] ?? 'STRING'),
                value => {
                    expr['to'] = value;
                    changed();
                },
                'Cast type'
            ));
        }
        return controls;
    }
    if (expr['type'] === 'raw') {
        const textarea = element('textarea');
        textarea.value = String(expr['text'] ?? '');
        textarea.placeholder = 'Unchecked expression (review carefully)';
        textarea.addEventListener('change', () => {
            expr['text'] = textarea.value;
            changed();
        });
        return [textarea];
    }
    return [];
}

function defaultConditionValue(type: string | undefined): string | number | boolean {
    if (type === 'INT' || type === 'BIGINT' || type === 'DOUBLE' || type?.startsWith('DECIMAL(')) {
        return 0;
    }
    if (type === 'BOOLEAN') {
        return false;
    }
    return '';
}

function typedConditionValue(value: string, type: string | undefined, list: boolean): unknown {
    const convert = (entry: string): string | number | boolean => {
        if (type === 'INT' || type === 'BIGINT' || type === 'DOUBLE' || type?.startsWith('DECIMAL(')) {
            return entry.trim() === '' ? entry : Number(entry);
        }
        if (type === 'BOOLEAN') {
            if (entry.toLowerCase() === 'true') {
                return true;
            }
            if (entry.toLowerCase() === 'false') {
                return false;
            }
            return entry;
        }
        return entry;
    };
    return list ? value.split(',').map(convert) : convert(value);
}

function moveStep(index: number, offset: number): void {
    const target = index + offset;
    if (target < 0 || target >= spec.steps.length) {
        return;
    }
    const activeIndex = stepIndexFromTab(activeStage);
    if (activeIndex !== undefined) {
        if (activeIndex === index) {
            activeStage = `step:${target}`;
        } else if (index < activeIndex && target >= activeIndex) {
            activeStage = `step:${activeIndex - 1}`;
        } else if (index > activeIndex && target <= activeIndex) {
            activeStage = `step:${activeIndex + 1}`;
        }
    }
    const [step] = spec.steps.splice(index, 1);
    spec.steps.splice(target, 0, step);
    changed();
}

function deleteStep(index: number): void {
    const activeIndex = stepIndexFromTab(activeStage);
    spec.steps.splice(index, 1);
    if (activeIndex === index) {
        activeStage = spec.steps.length
            ? `step:${Math.min(index, spec.steps.length - 1)}`
            : 'source';
    } else if (activeIndex !== undefined && activeIndex > index) {
        activeStage = `step:${activeIndex - 1}`;
    }
    changed();
}

function stepIndexFromTab(tab: string): number | undefined {
    if (!tab.startsWith('step:')) {
        return undefined;
    }
    const index = Number(tab.slice('step:'.length));
    return Number.isInteger(index) ? index : undefined;
}

function changed(): void {
    resultMessage = '';
    resultJobId = undefined;
    previewRunning = false;
    previewResult = undefined;
    previewWarning = '';
    showFinalState = false;
    post({ type: 'change', spec });
}

function post(message: WebviewMessage): void {
    vscode.postMessage(message);
}

function labelled(title: string, input: HTMLElement, path?: string): HTMLElement {
    const isCheckbox = input instanceof HTMLInputElement && input.type === 'checkbox';
    const wrapper = element('label', isCheckbox ? 'field check' : 'field');
    const titleNode = element('span', 'field-label');
    titleNode.textContent = title;
    if (isCheckbox) {
        wrapper.append(input, titleNode);
    } else {
        wrapper.append(titleNode, input);
    }
    if (path && issues.some(item => item.path === path)) {
        input.classList.add('invalid');
    }
    if (path) {
        wrapper.append(issueView(path));
    }
    return wrapper;
}

function textInput(value: string, onChange: (value: string) => void, placeholder = ''): HTMLInputElement {
    const input = element('input');
    input.type = 'text';
    input.value = value;
    input.placeholder = placeholder;
    input.addEventListener('change', () => onChange(input.value));
    return input;
}

function numberInput(value: unknown, onChange: (value: number) => void, optional = false): HTMLInputElement {
    const input = element('input');
    input.type = 'number';
    input.value = value === undefined ? '' : String(value);
    input.min = '0';
    input.addEventListener('change', () => onChange(input.value === '' && optional ? 0 : Number(input.value)));
    return input;
}

function checkboxInput(value: boolean, onChange: (value: boolean) => void): HTMLInputElement {
    const input = element('input');
    input.type = 'checkbox';
    input.checked = value;
    input.addEventListener('change', () => onChange(input.checked));
    return input;
}

function selectInput(
    options: string[],
    value: string,
    onChange: (value: string) => void,
    placeholder?: string,
    labels: Record<string, string> = {}
): HTMLSelectElement {
    const select = element('select');
    if (placeholder) {
        const option = element('option');
        option.value = '';
        option.textContent = placeholder;
        select.append(option);
    }
    for (const optionValue of options) {
        const option = element('option');
        option.value = optionValue;
        option.textContent = labels[optionValue] ?? optionValue;
        option.selected = value === optionValue;
        select.append(option);
    }
    select.addEventListener('change', () => onChange(select.value));
    return select;
}

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'icon';

function button(title: string, action: () => void, disabled = false, variant: ButtonVariant = 'secondary'): HTMLButtonElement {
    const control = element('button', `button button-${variant}`);
    control.type = 'button';
    control.textContent = title;
    control.disabled = disabled;
    control.addEventListener('click', action);
    return control;
}

function removeButton(label: string, action: () => void): HTMLButtonElement {
    const control = button('✕', action, false, 'icon');
    control.setAttribute('aria-label', label);
    control.title = label;
    return control;
}

function textSpan(text: string, className: string): HTMLSpanElement {
    const span = element('span', className);
    span.textContent = text;
    return span;
}

function textBlock(text: string, className: string): HTMLElement {
    const pre = element('pre', className);
    pre.textContent = text;
    return pre;
}

function element<K extends keyof HTMLElementTagNameMap>(
    tag: K,
    className = ''
): HTMLElementTagNameMap[K] {
    const node = document.createElement(tag);
    if (className) {
        node.className = className;
    }
    return node;
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}
