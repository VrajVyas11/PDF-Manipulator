import {
    useCallback,
    useState,
    useEffect,
    useMemo,
    useRef,
} from 'react';

import {
    ScrollStrategy,
    useScrollCapability,
} from '@embedpdf/plugin-scroll/react';

import { usePan } from '@embedpdf/plugin-pan/react';

import { useZoom, ZoomMode } from '@embedpdf/plugin-zoom/react';
import { useRotate } from
    '@embedpdf/plugin-rotate/react';
import { usePrintCapability } from
    '@embedpdf/plugin-print/react';
import { SpreadMode, useSpread } from '@embedpdf/plugin-spread/react';
import {
    useAnnotationCapability,
} from '@embedpdf/plugin-annotation/react';
import { useHistoryCapability } from
    '@embedpdf/plugin-history/react';
import { useCaptureCapability } from '@embedpdf/plugin-capture/react'
import { track } from '@/lib/track'
import { useRedactionCapability } from '@embedpdf/plugin-redaction/react'
import { useExportCapability } from '@embedpdf/plugin-export/react'
import {
    ArrowLeftRight,
    ArrowUpDown,
    ArrowUpRight,
    Book,
    BookOpen,
    Camera,
    Circle,
    Download,
    FileCog,
    Hand,
    Highlighter,
    Image as ImageIcon,
    Maximize,
    Maximize2,
    Menu as MenuIcon,
    MousePointer,
    MoveRight,
    Pencil,
    Pentagon,
    Printer,
    Redo,
    RotateCcw,
    RotateCw,
    Shapes,
    Square,
    SquareDashedMousePointer,
    Strikethrough,
    TextCursorInput,
    Tickets,
    Trash2,
    Type,
    Underline,
    Undo,
    Waves,
    Waypoints,
    X,
    ZoomIn,
    ZoomOut,
} from 'lucide-react';
import { Button as KitButton } from '@/components/Core/Kit';
import Button from './ui/Button';
import Menu, { MenuHeading, MenuItem } from './ui/Menu';

const ZOOM_LEVELS = [0.25, 0.5, 1, 2, 4];

const TOOL_GROUPS = [
    {
        label: 'Mark text',
        icon: Highlighter,
        tone: 'amber',
        tools: [
            { mode: 'highlight', icon: Highlighter, label: 'Highlight' },
            { mode: 'underline', icon: Underline, label: 'Underline' },
            { mode: 'strikeout', icon: Strikethrough, label: 'Strikethrough' },
            { mode: 'squiggly', icon: Waves, label: 'Squiggly' },
        ],
    },
    {
        label: 'Draw',
        icon: Pencil,
        tone: 'emerald',
        tools: [
            { mode: 'ink', icon: Pencil, label: 'Pencil' },
            { mode: 'inkHighlighter', icon: Highlighter, label: 'Highlighter' },
        ],
    },
    {
        label: 'Shapes',
        icon: Shapes,
        tools: [
            { mode: 'circle', icon: Circle, label: 'Circle' },
            { mode: 'square', icon: Square, label: 'Rectangle' },
            { mode: 'polygon', icon: Pentagon, label: 'Polygon' },
        ],
    },
    {
        label: 'Lines',
        icon: ArrowUpRight,
        tone: 'red',
        tools: [
            { mode: 'line', icon: MoveRight, label: 'Line' },
            { mode: 'lineArrow', icon: ArrowUpRight, label: 'Arrow' },
            { mode: 'polyline', icon: Waypoints, label: 'Connected lines' },
        ],
    },
    {
        label: 'Redact',
        icon: Tickets,
        tone: 'lime',
        tools: [
            { mode: 'redactText', icon: TextCursorInput, label: 'Redact text' },
            { mode: 'redactSelection', icon: SquareDashedMousePointer, label: 'Redact an area' },
        ],
    },
];

/** On phones the zoom buttons and Print move into the menus, so the first toolbar stays on one row. */
const PhoneZoomIcon = (props) => <ZoomIn {...props} className="sm:hidden" />;

const Divider = () => <div className="mx-1 hidden h-6 w-px shrink-0 bg-[#7a92ec]/30 xl:block" />;

const CapturedImage = ({ url, onClose }) => (
    <div role="dialog" aria-label="Captured image" className="absolute inset-0 z-50 flex flex-col gap-4 bg-black p-4 md:p-6">
        <div className="flex items-center justify-between gap-3">
            <h2 className="flex items-center gap-3 font-display text-lg font-semibold tracking-[-0.02em]">
                <Camera strokeWidth={2.2} size={20} aria-hidden />
                Captured image
            </h2>
            <div className="flex items-center gap-2">
                <a
                    href={url}
                    download="captured-image.png"
                    className="flex h-10 items-center gap-2 rounded-xl px-4 text-sm font-semibold g4 text-p4 shadow-[inset_0_1px_0_rgba(196,203,245,0.22)] hover:brightness-125 focus-visible:outline focus-visible:outline-2 focus-visible:outline-p1"
                >
                    <Download strokeWidth={2.2} size={16} aria-hidden />
                    Download
                </a>
                <Button icon={X} label="Close" onClick={onClose} />
            </div>
        </div>
        <div className="flex min-h-0 flex-1 items-center justify-center">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={url} alt="Captured PDF area" className="max-h-full max-w-full bg-white object-contain" />
        </div>
    </div>
);

const MainToolbar = ({
    annotationMode,
    scrollLayout,
    setScrollLayout,
    setAnnotationMode,
    annotationApiRef,
    setSelectedAnnotation,
    hasSelection,
    exportRef,
    openPanel,
    onMenu,
}) => {
    const { provides: zoomApi, state: zoomState } = useZoom();
    const { provides: rotateApi } = useRotate();
    const { provides: printApi } = usePrintCapability();
    const { provides: exportApi } = useExportCapability();
    const { provides: scrollApi } = useScrollCapability();
    const { provides: panApi } = usePan();
    const { provides: annotationApi } = useAnnotationCapability();
    const { provides: historyApi } = useHistoryCapability();
    const { provides: redactApi } = useRedactionCapability();
    const { provides: spread } = useSpread();
    const [canUndo, setCanUndo] = useState(false);
    const [canRedo, setCanRedo] = useState(false);
    const { provides: capture } = useCaptureCapability();
    const [imageUrl, setImageUrl] = useState(null);

    // Zoom-specific state and handlers
    const [zoomInputValue, setZoomInputValue] = useState('');
    const [pageMode, setPageMode] = useState('single');
    const zoom = zoomState?.currentZoomLevel ?? 1;
    const zoomPercentage = Math.round(zoom * 100);

    useEffect(() => {
        setZoomInputValue(zoomPercentage.toString());
    }, [zoomPercentage]);

    const handleZoomInputChange = (e) => {
        const value = e.target.value.replace(/[^0-9]/g, ''); // Only allow numbers
        setZoomInputValue(value);
    };

    const handleZoomSubmit = (e) => {
        e.preventDefault();
        const parsedValue = parseFloat(zoomInputValue) / 100;
        if (!isNaN(parsedValue) && parsedValue > 0) {
            zoomApi?.requestZoom(parsedValue);
        }
    };

    useEffect(() => {
        scrollApi?.setScrollStrategy(scrollLayout);
    }, [scrollApi, scrollLayout]);

    // The file has a mark once it is saved.
    const whenSaved = useCallback((run) => (annotationApi ? annotationApi.commit().wait(run, run) : run()), [annotationApi]);
    const download = useCallback(() => whenSaved(() => {
        exportApi?.download();
        track('file_saved');
    }), [whenSaved, exportApi]);

    // The Download button above the annotator is outside of the PDF's context.
    useEffect(() => {
        exportRef.current = { download };
    }, [download, exportRef]);

    useEffect(() => {
        if (annotationApi) {
            annotationApiRef.current = annotationApi;
        }
    }, [annotationApi, annotationApiRef]);

    // selection listener
    const selectedUid = useRef(null);
    useEffect(() => {
        if (!annotationApi) return;
        const unsub = annotationApi.onStateChange?.((state) => {
            if (state?.selectedUid) {
                const sel = annotationApi.getSelectedAnnotation?.();
                setSelectedAnnotation(sel);
                if (state.selectedUid !== selectedUid.current) openPanel('styles');
            } else {
                setSelectedAnnotation(null);
            }
            selectedUid.current = state?.selectedUid;
        });
        return () => {
            try { if (unsub) unsub(); } catch { }
        };
    }, [annotationApi, setSelectedAnnotation, openPanel]);

    // Undo/redo state management
    useEffect(() => {
        const checkUndoRedo = async () => {
            if (historyApi) {
                try {
                    const undoState = typeof historyApi.canUndo === 'function'
                        ? await historyApi.canUndo()
                        : historyApi.canUndo;
                    const redoState = typeof historyApi.canRedo === 'function'
                        ? await historyApi.canRedo()
                        : historyApi.canRedo;

                    setCanUndo(!!undoState);
                    setCanRedo(!!redoState);
                } catch {
                    setCanUndo(false);
                    setCanRedo(false);
                }
            } else {
                setCanUndo(false);
                setCanRedo(false);
            }
        };

        checkUndoRedo();
        const interval = setInterval(checkUndoRedo, 100);
        return () => clearInterval(interval);
    }, [historyApi]);

    useEffect(() => {
        if (!capture) return;

        const unsubscribe = capture.onCaptureArea((result) => {
            const newUrl = URL.createObjectURL(result.blob);
            setImageUrl(newUrl);
        });

        return () => {
            unsubscribe();
            if (imageUrl) URL.revokeObjectURL(imageUrl);
        };
    }, [capture, imageUrl]);


    const modeMap = useMemo(() => ({
        highlight: 'highlight',
        underline: 'underline',
        strikeout: 'strikeout',
        squiggly: 'squiggly',
        ink: 'ink',
        inkHighlighter: 'inkHighlighter',
        circle: 'circle',
        square: 'square',
        line: 'line',
        lineArrow: 'lineArrow',
        polygon: 'polygon',
        polyline: 'polyline',
        freeText: 'freeText',
        stamp: 'stamp',
        capture: 'capture',
        pan: null,
        select: null,
    }), []);

    useEffect(() => {
        if (annotationMode === 'pan') {
            panApi?.enablePan?.();
            annotationApi?.setActiveTool?.(null);
            openPanel('thumbnails', false);
        } else {
            panApi?.disablePan?.();
            if (annotationMode === 'select') {
                annotationApi?.setActiveTool?.(null);
            } else {
                const toolId = modeMap[annotationMode];
                if (toolId) {
                    annotationApi?.setActiveTool?.(toolId);
                    openPanel('styles');
                }
            }
        }
    }, [annotationMode, panApi, annotationApi, openPanel, modeMap]);

    useEffect(() => {
        if (annotationMode === 'redactText') {
            redactApi?.toggleRedactSelection()
        }
        else if (annotationMode === 'redactSelection') {
            redactApi?.toggleMarqueeRedact()
        }
    }, [annotationMode, redactApi]);

    //for imagge Capture toggle call as it was bugging out inline 
    useEffect(() => {
        if (annotationMode == 'capture') {
            capture.toggleMarqueeCapture()
        }
    }, [capture, annotationMode])

    const handleDeleteSelected = async () => {
        try {
            const api = annotationApiRef.current || annotationApi;
            const sel = api?.getSelectedAnnotation?.();
            if (!sel) return;
            const obj = sel.object ?? sel;
            const pageIndex = obj.pageIndex ?? sel.pageIndex;
            const id = obj.id ?? sel.id;
            if (api && pageIndex != null && id != null) {
                await api.deleteAnnotation?.(pageIndex, id);
            }
        } catch (e) {
            console.warn('Delete failed', e);
        }
    };

    const handleUndo = async () => {
        try {
            if (historyApi?.undo) {
                await historyApi.undo();
            }
        } catch (e) {
            console.warn('Undo failed', e);
        }
    };
    const handleRedo = async () => {
        try {
            if (historyApi?.redo) {
                await historyApi.redo();
            }
        } catch (e) {
            console.warn('Redo failed', e);
        }
    };

    const handlePageMode = (mode) => {
        setPageMode(mode);
        spread.setSpreadMode(mode === 'double' ? SpreadMode.Odd : SpreadMode.None);
    };
    const sideways = scrollLayout === ScrollStrategy.Horizontal;

    const print = () => whenSaved(() => printApi?.print());

    return (
        <div className="flex select-none flex-col items-center [&_input]:select-text">
            {imageUrl && (
                <CapturedImage
                    url={imageUrl}
                    onClose={() => {
                        setImageUrl(null);
                        setAnnotationMode('select');
                    }}
                />
            )}
            <div role="toolbar" aria-label="View and file" className="relative z-40 flex w-full flex-wrap items-center justify-center gap-1 bg-[#04060f] px-1.5 pt-2 max-sm:gap-0 sm:gap-1.5 sm:px-3 xl:gap-1">
                <Button icon={MenuIcon} label="Pages, styles and search" className="text-p5 sm:hidden" onClick={onMenu} />
                <Menu icon={FileCog} label="Layout and rotation" className="max-sm:gap-0.5 max-sm:px-1">
                    <MenuHeading>Rotate</MenuHeading>
                    <MenuItem icon={RotateCw} onClick={() => rotateApi?.rotateForward()}>Rotate right</MenuItem>
                    <MenuItem icon={RotateCcw} onClick={() => rotateApi?.rotateBackward()}>Rotate left</MenuItem>
                    <MenuHeading>Scroll</MenuHeading>
                    <MenuItem icon={ArrowUpDown} active={!sideways} onClick={() => setScrollLayout(ScrollStrategy.Vertical)}>Scroll down</MenuItem>
                    <MenuItem icon={ArrowLeftRight} active={sideways} onClick={() => setScrollLayout(ScrollStrategy.Horizontal)}>Scroll sideways</MenuItem>
                    <MenuHeading>Pages</MenuHeading>
                    <MenuItem icon={BookOpen} active={pageMode === 'single'} disabled={sideways} onClick={() => handlePageMode('single')}>One page</MenuItem>
                    <MenuItem icon={Book} active={pageMode === 'double'} disabled={sideways} onClick={() => handlePageMode('double')}>Two pages</MenuItem>
                    <div className="sm:hidden">
                        <MenuHeading>File</MenuHeading>
                        <MenuItem icon={Printer} onClick={print}>Print</MenuItem>
                    </div>
                </Menu>
                <Divider />

                <div className="flex shrink-0 items-center">
                    <Button icon={ZoomOut} label="Zoom out" className="max-sm:hidden" onClick={() => zoomApi?.zoomOut()} />
                    <form onSubmit={handleZoomSubmit} className="hidden items-center text-sm sm:flex">
                        <input
                            type="text"
                            inputMode="numeric"
                            className="h-8 w-9 bg-transparent text-right tabular-nums tracking-normal text-white focus:outline-none"
                            aria-label="Zoom in percent"
                            value={zoomInputValue}
                            onFocus={(e) => e.target.select()}
                            onChange={handleZoomInputChange}
                            onBlur={() => setZoomInputValue(zoomPercentage.toString())}
                        />
                        <span className="pl-0.5 text-p5/70">%</span>
                    </form>
                    <Menu icon={PhoneZoomIcon} label="Zoom options" className="min-w-8 max-sm:min-w-10 max-sm:gap-0.5 max-sm:px-1">
                        <div className="sm:hidden">
                            <MenuItem icon={ZoomIn} onClick={() => zoomApi?.zoomIn()}>Zoom in</MenuItem>
                            <MenuItem icon={ZoomOut} onClick={() => zoomApi?.zoomOut()}>Zoom out</MenuItem>
                        </div>
                        <MenuItem icon={Maximize2} onClick={() => zoomApi?.requestZoom(ZoomMode.FitPage)}>Fit page</MenuItem>
                        <MenuItem icon={Maximize} onClick={() => zoomApi?.requestZoom(ZoomMode.FitWidth)}>Fit width</MenuItem>
                        <MenuHeading>Zoom</MenuHeading>
                        {ZOOM_LEVELS.map((level) => (
                            <MenuItem key={level} icon={ZoomIn} active={Math.abs(zoom - level) < 0.01} onClick={() => zoomApi?.requestZoom(level)}>
                                {level * 100}%
                            </MenuItem>
                        ))}
                    </Menu>
                    <Button icon={ZoomIn} label="Zoom in" className="max-sm:hidden" onClick={() => zoomApi?.zoomIn()} />
                </div>
                <Divider />

                <Button icon={MousePointer} label="Select" active={annotationMode === 'select'} onClick={() => setAnnotationMode('select')} />
                <Button icon={Hand} label="Move the page" active={annotationMode === 'pan'} onClick={() => setAnnotationMode('pan')} />
                <Divider />

                <Button
                    icon={Trash2}
                    label="Delete selected"
                    disabled={!hasSelection}
                    onClick={handleDeleteSelected}
                    className="enabled:text-red-300 enabled:hover:bg-red-300/15 enabled:hover:text-red-200"
                />
                <Button icon={Printer} label="Print" className="max-sm:hidden" onClick={print} />
                <KitButton size="sm" icon="/images/ButtonUtils/download.svg" title="Download PDF" aria-label="Download PDF" className="max-lg:hidden" onClick={download}>
                    <span className="max-xl:hidden">Download</span>
                </KitButton>
                <Divider />

                <Button icon={Undo} label="Undo" disabled={!canUndo} onClick={handleUndo} />
                <Button icon={Redo} label="Redo" disabled={!canRedo} onClick={handleRedo} />
            </div>

            <div role="toolbar" aria-label="Annotation tools" className="relative z-30 flex w-full flex-wrap items-center justify-center gap-px border-b border-[#7a92ec]/30 bg-[#04060f] px-0.5 py-2 sm:gap-1.5 sm:px-3 xl:gap-1.5">
                {TOOL_GROUPS.map(({ label, icon, tone, tools }) => (
                    <Menu key={label} icon={icon} label={label} tone={tone} active={tools.some(({ mode }) => mode === annotationMode)} className="max-sm:gap-0.5 max-sm:px-1 xl:px-3">
                        {tools.map((tool) => (
                            <MenuItem key={tool.mode} icon={tool.icon} active={annotationMode === tool.mode} onClick={() => setAnnotationMode(tool.mode)}>
                                {tool.label}
                            </MenuItem>
                        ))}
                    </Menu>
                ))}
                <Divider />

                <Button icon={Type} label="Add text" active={annotationMode === 'freeText'} onClick={() => setAnnotationMode('freeText')} />
                <Button icon={ImageIcon} label="Add image" active={annotationMode === 'stamp'} onClick={() => setAnnotationMode('stamp')} />
                {annotationMode === 'capture' ? (
                    <Button icon={X} label="Cancel" active onClick={() => setAnnotationMode('select')} />
                ) : (
                    <Button icon={Camera} label="Save an area as an image" onClick={() => setAnnotationMode('capture')} />
                )}
            </div>
        </div>
    );
};

export default MainToolbar;
