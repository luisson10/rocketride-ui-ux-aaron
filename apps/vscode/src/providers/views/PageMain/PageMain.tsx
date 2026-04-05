// =============================================================================
// MIT License
// Copyright (c) 2026 Aparavi Software AG
// =============================================================================

/**
 * PageMain — unified RocketRide sidebar (React).
 *
 * Renders: top actions (New / Monitor / Deployments) → Pipelines section
 * with search / refresh / sort → tree → footer (Settings / Docs / status).
 *
 * State lives in this component; the extension host pushes tree +
 * connection snapshots via postMessage, and the component invokes
 * commands by sending outgoing messages.
 */

import React, { useCallback, useMemo, useRef, useState, useEffect } from 'react';
import { useMessaging } from '../../../shared/util/useMessaging';
import { BxPlusSquareOutline, BxBrowserActivity, BxPackage, BxSearch, BxRefresh, BxMenuFilter, BxCog, BxBookOpen, BxInfoCircle, BxPowerOff, BxChevronRight, BxChevronDown, BxFile, BxPlay, BxStop, BxErrorCircle, BxX } from 'shared';
import type { PipelineTreeNode, PageMainConnectionInfo, PageMainIncomingMessage, PageMainOutgoingMessage } from '../../../shared/types/pageMain';

import '../../styles/vscode.css';
import './styles.css';

type SortMode = 'name' | 'modified' | 'running';

const TRANSITIONAL_STATES = new Set(['connecting', 'downloading-engine', 'starting-engine', 'stopping-engine']);

export const PageMain: React.FC = () => {
	// --- Incoming state --------------------------------------------------
	const [nodes, setNodes] = useState<PipelineTreeNode[]>([]);
	const [connection, setConnection] = useState<PageMainConnectionInfo | null>(null);

	// --- Local UI state --------------------------------------------------
	const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
	const [searching, setSearching] = useState(false);
	const [searchText, setSearchText] = useState('');
	const [sortMode, setSortMode] = useState<SortMode>('name');
	const [sortMenuOpen, setSortMenuOpen] = useState(false);
	const [infoOpen, setInfoOpen] = useState(false);
	const searchInputRef = useRef<HTMLInputElement>(null);

	// --- Messaging --------------------------------------------------------
	const { sendMessage } = useMessaging<PageMainOutgoingMessage, PageMainIncomingMessage>({
		onMessage: (msg) => {
			if (msg.type === 'treeUpdate') setNodes(msg.nodes);
			else if (msg.type === 'connectionUpdate') setConnection(msg.data);
		},
	});

	// Focus the search input when it opens
	useEffect(() => {
		if (searching) searchInputRef.current?.focus();
	}, [searching]);

	// --- Tree helpers -----------------------------------------------------
	const toggleExpanded = useCallback((id: string) => {
		setExpanded((prev) => {
			const next = new Set(prev);
			if (next.has(id)) next.delete(id);
			else next.add(id);
			return next;
		});
	}, []);

	// Sort top-level (file) nodes
	const sortedTopLevel = useMemo(() => {
		const topLevel = nodes.filter((n) => n.parentId === null);
		const sorted = [...topLevel];
		if (sortMode === 'name') {
			sorted.sort((a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: 'base' }));
		} else if (sortMode === 'modified') {
			sorted.sort((a, b) => (b.modifiedAt ?? 0) - (a.modifiedAt ?? 0));
		} else if (sortMode === 'running') {
			sorted.sort((a, b) => {
				const ar = a.isRunning ? 0 : 1;
				const br = b.isRunning ? 0 : 1;
				if (ar !== br) return ar - br;
				return a.label.localeCompare(b.label, undefined, { sensitivity: 'base' });
			});
		}
		return sorted;
	}, [nodes, sortMode]);

	// Children lookup (parentId → children[])
	const childrenByParent = useMemo(() => {
		const map = new Map<string, PipelineTreeNode[]>();
		for (const n of nodes) {
			if (n.parentId) {
				const arr = map.get(n.parentId) ?? [];
				arr.push(n);
				map.set(n.parentId, arr);
			}
		}
		return map;
	}, [nodes]);

	// Filter by search text. A node is kept if it matches OR any descendant matches.
	const visibleIds = useMemo(() => {
		if (!searching || !searchText.trim()) return null; // null = show all
		const q = searchText.trim().toLowerCase();
		const keep = new Set<string>();
		// Walk bottom-up: for each node, if it matches, mark it + all ancestors.
		const byId = new Map(nodes.map((n) => [n.id, n] as const));
		for (const n of nodes) {
			if (n.label.toLowerCase().includes(q)) {
				let cur: PipelineTreeNode | undefined = n;
				while (cur) {
					keep.add(cur.id);
					cur = cur.parentId ? byId.get(cur.parentId) : undefined;
				}
			}
		}
		return keep;
	}, [nodes, searching, searchText]);

	// --- Actions ----------------------------------------------------------
	const onRunSource = useCallback(
		(node: PipelineTreeNode) => {
			if (!node.filePath || !node.sourceId) return;
			sendMessage({ type: 'runPipeline', filePath: node.filePath, sourceId: node.sourceId });
		},
		[sendMessage]
	);
	const onStopSource = useCallback(
		(node: PipelineTreeNode) => {
			if (!node.filePath || !node.sourceId) return;
			sendMessage({ type: 'stopPipeline', filePath: node.filePath, sourceId: node.sourceId });
		},
		[sendMessage]
	);

	const onTreeRowClick = useCallback(
		(node: PipelineTreeNode) => {
			if (node.collapsible) {
				toggleExpanded(node.id);
				return;
			}
			if (node.kind === 'file' && node.filePath) {
				sendMessage({ type: 'openFile', filePath: node.filePath });
			} else if (node.kind === 'source' && node.filePath && node.projectId && node.sourceId) {
				sendMessage({
					type: 'openStatus',
					filePath: node.filePath,
					projectId: node.projectId,
					sourceId: node.sourceId,
					displayName: node.label,
				});
			} else if ((node.kind === 'errorLine' || node.kind === 'warningLine') && node.targetFilePath) {
				sendMessage({ type: 'openErrorLine', targetFilePath: node.targetFilePath, targetLine: node.targetLine });
			}
		},
		[sendMessage, toggleExpanded]
	);

	// --- Render helpers ---------------------------------------------------
	const renderIcon = (node: PipelineTreeNode) => {
		if (node.kind === 'file') return <BxFile />;
		if (node.kind === 'source') return <BxFile />;
		if (node.kind === 'errorsFolder') return <BxErrorCircle />;
		if (node.kind === 'warningsFolder') return <BxErrorCircle />;
		if (node.kind === 'errorLine') return <BxX />;
		if (node.kind === 'warningLine') return <BxX />;
		if (node.kind === 'otherRoot') return <BxFile />;
		if (node.kind === 'unknownTask') return <BxPlay />;
		return null;
	};

	const renderTreeNode = (node: PipelineTreeNode, depth: number): React.ReactNode => {
		if (visibleIds && !visibleIds.has(node.id)) return null;
		const isExpanded = expanded.has(node.id);
		const children = childrenByParent.get(node.id) ?? [];
		const iconColorClass = node.kind === 'errorsFolder' || node.kind === 'errorLine' ? 'page-main__tree-icon--error' : node.kind === 'warningsFolder' || node.kind === 'warningLine' ? 'page-main__tree-icon--warning' : node.isRunning ? 'page-main__tree-icon--running' : '';

		const showPlay = node.kind === 'source' && !node.isRunning;
		const showStop = (node.kind === 'source' || node.kind === 'unknownTask') && node.isRunning;

		return (
			<React.Fragment key={node.id}>
				<div className="page-main__tree-row" style={{ paddingLeft: `${depth * 12 + 2}px` }} onClick={() => onTreeRowClick(node)} role="treeitem" aria-expanded={node.collapsible ? isExpanded : undefined}>
					<span className={`page-main__tree-chevron ${node.collapsible ? '' : 'is-hidden'}`}>{node.collapsible && (isExpanded ? <BxChevronDown /> : <BxChevronRight />)}</span>
					<span className={`page-main__tree-icon ${iconColorClass}`}>{renderIcon(node)}</span>
					<span className="page-main__tree-label" title={node.label}>
						{node.label}
					</span>
					{node.description && <span className="page-main__tree-description">{node.description}</span>}
					{(showPlay || showStop) && (
						<span className="page-main__tree-actions">
							{showPlay && (
								<button
									className="page-main__tree-action-btn"
									title="Run pipeline"
									onClick={(e) => {
										e.stopPropagation();
										onRunSource(node);
									}}
								>
									<BxPlay />
								</button>
							)}
							{showStop && (
								<button
									className="page-main__tree-action-btn"
									title="Stop pipeline"
									onClick={(e) => {
										e.stopPropagation();
										onStopSource(node);
									}}
								>
									<BxStop />
								</button>
							)}
						</span>
					)}
				</div>
				{isExpanded && children.map((child) => renderTreeNode(child, depth + 1))}
			</React.Fragment>
		);
	};

	// --- Derived status ---------------------------------------------------
	const state = connection?.state ?? 'disconnected';
	const isConnected = state === 'connected';
	const isTransitional = TRANSITIONAL_STATES.has(state);
	const statusLabel = isConnected ? 'Connected' : isTransitional ? 'Connecting…' : 'Disconnected';
	const statusDotClass = isConnected ? '' : isTransitional ? 'is-transitional' : 'is-disconnected';

	// --- Render -----------------------------------------------------------
	return (
		<div className="page-main">
			<div className="page-main__title">ROCKETRIDE</div>

			{/* Top actions */}
			<div>
				<button className="page-main__action-row" onClick={() => sendMessage({ type: 'newPipeline' })}>
					<BxPlusSquareOutline />
					<span>New pipeline</span>
				</button>
				<button className="page-main__action-row" onClick={() => sendMessage({ type: 'openMonitor' })}>
					<BxBrowserActivity />
					<span>Monitor</span>
				</button>
				<button className="page-main__action-row" onClick={() => sendMessage({ type: 'openDeployments' })}>
					<BxPackage />
					<span>Deployments</span>
				</button>
			</div>

			{/* Pipelines section */}
			<div className="page-main__pipelines-section">
				{searching ? (
					<div className="page-main__search">
						<BxSearch />
						<input
							ref={searchInputRef}
							type="text"
							placeholder="Search pipelines…"
							value={searchText}
							onChange={(e) => setSearchText(e.target.value)}
							onBlur={() => {
								if (!searchText) setSearching(false);
							}}
							onKeyDown={(e) => {
								if (e.key === 'Escape') {
									setSearchText('');
									setSearching(false);
								}
							}}
						/>
					</div>
				) : (
					<div className="page-main__section-header">
						<span className="page-main__section-title">Pipelines</span>
						<button className="page-main__icon-btn" title="Search" onClick={() => setSearching(true)}>
							<BxSearch />
						</button>
						<button className="page-main__icon-btn" title="Refresh" onClick={() => sendMessage({ type: 'refreshPipelines' })}>
							<BxRefresh />
						</button>
						<div style={{ position: 'relative' }}>
							<button className="page-main__icon-btn" title="Sort" onClick={() => setSortMenuOpen((v) => !v)}>
								<BxMenuFilter />
							</button>
							{sortMenuOpen && (
								<>
									<div className="page-main__popup-backdrop" onClick={() => setSortMenuOpen(false)} />
									<div className="page-main__popup" style={{ bottom: 'auto', top: '24px', right: '0', minWidth: '140px' }}>
										{(['name', 'modified', 'running'] as const).map((mode) => (
											<div
												key={mode}
												className="page-main__action-row"
												onClick={() => {
													setSortMode(mode);
													setSortMenuOpen(false);
												}}
												style={{ padding: '4px 6px', fontSize: '11px' }}
											>
												<span style={{ width: '12px', display: 'inline-block' }}>{sortMode === mode ? '✓' : ''}</span>
												<span>{mode === 'name' ? 'Name (A–Z)' : mode === 'modified' ? 'Date modified' : 'Running first'}</span>
											</div>
										))}
									</div>
								</>
							)}
						</div>
					</div>
				)}

				{/* Tree */}
				<div className="page-main__tree">{sortedTopLevel.length === 0 ? <div className="page-main__tree-empty">No pipeline files in this workspace.</div> : sortedTopLevel.map((n) => renderTreeNode(n, 0))}</div>
			</div>

			{/* Footer — stuck to bottom via margin-top: auto */}
			<div className="page-main__footer">
				<button className="page-main__action-row" onClick={() => sendMessage({ type: 'openSettings' })}>
					<BxCog />
					<span>Settings</span>
				</button>
				<button className="page-main__action-row" onClick={() => sendMessage({ type: 'openDocs' })}>
					<BxBookOpen />
					<span>Documentation</span>
				</button>
				<div className="page-main__status-row">
					<div className="page-main__status-indicator">
						<span className={`page-main__status-dot ${statusDotClass}`} />
						<span>{statusLabel}</span>
					</div>
					<div className="page-main__status-actions">
						<button className="page-main__icon-btn" title={isConnected ? 'Disconnect' : 'Connect'} onClick={() => sendMessage({ type: isConnected ? 'disconnect' : 'connect' })}>
							<BxPowerOff />
						</button>
						<div style={{ position: 'relative' }}>
							<button className="page-main__icon-btn" title="Server info" onClick={() => setInfoOpen((v) => !v)}>
								<BxInfoCircle />
							</button>
							{infoOpen && (
								<>
									<div className="page-main__popup-backdrop" onClick={() => setInfoOpen(false)} />
									<div className="page-main__popup">
										<dl>
											<dt>Server</dt>
											<dd>{connection?.hostUrl || '—'}</dd>
											<dt>Mode</dt>
											<dd>{connection?.connectionMode || '—'}</dd>
											<dt>Engine</dt>
											<dd>{connection?.engineInfo?.version || '—'}</dd>
											<dt>Status</dt>
											<dd>{statusLabel}</dd>
										</dl>
									</div>
								</>
							)}
						</div>
					</div>
				</div>
			</div>
		</div>
	);
};
