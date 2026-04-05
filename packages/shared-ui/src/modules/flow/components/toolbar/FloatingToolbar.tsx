// =============================================================================
// MIT License
// Copyright (c) 2026 Aparavi Software AG Inc.
// =============================================================================

/**
 * FloatingToolbar — A draggable toolbar that floats over the canvas with
 * edge-snapping behaviour.
 *
 * **Freeform mode** (default): toolbar floats freely; position is stored as
 * an anchor edge + pixel offset (unchanged from previous implementation).
 *
 * **Snapped mode**: when the user releases the toolbar within `SNAP_THRESHOLD`
 * pixels of any canvas edge it docks to that edge, centred along it. Side
 * edges (left / right) switch the layout to vertical with the drag-handle
 * rotated to the top. Pulling the toolbar away from a snapped edge returns
 * it to freeform mode.
 *
 * During a drag, thin accent-coloured indicators light up at the nearest
 * edge to preview where the toolbar will snap on release.
 */

import { ReactElement, ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { Box, Paper } from '@mui/material';
import { DragIndicator } from '@mui/icons-material';

// =============================================================================
// Types
// =============================================================================

export type SnapEdge = 'top' | 'bottom' | 'left' | 'right';

export interface IToolbarPosition {
	anchorX: 'left' | 'right';
	offsetX: number;
	anchorY: 'top' | 'bottom';
	offsetY: number;
	/** When set the toolbar is docked to this edge and centred along it. */
	snapEdge?: SnapEdge | null;
}

// =============================================================================
// Constants
// =============================================================================

const SNAP_THRESHOLD = 30;

const DEFAULT_POSITION: IToolbarPosition = {
	anchorX: 'right',
	offsetX: 20,
	anchorY: 'top',
	offsetY: 20,
	snapEdge: null,
};

// =============================================================================
// Helpers
// =============================================================================

/** CSS positioning for a toolbar snapped & centred on `edge`. */
function getSnappedSx(edge: SnapEdge): Record<string, string | number> {
	switch (edge) {
		case 'top':
			return { left: '50%', top: 0, right: 'auto', bottom: 'auto', transform: 'translateX(-50%)' };
		case 'bottom':
			return { left: '50%', top: 'auto', right: 'auto', bottom: 0, transform: 'translateX(-50%)' };
		case 'left':
			return { left: 0, top: '50%', right: 'auto', bottom: 'auto', transform: 'translateY(-50%)' };
		case 'right':
			return { left: 'auto', top: '50%', right: 0, bottom: 'auto', transform: 'translateY(-50%)' };
	}
}

/** Border-radius that flattens the side flush against the snapped edge. */
function getSnappedBorderRadius(edge: SnapEdge): string {
	switch (edge) {
		case 'top':
			return '0 0 4px 4px';
		case 'bottom':
			return '4px 4px 0 0';
		case 'left':
			return '0 4px 4px 0';
		case 'right':
			return '4px 0 0 4px';
	}
}

// =============================================================================
// Snap indicator (edge highlight shown during drag)
// =============================================================================

function SnapIndicator({ edge, active }: { edge: SnapEdge; active: boolean }): ReactElement {
	const edgeStyles: Record<SnapEdge, Record<string, string | number>> = {
		top: { top: 0, left: 0, right: 0, height: '2px' },
		bottom: { bottom: 0, left: 0, right: 0, height: '2px' },
		left: { top: 0, left: 0, bottom: 0, width: '2px' },
		right: { top: 0, right: 0, bottom: 0, width: '2px' },
	};

	return (
		<Box
			sx={{
				position: 'absolute',
				...edgeStyles[edge],
				backgroundColor: 'var(--rr-accent)',
				opacity: active ? 0.7 : 0,
				transition: 'opacity 0.15s ease',
				pointerEvents: 'none',
				zIndex: 9,
				boxShadow: active ? '0 0 8px var(--rr-accent)' : 'none',
			}}
		/>
	);
}

// =============================================================================
// Props
// =============================================================================

interface IFloatingToolbarProps {
	children: ReactNode;
	position?: IToolbarPosition;
	onPositionChange?: (position: IToolbarPosition) => void;
}

// =============================================================================
// Component
// =============================================================================

export default function FloatingToolbar({ children, position = DEFAULT_POSITION, onPositionChange }: IFloatingToolbarProps): ReactElement {
	const toolbarRef = useRef<HTMLDivElement>(null);
	const [storedPos, setStoredPos] = useState<IToolbarPosition>(position);
	const [isDragging, setIsDragging] = useState(false);
	const [dragPixels, setDragPixels] = useState<{ left: number; top: number } | null>(null);
	const [hoveredSnapEdge, setHoveredSnapEdge] = useState<SnapEdge | null>(null);
	const [, setResizeTick] = useState(0);

	const dragStart = useRef({ mouseX: 0, mouseY: 0, left: 0, top: 0 });

	const snapEdge = storedPos.snapEdge ?? null;
	const isSnapped = !!snapEdge;
	const isVertical = snapEdge === 'left' || snapEdge === 'right';
	// During drag, keep orientation stable (based on pre-drag state)
	const showVertical = isVertical && !isDragging;

	// Sync with external position changes (e.g. preference loaded)
	useEffect(() => {
		setStoredPos(position);
	}, [position]);

	// Re-clamp on parent resize
	useEffect(() => {
		const parent = toolbarRef.current?.parentElement;
		if (!parent) return;

		const observer = new ResizeObserver(() => {
			setResizeTick((t) => t + 1);
		});
		observer.observe(parent);
		return () => observer.disconnect();
	}, []);

	// -------------------------------------------------------------------------
	// Position helpers
	// -------------------------------------------------------------------------

	/** Anchor+offset -> clamped pixel coords (freeform mode). */
	const getRenderedPosition = useCallback((): { left: number; top: number } => {
		const parent = toolbarRef.current?.parentElement;
		const toolbar = toolbarRef.current;
		if (!parent || !toolbar) return { left: 0, top: 0 };

		const parentRect = parent.getBoundingClientRect();
		const toolbarWidth = toolbar.offsetWidth;
		const toolbarHeight = toolbar.offsetHeight;

		let left = storedPos.anchorX === 'left' ? storedPos.offsetX : parentRect.width - toolbarWidth - storedPos.offsetX;
		let top = storedPos.anchorY === 'top' ? storedPos.offsetY : parentRect.height - toolbarHeight - storedPos.offsetY;

		left = Math.max(0, Math.min(left, parentRect.width - toolbarWidth));
		top = Math.max(0, Math.min(top, parentRect.height - toolbarHeight));

		return { left, top };
	}, [storedPos]);

	/** Read the toolbar's actual rendered pixel position from the DOM. */
	const getActualPixelPosition = useCallback((): { left: number; top: number } => {
		const parent = toolbarRef.current?.parentElement;
		const toolbar = toolbarRef.current;
		if (!parent || !toolbar) return { left: 0, top: 0 };

		const parentRect = parent.getBoundingClientRect();
		const toolbarRect = toolbar.getBoundingClientRect();

		return {
			left: toolbarRect.left - parentRect.left,
			top: toolbarRect.top - parentRect.top,
		};
	}, []);

	/** Pixel coords -> anchor-based position (closest edge wins per axis). */
	const pixelsToAnchor = useCallback((left: number, top: number): IToolbarPosition => {
		const parent = toolbarRef.current?.parentElement;
		const toolbar = toolbarRef.current;
		if (!parent || !toolbar) return DEFAULT_POSITION;

		const parentRect = parent.getBoundingClientRect();
		const toolbarWidth = toolbar.offsetWidth;
		const toolbarHeight = toolbar.offsetHeight;

		const distLeft = left;
		const distRight = parentRect.width - left - toolbarWidth;
		const distTop = top;
		const distBottom = parentRect.height - top - toolbarHeight;

		return {
			anchorX: distLeft <= distRight ? 'left' : 'right',
			offsetX: distLeft <= distRight ? distLeft : distRight,
			anchorY: distTop <= distBottom ? 'top' : 'bottom',
			offsetY: distTop <= distBottom ? distTop : distBottom,
		};
	}, []);

	/** Returns the closest edge if within SNAP_THRESHOLD, else null. */
	const detectSnapEdge = useCallback((left: number, top: number): SnapEdge | null => {
		const parent = toolbarRef.current?.parentElement;
		const toolbar = toolbarRef.current;
		if (!parent || !toolbar) return null;

		const parentRect = parent.getBoundingClientRect();
		const toolbarWidth = toolbar.offsetWidth;
		const toolbarHeight = toolbar.offsetHeight;

		const distances: [SnapEdge, number][] = [
			['top', top],
			['bottom', parentRect.height - top - toolbarHeight],
			['left', left],
			['right', parentRect.width - left - toolbarWidth],
		];

		distances.sort((a, b) => a[1] - b[1]);
		const [closestEdge, closestDist] = distances[0];
		return closestDist <= SNAP_THRESHOLD ? closestEdge : null;
	}, []);

	// -------------------------------------------------------------------------
	// Drag handlers
	// -------------------------------------------------------------------------

	const onMouseDown = useCallback(
		(e: React.MouseEvent) => {
			e.preventDefault();
			e.stopPropagation();

			// Use DOM position when snapped (CSS-centred), otherwise anchor-based
			const rendered = isSnapped ? getActualPixelPosition() : getRenderedPosition();

			dragStart.current = {
				mouseX: e.clientX,
				mouseY: e.clientY,
				left: rendered.left,
				top: rendered.top,
			};

			setDragPixels(rendered);
			setIsDragging(true);
		},
		[isSnapped, getActualPixelPosition, getRenderedPosition]
	);

	useEffect(() => {
		if (!isDragging) return;

		const onMouseMove = (e: MouseEvent) => {
			const parent = toolbarRef.current?.parentElement;
			const toolbar = toolbarRef.current;
			if (!parent || !toolbar) return;

			const parentRect = parent.getBoundingClientRect();

			const newLeft = dragStart.current.left + (e.clientX - dragStart.current.mouseX);
			const newTop = dragStart.current.top + (e.clientY - dragStart.current.mouseY);

			const clampedLeft = Math.max(0, Math.min(newLeft, parentRect.width - toolbar.offsetWidth));
			const clampedTop = Math.max(0, Math.min(newTop, parentRect.height - toolbar.offsetHeight));

			setDragPixels({ left: clampedLeft, top: clampedTop });
			setHoveredSnapEdge(detectSnapEdge(clampedLeft, clampedTop));
		};

		const endDrag = () => {
			setIsDragging(false);
			setHoveredSnapEdge(null);

			if (dragPixels) {
				const detectedSnap = detectSnapEdge(dragPixels.left, dragPixels.top);
				const newPos: IToolbarPosition = {
					...pixelsToAnchor(dragPixels.left, dragPixels.top),
					snapEdge: detectedSnap,
				};
				setStoredPos(newPos);
				onPositionChange?.(newPos);
			}

			setDragPixels(null);
		};

		window.addEventListener('mousemove', onMouseMove);
		window.addEventListener('mouseup', endDrag);
		document.addEventListener('mouseleave', endDrag);

		return () => {
			window.removeEventListener('mousemove', onMouseMove);
			window.removeEventListener('mouseup', endDrag);
			document.removeEventListener('mouseleave', endDrag);
		};
	}, [isDragging, dragPixels, detectSnapEdge, pixelsToAnchor, onPositionChange]);

	// -------------------------------------------------------------------------
	// Render
	// -------------------------------------------------------------------------

	// Position: pixel-based during drag, CSS-centred when snapped, anchor-based when freeform
	const positionSx =
		isDragging && dragPixels
			? { left: `${dragPixels.left}px`, top: `${dragPixels.top}px`, right: 'auto', bottom: 'auto', transform: 'none' }
			: isSnapped
				? getSnappedSx(snapEdge!)
				: (() => {
						const pos = getRenderedPosition();
						return { left: `${pos.left}px`, top: `${pos.top}px`, right: 'auto', bottom: 'auto', transform: 'none' };
					})();

	return (
		<>
			{/* Edge snap indicators — visible only while dragging */}
			{isDragging && (
				<>
					<SnapIndicator edge="top" active={hoveredSnapEdge === 'top'} />
					<SnapIndicator edge="bottom" active={hoveredSnapEdge === 'bottom'} />
					<SnapIndicator edge="left" active={hoveredSnapEdge === 'left'} />
					<SnapIndicator edge="right" active={hoveredSnapEdge === 'right'} />
				</>
			)}

			<Box
				ref={toolbarRef}
				className="nopan nodrag"
				sx={{
					position: 'absolute',
					...positionSx,
					zIndex: 10,
					userSelect: isDragging ? 'none' : 'auto',
				}}
			>
				<Paper
					elevation={2}
					sx={{
						display: 'flex',
						flexDirection: showVertical ? 'column' : 'row',
						alignItems: 'center',
						border: '1px solid var(--rr-border)',
						borderRadius: isSnapped && !isDragging ? getSnappedBorderRadius(snapEdge!) : '4px',
						backgroundColor: 'var(--rr-bg-widget)',
						overflow: 'hidden',
					}}
				>
					{/* Drag handle — rotates for vertical layout */}
					<Box
						onMouseDown={onMouseDown}
						sx={{
							display: 'flex',
							alignItems: 'center',
							cursor: isDragging ? 'grabbing' : 'grab',
							padding: showVertical ? '2px 4px' : '4px 2px',
							color: 'var(--rr-text-disabled)',
							'&:hover': { color: 'var(--rr-text-secondary)' },
						}}
					>
						<DragIndicator
							sx={{
								fontSize: '14px',
								transform: showVertical ? 'rotate(90deg)' : 'none',
							}}
						/>
					</Box>

					{/* Toolbar content */}
					<Box
						sx={{
							display: 'flex',
							flexDirection: showVertical ? 'column' : 'row',
							alignItems: 'center',
							gap: '4px',
							padding: showVertical ? '4px 4px 8px 4px' : '4px 8px 4px 4px',
						}}
					>
						{children}
					</Box>
				</Paper>
			</Box>
		</>
	);
}
