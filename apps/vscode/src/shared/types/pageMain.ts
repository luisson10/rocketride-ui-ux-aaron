// =============================================================================
// MIT License
// Copyright (c) 2026 Aparavi Software AG
// =============================================================================

/**
 * Shared message contract for the unified RocketRide sidebar (PageMain).
 *
 * - Tree nodes are serialized as a FLAT list with `parentId` links.
 * - The webview reconstructs the hierarchy at render time.
 * - A single `treeUpdate` replaces the current tree — no incremental diffing.
 */

export type PipelineNodeKind = 'file' | 'source' | 'errorsFolder' | 'warningsFolder' | 'errorLine' | 'warningLine' | 'otherRoot' | 'unknownTask';

export interface PipelineTreeNode {
	/** Stable id unique within the tree. */
	id: string;
	/** Parent node id, or null if top-level. */
	parentId: string | null;
	/** Discriminator for icon / action rendering. */
	kind: PipelineNodeKind;
	/** Display label. */
	label: string;
	/** Optional secondary text (path, count, etc.). */
	description?: string;
	/** True if the node has children (collapsible). */
	collapsible: boolean;

	// Kind-specific data
	/** Workspace-relative filesystem path for file / source nodes. */
	filePath?: string;
	/** Backing project id (GUID from the pipeline file). */
	projectId?: string;
	/** Source component id (for source / errors / warnings / lines). */
	sourceId?: string;
	/** True if any source in this file is currently running. */
	isRunning?: boolean;
	/** True if the .pipe file parses cleanly. */
	isValid?: boolean;
	/** Error count (for file, source). */
	errorCount?: number;
	/** Warning count (for file, source). */
	warningCount?: number;
	/** File mtime in ms (for sort-by-modified). */
	modifiedAt?: number;
	/** Target file path for clickable error/warning lines. */
	targetFilePath?: string;
	/** Target line number for clickable error/warning lines. */
	targetLine?: number;
}

// -----------------------------------------------------------------------------
// Connection / status
// -----------------------------------------------------------------------------

export interface PageMainConnectionInfo {
	state: string;
	connectionMode: string;
	hostUrl: string;
	hasApiKey: boolean;
	engineInfo?: { version: string | null; publishedAt: string | null };
}

// -----------------------------------------------------------------------------
// Message types
// -----------------------------------------------------------------------------

export type PageMainIncomingMessage = { type: 'treeUpdate'; nodes: PipelineTreeNode[] } | { type: 'connectionUpdate'; data: PageMainConnectionInfo };

export type PageMainOutgoingMessage = { type: 'ready' } | { type: 'newPipeline' } | { type: 'openMonitor' } | { type: 'openDeployments' } | { type: 'openSettings' } | { type: 'openDocs' } | { type: 'refreshPipelines' } | { type: 'openFile'; filePath: string } | { type: 'openStatus'; filePath: string; projectId: string; sourceId: string; displayName: string } | { type: 'runPipeline'; filePath: string; sourceId: string } | { type: 'stopPipeline'; filePath: string; sourceId: string } | { type: 'openErrorLine'; targetFilePath: string; targetLine?: number } | { type: 'connect' } | { type: 'disconnect' };
