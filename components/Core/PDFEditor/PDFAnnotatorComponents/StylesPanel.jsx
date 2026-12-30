import EmptyState from './EmptyState';
import { PdfAnnotationSubtype } from '@embedpdf/models';
import { useAnnotationCapability } from '@embedpdf/plugin-annotation/react';

const StylesPanel = ({ selectedAnnotation, annotationMode, SIDEbars }) => {
    const { provides: annotationApi } = useAnnotationCapability();
    if (!annotationApi) return <EmptyState />;

    let subtype = null;
    if (selectedAnnotation) {
        subtype = selectedAnnotation?.object?.type;
    } else if (annotationMode !== 'select') {
        // Map annotationMode to subtype
        const modeToSubtype = {
            highlight: PdfAnnotationSubtype.HIGHLIGHT,
            underline: PdfAnnotationSubtype.UNDERLINE,
            strikeout: PdfAnnotationSubtype.STRIKEOUT,
            squiggly: PdfAnnotationSubtype.SQUIGGLY,
            ink: PdfAnnotationSubtype.INK,
            inkHighlighter: PdfAnnotationSubtype.INK,
            circle: PdfAnnotationSubtype.CIRCLE,
            square: PdfAnnotationSubtype.SQUARE,
            line: PdfAnnotationSubtype.LINE,
            lineArrow: PdfAnnotationSubtype.LINE,
            polygon: PdfAnnotationSubtype.POLYGON,
            polyline: PdfAnnotationSubtype.POLYLINE,
            freeText: PdfAnnotationSubtype.FREETEXT,
            stamp: PdfAnnotationSubtype.STAMP,
        };
        subtype = modeToSubtype[annotationMode] || null;
    }

    if (!subtype) return <EmptyState />;

    const entry = SIDEbars[subtype];
    if (!entry) return <EmptyState />;

    const { component: Sidebar, title } = entry;

    const commonProps = {
        selected: selectedAnnotation,
        activeTool: annotationApi.getTool(annotationMode !== 'select' ? annotationMode : null),
        colorPresets: ['#000000', '#ffffff', '#ff0000', '#00ff00', '#0000ff', '#ffff00', '#ff00ff', '#00ffff', 'transparent'],
    };

    const computedTitle = typeof title === 'function' ? title(commonProps) : title;

    return (
        <div className="p-4 pb-8 text-p5">
            <h2 className="mb-5 font-display text-[15px] font-semibold text-white">{computedTitle}</h2>
            <Sidebar {...commonProps} />
        </div>
    );
};

export default StylesPanel;
