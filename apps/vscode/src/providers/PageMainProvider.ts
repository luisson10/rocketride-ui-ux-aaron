// =============================================================================
// MIT License
// Copyright (c) 2026 Aparavi Software AG
// =============================================================================

/**
 * PageMainProvider — Unified RocketRide sidebar webview.
 *
 * Replaces the old PageConnection panel + the Explorer Pipelines TreeView
 * with a single React-based sidebar that contains:
 *
 *   • Top actions:        New pipeline, Monitor, Deployments
 *   • Pipelines section:  Search, Refresh, Sort + full nested tree
 *   • Footer:             Settings, Documentation, connection status,
 *                         info popup, connect/disconnect toggle
 *
 * The provider orchestrates three subsystems:
 *   1. SidebarFilesProvider — serializes the pipeline tree on demand
 *   2. ConnectionManager    — emits connection state + engine info
 *   3. Command bridge       — invokes existing rocketride.* commands
 */

import * as vscode from 'vscode';
import { RocketRideClient } from 'rocketride';
import { ConfigManager } from '../config';
import { ConnectionManager } from '../connection/connection';
import { SidebarFilesProvider } from './SidebarFilesProvider';
import { PageMainConnectionInfo } from '../shared/types/pageMain';

export class PageMainProvider implements vscode.WebviewViewProvider {
	public static readonly viewType = 'rocketride.provider.connection';

	private _view?: vscode.WebviewView;
	private disposables: vscode.Disposable[] = [];
	private configManager = ConfigManager.getInstance();
	private connectionManager = ConnectionManager.getInstance();

	constructor(
		private readonly extensionUri: vscode.Uri,
		private readonly filesProvider: SidebarFilesProvider
	) {
		this.setupEventListeners();
	}

	public resolveWebviewView(webviewView: vscode.WebviewView, _context: vscode.WebviewViewResolveContext, _token: vscode.CancellationToken) {
		this._view = webviewView;

		webviewView.webview.options = {
			enableScripts: true,
			localResourceRoots: [this.extensionUri],
		};

		webviewView.webview.html = this.getHtmlForWebview(webviewView.webview);

		const messageDisposable = webviewView.webview.onDidReceiveMessage(async (message) => {
			try {
				await this.handleMessage(message);
			} catch (error) {
				console.error('[PageMainProvider] Message handling error:', error);
			}
		});

		this.disposables.push(messageDisposable);
	}

	private async handleMessage(message: { type: string; [k: string]: unknown }): Promise<void> {
		switch (message.type) {
			case 'ready':
				await this.sendConnectionUpdate();
				await this.sendTreeUpdate();
				break;
			case 'newPipeline':
				vscode.commands.executeCommand('rocketride.sidebar.files.createFile');
				break;
			case 'openMonitor':
				vscode.commands.executeCommand('rocketride.page.dashboard.open');
				break;
			case 'openDeployments':
				vscode.commands.executeCommand('rocketride.page.deploy.open');
				break;
			case 'openSettings':
				vscode.commands.executeCommand('rocketride.page.settings.open');
				break;
			case 'openDocs':
				vscode.env.openExternal(vscode.Uri.parse('https://docs.rocketride.org'));
				break;
			case 'refreshPipelines':
				vscode.commands.executeCommand('rocketride.sidebar.files.refresh');
				break;
			case 'connect':
				await this.connectionManager.connect();
				break;
			case 'disconnect':
				await this.connectionManager.disconnect();
				break;
			case 'openFile':
				if (typeof message.filePath === 'string') {
					const uri = vscode.Uri.file(message.filePath);
					vscode.commands.executeCommand('rocketride.sidebar.files.openFile', { resourceUri: uri });
				}
				break;
			case 'openStatus':
				if (typeof message.filePath === 'string' && typeof message.projectId === 'string' && typeof message.sourceId === 'string') {
					const uri = vscode.Uri.file(message.filePath);
					vscode.commands.executeCommand('rocketride.page.status.open', message.displayName ?? message.sourceId, uri, message.projectId, message.sourceId);
				}
				break;
			case 'runPipeline':
				if (typeof message.filePath === 'string' && typeof message.sourceId === 'string') {
					const uri = vscode.Uri.file(message.filePath);
					// The existing command reads the item's resourceUri and sourceComponent.id
					const sourceComponent = this.filesProvider.getSourceComponentById(uri, message.sourceId);
					vscode.commands.executeCommand('rocketride.sidebar.files.runPipeline', { resourceUri: uri, sourceComponent });
				}
				break;
			case 'stopPipeline':
				if (typeof message.filePath === 'string' && typeof message.sourceId === 'string') {
					const uri = vscode.Uri.file(message.filePath);
					const sourceComponent = this.filesProvider.getSourceComponentById(uri, message.sourceId);
					vscode.commands.executeCommand('rocketride.sidebar.files.stopPipeline', { resourceUri: uri, sourceComponent });
				}
				break;
			case 'openErrorLine':
				if (typeof message.targetFilePath === 'string') {
					vscode.commands.executeCommand('rocketride.sidebar.files.openFileAtLine', message.targetFilePath, message.targetLine);
				}
				break;
		}
	}

	private setupEventListeners(): void {
		// Connection events → push connectionUpdate
		const stateL = this.connectionManager.on('connectionStateChanged', () => this.sendConnectionUpdate());
		const connectedL = this.connectionManager.on('connected', () => this.sendConnectionUpdate());
		const errorL = this.connectionManager.on('error', () => this.sendConnectionUpdate());
		const configL = vscode.workspace.onDidChangeConfiguration((e) => {
			if (e.affectsConfiguration('rocketride')) this.sendConnectionUpdate();
		});

		// Tree data changes → push treeUpdate
		const treeL = this.filesProvider.onDidChangeTreeData(() => this.sendTreeUpdate());

		this.disposables.push(stateL, connectedL, errorL, configL, treeL);
	}

	private async sendConnectionUpdate(): Promise<void> {
		if (!this._view) return;
		try {
			const connectionState = this.connectionManager.getConnectionStatus();
			const config = this.configManager.getConfig();
			const engineInfo = this.connectionManager.getEngineInfo();
			const data: PageMainConnectionInfo = {
				state: connectionState.state,
				connectionMode: config.connectionMode,
				hostUrl: RocketRideClient.normalizeUri(config.hostUrl),
				hasApiKey: this.configManager.hasApiKey(),
				engineInfo,
			};
			this._view.webview.postMessage({ type: 'connectionUpdate', data });
		} catch (error) {
			console.error('[PageMainProvider] sendConnectionUpdate failed:', error);
		}
	}

	private async sendTreeUpdate(): Promise<void> {
		if (!this._view) return;
		try {
			const nodes = await this.filesProvider.getSerializedTree();
			this._view.webview.postMessage({ type: 'treeUpdate', nodes });
		} catch (error) {
			console.error('[PageMainProvider] sendTreeUpdate failed:', error);
		}
	}

	private getHtmlForWebview(webview: vscode.Webview): string {
		const nonce = this.generateNonce();
		const htmlPath = vscode.Uri.joinPath(this.extensionUri, 'webview', 'page-main.html');
		try {
			let htmlContent = require('fs').readFileSync(htmlPath.fsPath, 'utf8');
			htmlContent = htmlContent.replace(/\{\{nonce\}\}/g, nonce).replace(/\{\{cspSource\}\}/g, webview.cspSource);
			return htmlContent.replace(/(?:src|href)="(\/static\/[^"]+)"/g, (match: string, relativePath: string): string => {
				const cleanPath = relativePath.startsWith('/') ? relativePath.substring(1) : relativePath;
				const resourceUri = webview.asWebviewUri(vscode.Uri.joinPath(this.extensionUri, 'webview', cleanPath));
				return match.replace(relativePath, resourceUri.toString());
			});
		} catch (error) {
			console.error('[PageMainProvider] Error loading HTML:', error);
			return `<!DOCTYPE html><html><body><div style="padding:20px;color:#f44336;">Error loading PageMain: ${error}</div></body></html>`;
		}
	}

	private generateNonce(): string {
		let text = '';
		const possible = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
		for (let i = 0; i < 32; i++) text += possible.charAt(Math.floor(Math.random() * possible.length));
		return text;
	}

	public refresh(): void {
		this.sendConnectionUpdate();
		this.sendTreeUpdate();
	}

	public dispose(): void {
		this.disposables.forEach((d) => d.dispose());
		this.disposables = [];
	}
}
