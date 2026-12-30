import {
	useState,
	useRef,
	useCallback,
	useMemo,
	useSyncExternalStore,
} from 'react';
import { createPluginRegistration } from '@embedpdf/core';
import { EmbedPDF } from '@embedpdf/core/react';
import { usePdfiumEngine } from '@embedpdf/engines/react';

// Core plugins
import { Viewport, ViewportPluginPackage } from
	'@embedpdf/plugin-viewport/react';
import {
	Scroller,
	ScrollPluginPackage,
	ScrollStrategy,
} from '@embedpdf/plugin-scroll/react';
import { LoaderPluginPackage } from '@embedpdf/plugin-loader/react';
import { RenderLayer, RenderPluginPackage } from
	'@embedpdf/plugin-render/react';
import { TilingLayer, TilingPluginPackage } from
	'@embedpdf/plugin-tiling/react';

// Interaction and selection
import {
	InteractionManagerPluginPackage,
	PagePointerProvider,
	GlobalPointerProvider,
} from '@embedpdf/plugin-interaction-manager/react';
import { SelectionLayer, SelectionPluginPackage } from
	'@embedpdf/plugin-selection/react';
import { PanPluginPackage } from '@embedpdf/plugin-pan/react';

// Features
import {
	ThumbnailPluginPackage,
} from '@embedpdf/plugin-thumbnail/react';
import { ZoomMode, ZoomPluginPackage } from '@embedpdf/plugin-zoom/react';
import { RotatePluginPackage, Rotate } from
	'@embedpdf/plugin-rotate/react';
import { PrintPluginPackage } from
	'@embedpdf/plugin-print/react';
import { SpreadPluginPackage } from '@embedpdf/plugin-spread/react';
import { SearchLayer, SearchPluginPackage } from
	'@embedpdf/plugin-search/react';
import {
	AnnotationLayer,
} from '@embedpdf/plugin-annotation/react';
import { HistoryPluginPackage } from
	'@embedpdf/plugin-history/react';
import { CapturePluginPackage, MarqueeCapture } from '@embedpdf/plugin-capture/react'
import { RedactionPluginPackage, RedactionLayer } from '@embedpdf/plugin-redaction/react'
import { ExportPluginPackage } from '@embedpdf/plugin-export/react'
// Lucide icons for toolbar
import {
	Search,
	Menu,
	Palette,
	Layers,
	Loader2,
} from 'lucide-react';

// Import models for types
import {
	PdfAnnotationSubtype,
} from '@embedpdf/models';
import { cn } from '@/lib/utils';
import { baseName } from '@/lib/pageFiles';
import { describePdfError } from '@/lib/pdfFile';
import { Button, Workspace, useNotify } from '@/components/Core/Kit';
import { useTakePdf } from './PDFAnnotatorComponents/FileUpload';
import MainToolbar from './PDFAnnotatorComponents/MainToolbar';
import { AnnotationPackage } from './PDFAnnotatorComponents/annotationPackage';
import LoadWatcher from './PDFAnnotatorComponents/LoadWatcher';
import PageControls from './PDFAnnotatorComponents/PageControls';
import ThumbnailsPanel from './PDFAnnotatorComponents/ThumbnailsPanel';
import StylesPanel from './PDFAnnotatorComponents/StylesPanel';
import RedactionMenu from './PDFAnnotatorComponents/RedactionMenu';
import FreeTextSidebar from './PDFAnnotatorComponents/Sidebars/FreeTextSidebar';
import LineSidebar from './PDFAnnotatorComponents/Sidebars/LineSidebar';
import TextMarkupSidebar from './PDFAnnotatorComponents/Sidebars/TextMarkupSidebar';
import SearchRenderer from './PDFAnnotatorComponents/SearchRenderer';
import ShapeSidebar from './PDFAnnotatorComponents/Sidebars/ShapeSidebar';
import StampSidebar from './PDFAnnotatorComponents/Sidebars/StampSidebar';

const TABS = [
	{ id: 'thumbnails', label: 'Pages', icon: Layers },
	{ id: 'styles', label: 'Styles', icon: Palette },
	{ id: 'search', label: 'Find text', icon: Search },
];
const ROUND = 'flex size-9 [@media(pointer:coarse)]:size-10 shrink-0 items-center justify-center rounded-xl text-p5 transition-colors duration-200 hover:bg-[#121b45] hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-p1';

// The library throws when a page shows by less than a pixel and so has no tiles. Those pages keep the tiles they had.
const TilingPackage = {
	...TilingPluginPackage,
	reducer: (state, action) => TilingPluginPackage.reducer(state, action.type === 'UPDATE_VISIBLE_TILES'
		? { ...action, payload: Object.fromEntries(Object.entries(action.payload).filter(([, tiles]) => tiles.length)) }
		: action),
};

const WIDE = '(min-width: 1280px)';
const watchWidth = (onChange) => {
	const query = window.matchMedia(WIDE);
	query.addEventListener('change', onChange);
	return () => query.removeEventListener('change', onChange);
};

/** `source` is the open PDF: { file, url }. */
const PDFAnnotator = ({ source, onFile, onClose }) => {
	const notify = useNotify();
	const wide = useSyncExternalStore(watchWidth, () => window.matchMedia(WIDE).matches, () => true);
	const takePdf = useTakePdf(onFile);
	// The panel is open from the start on wide screens. On small ones it lies over the page, so it only opens when asked.
	const [panelOpen, setPanelOpen] = useState(null);
	const showSidebar = panelOpen ?? wide;
	const [sidebarTab, setSidebarTab] = useState('thumbnails');
	const [annotationMode, setAnnotationMode] = useState('select');
	const [scrollLayout, setScrollLayout] = useState(ScrollStrategy.Vertical);
	const [selectedAnnotation, setSelectedAnnotation] = useState(null);
	const annotationApiRef = useRef(null);
	const exportRef = useRef(null);

	const openPanel = useCallback((tab, show = true) => {
		setSidebarTab(tab);
		if (show && window.matchMedia(WIDE).matches) setPanelOpen(true);
	}, []);
	const closeOnSmall = useCallback(() => {
		if (!window.matchMedia(WIDE).matches) setPanelOpen(false);
	}, []);

	// Another PDF starts with nothing selected.
	const [shown, setShown] = useState(source);
	if (shown !== source) {
		setShown(source);
		setAnnotationMode('select');
		setSelectedAnnotation(null);
	}

	const onLoadError = useCallback(async () => {
		const { file } = source;
		onClose();
		let reason;
		let cause;
		try {
			const { openPdf } = await import('@/lib/pdfjs');
			const { close } = await openPdf(new Uint8Array(await file.arrayBuffer()));
			close();
		} catch (error) {
			cause = error;
			reason = describePdfError(error);
		}
		notify.error(`“${file.name}” could not be opened.`, { note: reason ?? 'It may be damaged. Open it in a PDF reader to check, then try again.', cause });
	}, [source, notify, onClose]);

	// New plugins reload the PDF, so they only change with the file.
	const plugins = useMemo(
		() => [
			createPluginRegistration(LoaderPluginPackage, {
				loadingOptions: {
					type: 'url',
					pdfFile: {
						id: source?.url, // The engine keeps pages by id, so every file needs its own
						name: source?.file.name,
						url: source?.url,
					},
				},
			}),
			createPluginRegistration(ViewportPluginPackage),
			createPluginRegistration(RenderPluginPackage),
			createPluginRegistration(TilingPackage),
			createPluginRegistration(InteractionManagerPluginPackage),
			createPluginRegistration(SelectionPluginPackage),
			createPluginRegistration(HistoryPluginPackage),
			createPluginRegistration(PanPluginPackage),
			createPluginRegistration(ScrollPluginPackage),
			createPluginRegistration(ThumbnailPluginPackage, {
				width: 136,
				gap: 14,
				labelHeight: 34,
				paddingY: 16,
			}),
			createPluginRegistration(ZoomPluginPackage, {
				defaultZoomLevel: ZoomMode.Automatic,
				minZoom: 0.25,
				maxZoom: 5.0,
			}),
			createPluginRegistration(RotatePluginPackage),
			createPluginRegistration(PrintPluginPackage),
			createPluginRegistration(SpreadPluginPackage),
			createPluginRegistration(SearchPluginPackage),
			createPluginRegistration(AnnotationPackage, {
				annotationAuthor: 'User',
			}),
			// Register and configure the capture plugin
			createPluginRegistration(CapturePluginPackage, {
				scale: 2.0, // Render captured image at 2x resolution
				imageType: 'image/png',
				withAnnotations: true,
			}),
			// Register and configure the redaction plugin
			createPluginRegistration(RedactionPluginPackage, {
				drawBlackBoxes: false, // Draw black boxes over redacted content
			}),
			createPluginRegistration(ExportPluginPackage, {
				defaultFileName: `${baseName(source?.file.name ?? '')}-annotated.pdf`,
			}),
		],
		[source]
	);

	const { engine, isLoading, error } = usePdfiumEngine(ENGINE);


	if (error) {
		return (
			<Workspace>
				<div className="flex flex-col items-center gap-4 py-12 text-center">
					<p className="text-lg font-semibold text-p4">The annotator could not start</p>
					<p className="text-sm text-p5">Check your connection, then load the page again.</p>
					<Button onClick={() => window.location.reload()}>Load again</Button>
				</div>
			</Workspace>
		);
	}

	const starting = isLoading || !engine;

	return (
		<Workspace className="max-lg:gap-3 max-lg:pb-0 max-lg:pt-4 max-sm:px-3">
				<Button size="lg" icon="/images/ButtonUtils/download.svg" disabled={starting} className="max-sm:mx-2 lg:hidden" onClick={() => exportRef.current?.download()}>
					Download
				</Button>
				<div
					data-annotator
					onDragOver={(e) => e.dataTransfer.types.includes('Files') && e.preventDefault()}
					onDrop={(e) => {
						if (!e.dataTransfer.types.includes('Files')) return;
						e.preventDefault();
						takePdf([...e.dataTransfer.files]);
					}}
					className="relative flex h-[85dvh] min-h-[480px] select-none flex-col overflow-hidden [&_[contenteditable=true]]:select-text [&_input]:select-text rounded-2xl border border-[#7a92ec]/30 bg-black text-white lg:h-auto lg:min-h-0 lg:flex-1"
				>
					{starting ? (
						<div role="status" className="flex h-full flex-col items-center justify-center gap-4 text-sm text-p5">
							<Loader2 size={28} aria-hidden className="animate-spin text-p1" />
							Opening the PDF
						</div>
					) : (
						<EmbedPDF key={source.url} engine={engine} plugins={plugins}>
							<LoadWatcher onError={onLoadError} />
							<div className="relative flex flex-1 overflow-hidden">
								{showSidebar && !wide && <button type="button" aria-label="Close the panel" className="absolute inset-0 z-40 bg-black/60" onClick={() => setPanelOpen(false)} />}
								{showSidebar && (
									<aside
										data-panel
										className={cn('z-50 flex w-60 shrink-0 select-none flex-col [&_input]:select-text overflow-hidden border-r border-[#7a92ec]/30 bg-[#04060f]', !wide && 'absolute inset-y-0 left-0 w-64')}
									>
										<div className="p-3 pb-2">
											<div className="flex items-center gap-2 font-display text-[15px] font-semibold tracking-[-0.02em]">
												<button type="button" onClick={() => setPanelOpen(false)} className={ROUND} title="Hide the panel" aria-label="Hide the panel">
													<Menu size={18} aria-hidden />
												</button>
												{TABS.find(({ id }) => id === sidebarTab).label}
											</div>
											<div role="tablist" className="mt-3 flex gap-1.5">
												{TABS.map(({ id, label, icon: Icon }) => (
													<button
														key={id}
														type="button"
														role="tab"
														aria-selected={sidebarTab === id}
														title={label}
														aria-label={label}
														onClick={() => setSidebarTab(id)}
														className={cn(
															'flex h-9 flex-1 [@media(pointer:coarse)]:h-10 items-center justify-center rounded-[11px] bg-[#090e24] text-p5 shadow-[inset_0_0_0_1px_rgba(122,146,236,0.3)] transition-colors hover:bg-[#121b45] hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-p1',
															sidebarTab === id && 'g4 text-white shadow-[inset_0_1px_0_rgba(196,203,245,0.35)]',
														)}
													>
														<Icon strokeWidth={2.2} size={17} aria-hidden />
													</button>
												))}
											</div>
										</div>
										<div className="min-h-0 flex-1 overflow-y-auto">
											{sidebarTab === 'thumbnails' && <ThumbnailsPanel onPick={closeOnSmall} />}
											{sidebarTab === 'styles' && <StylesPanel SIDEbars={SIDEbars} selectedAnnotation={selectedAnnotation} annotationMode={annotationMode} />}
											{sidebarTab === 'search' && <SearchRenderer onPick={closeOnSmall} />}
										</div>
									</aside>
								)}
								{(!showSidebar || !wide) && (
									<aside className="z-30 hidden shrink-0 flex-col gap-4 border-r border-[#7a92ec]/30 bg-[#04060f] p-2.5 sm:flex">
										<button type="button" onClick={() => setPanelOpen(true)} className={ROUND} title="Show the panel" aria-label="Show the panel">
											<Menu size={18} aria-hidden />
										</button>
										<div className="flex flex-col gap-1.5">
											{TABS.map(({ id, label, icon: Icon }) => (
												<button
													key={id}
													type="button"
													onClick={() => {
														setSidebarTab(id);
														setPanelOpen(true);
													}}
													className={ROUND}
													title={label}
													aria-label={label}
												>
													<Icon strokeWidth={2.2} size={18} aria-hidden />
												</button>
											))}
										</div>
									</aside>
								)}
							<main className="relative flex min-w-0 flex-1 flex-col overflow-hidden">
									<MainToolbar
										scrollLayout={scrollLayout}
										setScrollLayout={setScrollLayout}
										annotationMode={annotationMode}
										setAnnotationMode={setAnnotationMode}
										annotationApiRef={annotationApiRef}
										setSelectedAnnotation={setSelectedAnnotation}
										hasSelection={!!selectedAnnotation}
										exportRef={exportRef}
										openPanel={openPanel}
										onMenu={() => setPanelOpen(true)}
									/>

									<div className="relative z-10 min-h-0 flex-1 overflow-hidden">
										<GlobalPointerProvider draggable={false}>
											<Viewport draggable={false}>
												<Scroller
													renderPage={({ width, height, rotatedWidth, rotatedHeight, pageIndex, scale, rotation }) => (
														<div
															style={{
																width: rotatedWidth,
																height: rotatedHeight,
																position: 'relative',
																borderRadius: 3,
																overflow: 'hidden',
															}}
															onDragStart={(e) => e.preventDefault()}
														>
															<Rotate pageSize={{ width, height }}>
																<PagePointerProvider
																	pageIndex={pageIndex}
																	pageWidth={width}
																	pageHeight={height}
																	scale={scale}
																	rotation={rotation}
																	draggable={false}
																>
																	<RenderLayer
																		pageIndex={pageIndex}
																		scale={1}
																		style={{
																			userSelect: 'text',
																			pointerEvents: 'auto',
																		}}
																	/>
																	<TilingLayer
																		pageIndex={pageIndex}
																		scale={scale}
																	/>
																	<SearchLayer
																		pageIndex={pageIndex}
																		scale={scale}
																		className="pointer-events-none"
																	/>
																	<SelectionLayer
																		pageIndex={pageIndex}
																		scale={scale}
																	/>
																	<AnnotationLayer
																		pageIndex={pageIndex}
																		scale={scale}
																		pageWidth={width}
																		pageHeight={height}
																		rotation={rotation}
																		selectionOutlineColor="#000000"
																	/>
																	<MarqueeCapture pageIndex={pageIndex} scale={scale} />
																	<RedactionLayer pageIndex={pageIndex} scale={scale} rotation={rotation} selectionMenu={(props) => <RedactionMenu {...props} />} />
																</PagePointerProvider>
															</Rotate>
														</div>
													)}
												/>
											</Viewport>
										</GlobalPointerProvider>
									</div>
									<PageControls />
								</main>
							</div>
						</EmbedPDF>
					)}
				</div>
		</Workspace>
	);
};

// Served from this site. The library would load it from a public server. Its worker needs the full address.
const ENGINE = { wasmUrl: new URL(String(new URL('@embedpdf/pdfium/pdfium.wasm', import.meta.url)), window.location.origin).href };

// Sidebar Registry
const SIDEbars = {
	[PdfAnnotationSubtype.FREETEXT]: { component: FreeTextSidebar, title: 'Text' },
	[PdfAnnotationSubtype.LINE]: {
		component: LineSidebar,
		title: (p) => (p.activeTool?.id === 'lineArrow' ? 'Arrow' : 'Line'),
	},
	[PdfAnnotationSubtype.POLYLINE]: { component: LineSidebar, title: 'Connected lines' },
	[PdfAnnotationSubtype.INK]: { component: TextMarkupSidebar, title: 'Ink' },
	[PdfAnnotationSubtype.HIGHLIGHT]: { component: TextMarkupSidebar, title: 'Highlight' },
	[PdfAnnotationSubtype.UNDERLINE]: { component: TextMarkupSidebar, title: 'Underline' },
	[PdfAnnotationSubtype.STRIKEOUT]: { component: TextMarkupSidebar, title: 'Strikethrough' },
	[PdfAnnotationSubtype.SQUIGGLY]: { component: TextMarkupSidebar, title: 'Squiggly' },
	[PdfAnnotationSubtype.CIRCLE]: { component: ShapeSidebar, title: 'Circle' },
	[PdfAnnotationSubtype.SQUARE]: { component: ShapeSidebar, title: 'Rectangle' },
	[PdfAnnotationSubtype.POLYGON]: { component: ShapeSidebar, title: 'Polygon' },
	[PdfAnnotationSubtype.STAMP]: { component: StampSidebar, title: 'Image' },
};

export default PDFAnnotator;
