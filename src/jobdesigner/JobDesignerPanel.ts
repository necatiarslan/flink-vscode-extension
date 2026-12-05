import { randomBytes } from 'crypto';
import * as vscode from 'vscode';
import type { JobSpec } from './spec';

export type JobDesignerWebviewMessage =
    | { type: 'ready' }
    | { type: 'change'; spec: unknown }
    | { type: 'validate' | 'submit' | 'save' | 'copySql'; spec: unknown }
    | { type: 'preview'; spec: unknown; target: 'source' | number }
    | { type: 'cancelPreview' }
    | { type: 'inferSample' }
    | { type: 'load' }
    | { type: 'openJob'; jobID: string };

export class JobDesignerPanel {
    public readonly panel: vscode.WebviewPanel;

    constructor(
        context: vscode.ExtensionContext,
        title: string,
        private readonly onMessage: (message: JobDesignerWebviewMessage) => void
    ) {
        const scriptRoot = vscode.Uri.joinPath(context.extensionUri, 'out', 'webview');
        this.panel = vscode.window.createWebviewPanel(
            'flinkJobDesigner',
            title,
            vscode.ViewColumn.One,
            {
                enableScripts: true,
                localResourceRoots: [scriptRoot]
            }
        );
        const nonce = randomBytes(16).toString('base64');
        const script = this.panel.webview.asWebviewUri(
            vscode.Uri.joinPath(scriptRoot, 'jobdesigner', 'webview', 'main.js')
        );
        this.panel.webview.html = renderHtml(this.panel.webview, title, nonce, script);
        this.panel.webview.onDidReceiveMessage(message => {
            if (isMessage(message)) {
                this.onMessage(message);
            }
        });
    }

    public showInitialState(spec: JobSpec, readOnly: boolean, clusterName: string): void {
        void this.panel.webview.postMessage({ type: 'initialize', spec, readOnly, clusterName });
    }

    public postMessage(message: Record<string, unknown>): void {
        void this.panel.webview.postMessage(message);
    }
}

function renderHtml(webview: vscode.Webview, title: string, nonce: string, script: vscode.Uri): string {
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'nonce-${nonce}' ${webview.cspSource}; style-src 'nonce-${nonce}';">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${escapeHtml(title)}</title>
<style nonce="${nonce}">
*{box-sizing:border-box}
html,body{height:100%}
body{margin:0;padding:0;color:var(--vscode-foreground);background:var(--vscode-editor-background);font-family:var(--vscode-font-family);font-size:var(--vscode-font-size);line-height:1.4}
#app{display:flex;flex-direction:column;height:100%;min-height:0}
h2{font-size:1.25em;font-weight:600;margin:0}
h3{font-size:.8em;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:var(--vscode-descriptionForeground);margin:0 0 10px}
legend{font-size:.92em;color:var(--vscode-descriptionForeground);padding:0;margin-bottom:6px}
fieldset{border:0;margin:0;padding:0;min-width:0}
.muted{color:var(--vscode-descriptionForeground)}
.error{color:var(--vscode-errorForeground)}
.warning{color:var(--vscode-editorWarning-foreground)}
.topbar{display:flex;align-items:center;gap:16px;flex-wrap:wrap;padding:10px 16px;border-bottom:1px solid var(--vscode-panel-border);background:var(--vscode-sideBar-background)}
.identity{display:flex;align-items:center;gap:12px;flex:1 1 320px;min-width:0}
.identity-meta{display:flex;align-items:center;gap:8px;flex-wrap:wrap;min-width:0}
input.job-name{flex:0 1 320px;font-size:1.2em;font-weight:600;padding:4px 6px;background:transparent;border-color:transparent}
input.job-name:hover{border-color:var(--vscode-input-border)}
input.job-name:focus{background:var(--vscode-input-background)}
.cluster-name{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.cluster-name::before{content:'on ';opacity:.8}
.toolbar{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.toolbar-divider{width:1px;height:20px;background:var(--vscode-panel-border);margin:0 4px}
.pill,.badge,.tag{display:inline-flex;align-items:center;gap:4px;border-radius:10px;padding:1px 8px;font-size:.85em;white-space:nowrap}
.pill::before{content:'';width:7px;height:7px;border-radius:50%;background:currentColor}
.pill-ok{color:var(--vscode-testing-iconPassed,var(--vscode-charts-green));background:color-mix(in srgb,currentColor 14%,transparent)}
.pill-error{color:var(--vscode-errorForeground);background:color-mix(in srgb,currentColor 14%,transparent)}
.pill-warning{color:var(--vscode-editorWarning-foreground);background:color-mix(in srgb,currentColor 14%,transparent)}
.badge-warning{color:var(--vscode-editorWarning-foreground);border:1px solid currentColor}
.tag{background:var(--vscode-badge-background);color:var(--vscode-badge-foreground);padding:0 7px;font-size:.8em}
.tag-accent{background:color-mix(in srgb,var(--vscode-charts-orange) 25%,transparent);color:var(--vscode-foreground)}
.tag-muted{background:transparent;border:1px solid var(--vscode-panel-border);color:var(--vscode-descriptionForeground)}
.banner{display:flex;align-items:flex-start;gap:12px;margin:10px 16px 0;padding:8px 12px;border-radius:4px;border-left:3px solid;background:var(--vscode-editorWidget-background,var(--vscode-sideBar-background))}
.banner-success{border-left-color:var(--vscode-testing-iconPassed,var(--vscode-charts-green))}
.banner-error{border-left-color:var(--vscode-errorForeground)}
.banner-info{border-left-color:var(--vscode-focusBorder)}
.banner-text{flex:1;margin:0;white-space:pre-wrap;overflow-wrap:anywhere;font-family:inherit}
.banner-actions{display:flex;gap:6px;align-items:center}
.issue-list{margin:0;padding-left:18px}
.issue-list li.error{color:var(--vscode-errorForeground)}
.issue-list li.warning{color:var(--vscode-editorWarning-foreground)}
.workspace{flex:1;min-height:0;display:grid;grid-template-columns:240px minmax(0,1fr) minmax(320px,38%)}
.pipeline,.editor,.inspector{min-height:0;overflow:auto}
.pipeline{border-right:1px solid var(--vscode-panel-border);padding:12px 10px;background:var(--vscode-sideBar-background)}
.pane-title{font-size:.8em;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:var(--vscode-descriptionForeground);margin:0 6px 10px}
.stage-list{list-style:none;margin:0;padding:0;position:relative}
.stage-list>li{position:relative;padding-bottom:10px}
.stage-list>li:not(:last-child)::after{content:'';position:absolute;left:19px;top:34px;bottom:-2px;width:2px;background:var(--vscode-panel-border)}
.stage{position:relative;z-index:1;display:flex;align-items:flex-start;gap:10px;width:100%;padding:7px 8px;text-align:left;color:var(--vscode-foreground);background:transparent;border:1px solid transparent;border-radius:6px;cursor:pointer;font:inherit}
.stage:hover{background:var(--vscode-list-hoverBackground)}
.stage.selected{background:var(--vscode-list-activeSelectionBackground);color:var(--vscode-list-activeSelectionForeground);border-color:var(--vscode-focusBorder)}
.stage:focus-visible{outline:1px solid var(--vscode-focusBorder);outline-offset:1px}
.stage-number{flex:0 0 24px;height:24px;display:grid;place-items:center;border-radius:50%;font-size:.85em;font-weight:600;background:var(--vscode-editor-background);border:2px solid var(--vscode-panel-border)}
.stage.selected .stage-number{border-color:var(--vscode-focusBorder)}
.stage-body{display:flex;flex-direction:column;gap:2px;min-width:0;flex:1}
.stage-title{font-weight:600}
.stage-summary{font-size:.88em;opacity:.8;overflow:hidden;text-overflow:ellipsis;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow-wrap:anywhere}
.stage-meta{display:flex;gap:4px;flex-wrap:wrap;margin-top:3px}
.issue-count{flex:0 0 auto;min-width:18px;height:18px;padding:0 5px;border-radius:9px;font-size:.78em;font-weight:600;display:grid;place-items:center;color:var(--vscode-editor-background)}
.issue-count.error{background:var(--vscode-errorForeground)}
.issue-count.warning{background:var(--vscode-editorWarning-foreground)}
.stage-add{padding-left:38px!important}
.stage-add select{width:100%;color:var(--vscode-textLink-foreground);background:transparent;border:1px dashed var(--vscode-panel-border);cursor:pointer}
.stage-add select:hover{border-color:var(--vscode-focusBorder)}
.stage-add .hint{display:block;font-size:.85em;margin-top:4px}
.stage-settings{margin-top:6px;padding-top:10px;border-top:1px solid var(--vscode-panel-border)}
.editor{padding:16px 20px 32px}
.stage-header{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:14px}
.stage-heading{display:flex;align-items:center;gap:10px;flex-wrap:wrap;min-width:0}
.stage-heading .eyebrow{flex-basis:100%;font-size:.8em;color:var(--vscode-descriptionForeground);text-transform:uppercase;letter-spacing:.06em}
.stage-heading .type-select{width:auto;min-width:180px}
.stage-actions{display:flex;gap:6px;align-items:center;flex-wrap:wrap}
.stage-sections{display:flex;flex-direction:column;gap:12px}
.stage-issue-list{margin:0 0 12px;padding:8px 12px 8px 28px;border-left:3px solid var(--vscode-errorForeground);background:var(--vscode-editorWidget-background,var(--vscode-sideBar-background));border-radius:4px}
.card{border:1px solid var(--vscode-panel-border);border-radius:6px;padding:14px;background:var(--vscode-sideBar-background)}
.form-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:12px 16px;align-items:start}
.form-grid>*{grid-column:1/-1}
.form-grid>.field:not(.wide){grid-column:auto}
.form-grid>button{justify-self:start}
.form-grid>.inline-issue:empty{display:none}
.field{display:flex;flex-direction:column;gap:4px;min-width:0}
.field-label{font-size:.92em;color:var(--vscode-descriptionForeground)}
.field.check{flex-direction:row;align-items:center;gap:8px;padding-top:4px;flex-wrap:wrap}
.field.check .field-label{color:var(--vscode-foreground)}
.field.check input[type=text]{flex:1 1 160px}
.field-group{display:flex;flex-direction:column;gap:2px}
.fields{display:flex;flex-direction:column;gap:8px}
.fields>button{align-self:flex-start}
.row{display:flex;gap:6px;align-items:center;flex-wrap:wrap}
.row>select,.row>input,.row>textarea{flex:1 1 130px;width:auto}
.row>button{flex:0 0 auto}
.field>.row{flex-wrap:nowrap}
.field>.row>input[type=number]{flex:0 1 90px;min-width:60px}
.actions{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:12px}
.chip-group .chips{display:flex;flex-wrap:wrap;gap:6px}
.chip{display:inline-flex;align-items:center;gap:6px;padding:3px 10px 3px 6px;border:1px solid var(--vscode-panel-border);border-radius:14px;cursor:pointer;background:var(--vscode-editor-background)}
.chip:hover{border-color:var(--vscode-focusBorder)}
.chip:has(input:checked){border-color:var(--vscode-focusBorder);background:color-mix(in srgb,var(--vscode-focusBorder) 18%,transparent)}
.chip-type,.column-type{font-size:.8em;color:var(--vscode-descriptionForeground)}
.column-type{display:block;font-weight:400}
.chips .inline-issue:empty{display:none}
input,select,textarea{min-width:0;width:100%;padding:4px 6px;color:var(--vscode-input-foreground);background:var(--vscode-input-background);border:1px solid var(--vscode-input-border,transparent);border-radius:2px;font:inherit}
input:focus,select:focus,textarea:focus{outline:1px solid var(--vscode-focusBorder);outline-offset:-1px}
input[type=checkbox]{width:auto;margin:0;accent-color:var(--vscode-focusBorder)}
input.invalid,select.invalid,textarea.invalid{border-color:var(--vscode-inputValidation-errorBorder,var(--vscode-errorForeground))}
textarea{resize:vertical;font-family:var(--vscode-editor-font-family);font-size:var(--vscode-editor-font-size)}
.button{padding:4px 11px;border:1px solid transparent;border-radius:2px;cursor:pointer;font:inherit;white-space:nowrap}
.button-primary{color:var(--vscode-button-foreground);background:var(--vscode-button-background)}
.button-primary:hover:not(:disabled){background:var(--vscode-button-hoverBackground)}
.button-secondary{color:var(--vscode-button-secondaryForeground);background:var(--vscode-button-secondaryBackground)}
.button-secondary:hover:not(:disabled){background:var(--vscode-button-secondaryHoverBackground)}
.button-ghost{color:var(--vscode-foreground);background:transparent}
.button-ghost:hover:not(:disabled),.button-icon:hover:not(:disabled){background:var(--vscode-toolbar-hoverBackground)}
.button-danger{color:var(--vscode-errorForeground);background:transparent;border-color:color-mix(in srgb,var(--vscode-errorForeground) 50%,transparent)}
.button-danger:hover:not(:disabled){background:color-mix(in srgb,var(--vscode-errorForeground) 14%,transparent)}
.button-icon{min-width:26px;padding:3px 6px;color:var(--vscode-foreground);background:transparent}
.button:disabled{opacity:.45;cursor:default}
.button:focus-visible{outline:1px solid var(--vscode-focusBorder);outline-offset:2px}
.inspector{border-left:1px solid var(--vscode-panel-border);display:flex;flex-direction:column}
.inspector-tabs{position:sticky;top:0;z-index:2;display:flex;gap:2px;padding:0 12px;border-bottom:1px solid var(--vscode-panel-border);background:var(--vscode-editor-background)}
.inspector-tab{padding:9px 12px;color:var(--vscode-descriptionForeground);background:transparent;border:0;border-bottom:2px solid transparent;cursor:pointer;font:inherit}
.inspector-tab:hover{color:var(--vscode-foreground)}
.inspector-tab[aria-selected=true]{color:var(--vscode-foreground);border-bottom-color:var(--vscode-focusBorder)}
.inspector-tab:focus-visible{outline:1px solid var(--vscode-focusBorder);outline-offset:-2px}
.inspector-body{padding:12px 14px 24px;min-width:0}
.inspector-toolbar{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px}
.running::before{content:'';display:inline-block;width:8px;height:8px;margin-right:6px;border-radius:50%;background:var(--vscode-focusBorder);animation:pulse 1s ease-in-out infinite alternate}
@keyframes pulse{from{opacity:.25}to{opacity:1}}
@media (prefers-reduced-motion:reduce){.running::before{animation:none}}
.facts{display:flex;gap:16px;flex-wrap:wrap;margin:8px 0 12px}
.fact{display:flex;align-items:center;gap:6px}
.empty{padding:16px;border:1px dashed var(--vscode-panel-border);border-radius:6px;color:var(--vscode-descriptionForeground);text-align:center}
.table-scroll{overflow:auto;max-height:60vh;border:1px solid var(--vscode-panel-border);border-radius:4px}
.data-table{width:100%;border-collapse:collapse;font-size:.95em}
.data-table th,.data-table td{text-align:left;padding:5px 8px;border-bottom:1px solid var(--vscode-panel-border);vertical-align:top;overflow-wrap:anywhere}
.data-table th{position:sticky;top:0;background:var(--vscode-sideBar-background);font-weight:600}
.data-table td{font-family:var(--vscode-editor-font-family);font-size:var(--vscode-editor-font-size)}
.data-table tr:last-child td{border-bottom:0}
.schema-view .data-table{border:1px solid var(--vscode-panel-border)}
.sql{margin:0;white-space:pre-wrap;overflow-wrap:anywhere;font-family:var(--vscode-editor-font-family);font-size:var(--vscode-editor-font-size);background:var(--vscode-textCodeBlock-background);border-radius:4px;padding:12px}
.inline-issue{color:var(--vscode-errorForeground);font-size:.88em}
.inline-issue:empty{display:none}
.inference-review{margin-top:12px;padding-top:12px;border-top:1px dashed var(--vscode-panel-border)}
.result{white-space:pre-wrap;color:var(--vscode-descriptionForeground)}
.timeline-container{display:flex;justify-content:center}
svg.timeline{display:block;width:min(100%,360px);height:92px;margin:4px auto;color:var(--vscode-foreground);background:var(--vscode-editor-background);border:1px solid var(--vscode-panel-border);border-radius:4px}
svg.timeline rect{fill:color-mix(in srgb,var(--vscode-button-background) 55%,transparent);stroke:var(--vscode-focusBorder);stroke-width:1}
svg.timeline line{stroke:var(--vscode-descriptionForeground);stroke-width:2}
svg.timeline text{fill:var(--vscode-foreground);font:12px var(--vscode-font-family)}
@media (max-width:1100px){
.workspace{display:grid;grid-template-columns:220px minmax(0,1fr);grid-template-rows:auto auto;align-content:start;overflow:auto}
.pipeline,.editor,.inspector{min-height:auto;overflow:visible}
.inspector{grid-column:2;border-left:0;border-top:1px solid var(--vscode-panel-border);overflow:visible}
.pipeline{grid-row:1/span 2}
}
@media (max-width:700px){
.workspace{grid-template-columns:minmax(0,1fr)}
.pipeline{grid-row:auto;border-right:0;border-bottom:1px solid var(--vscode-panel-border)}
.inspector{grid-column:1}
.stage-list{display:flex;gap:8px;overflow-x:auto;padding-bottom:6px}
.stage-list>li{flex:0 0 180px;padding-bottom:0}
.stage-add select{margin-top:6px}
.stage-list>li:not(:last-child)::after{display:none}
.stage-add{padding-left:0!important;align-self:center}
.stage-summary{-webkit-line-clamp:1}
}
</style>
</head>
<body>
<div id="app"></div>
<script nonce="${nonce}" type="module" src="${webview.asWebviewUri(script)}"></script>
</body>
</html>`;
}

function isMessage(value: unknown): value is JobDesignerWebviewMessage {
    if (typeof value !== 'object' || value === null || !('type' in value)) {
        return false;
    }
    const type = (value as { type?: unknown }).type;
    return [
        'ready',
        'change',
        'validate',
        'submit',
        'save',
        'load',
        'copySql',
        'openJob',
        'preview',
        'cancelPreview',
        'inferSample'
    ].includes(String(type));
}

function escapeHtml(value: string): string {
    return value.replace(/[&<>"']/g, character => {
        switch (character) {
            case '&': return '&amp;';
            case '<': return '&lt;';
            case '>': return '&gt;';
            case '"': return '&quot;';
            default: return '&#39;';
        }
    });
}
