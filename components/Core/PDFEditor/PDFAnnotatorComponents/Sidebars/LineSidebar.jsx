import { useCallback, useEffect, useMemo, useState } from 'react'
import LineEndingSelect from '../ui/Selectors/LineEndingSelect';
import StrokeStyleSelect from '../ui/Selectors/StrokeStyleSelect';
import Slider from '../ui/Slider';
import ColorSwatches from '../ui/ColorSwatches';
import Section from '../ui/Section';
import { useAnnotationCapability } from '@embedpdf/plugin-annotation/react';
import { PdfAnnotationBorderStyle, PdfAnnotationLineEnding } from '@embedpdf/models';
import useApplySoon from '../hooks/useApplySoon';

const LineSidebar = ({
    selected,
    activeTool,
    colorPresets,
}) => {
    const { provides: annotation } = useAnnotationCapability();
    const anno = selected?.object;
    const defaults = activeTool?.defaults;
    const editing = !!anno;

    const baseFill = editing ? anno.color : (defaults?.color ?? '#000000');
    const baseStroke = editing ? anno.strokeColor : (defaults?.strokeColor ?? '#ffffff');
    const baseOpac = editing ? anno.opacity : (defaults?.opacity ?? 1);
    const baseWidth = editing ? anno.strokeWidth : (defaults?.strokeWidth ?? 2);
    const baseLineEndings = editing
        ? (anno.lineEndings ?? {
            start: PdfAnnotationLineEnding.None,
            end: PdfAnnotationLineEnding.None,
        })
        : (defaults?.lineEndings ?? {
            start: PdfAnnotationLineEnding.None,
            end: PdfAnnotationLineEnding.None,
        });
    const baseStyle = useMemo(() => (editing
        ? { id: anno.strokeStyle, dash: anno.strokeDashArray }
        : {
            id: defaults?.strokeStyle ?? PdfAnnotationBorderStyle.SOLID,
            dash: defaults?.strokeDashArray,
        }), [anno?.strokeDashArray, anno?.strokeStyle, defaults?.strokeDashArray, defaults?.strokeStyle, editing]);

    const [fill, setFill] = useState(baseFill);
    const [stroke, setStroke] = useState(baseStroke);
    const [opacity, setOpac] = useState(baseOpac);
    const [strokeW, setWidth] = useState(baseWidth);
    const [style, setStyle] = useState(baseStyle);
    const [startEnding, setStartEnding] = useState(baseLineEndings.start);
    const [endEnding, setEndEnding] = useState(baseLineEndings.end);

    useEffect(() => setFill(baseFill), [baseFill]);
    useEffect(() => setStroke(baseStroke), [baseStroke]);
    useEffect(() => setOpac(baseOpac), [baseOpac]);
    useEffect(() => setWidth(baseWidth), [baseWidth]);
    useEffect(() => setStyle(baseStyle), [baseStyle]);
    useEffect(() => setStartEnding(baseLineEndings.start), [baseLineEndings.start]);
    useEffect(() => setEndEnding(baseLineEndings.end), [baseLineEndings.end]);

    const applyPatch = useCallback((patch) => {
        if (!annotation) return;
        if (editing) {
            annotation.updateAnnotation(anno.pageIndex, anno.id, patch);
        } else if (activeTool) {
            annotation.setToolDefaults(activeTool.id, patch);
        }
    }, [activeTool, anno?.id, anno?.pageIndex, annotation, editing])

    const applySoon = useApplySoon(applyPatch);
    const changeOpacity = (value) => {
        setOpac(value);
        applySoon({ opacity: value });
    };
    const changeWidth = (value) => {
        setWidth(value);
        applySoon({ strokeWidth: value });
    };

    const changeFill = (c) => {
        setFill(c);
        applyPatch({ color: c });
    };

    const changeStroke = (c) => {
        setStroke(c);
        applyPatch({ strokeColor: c });
    };

    const changeStyle = (s) => {
        setStyle(s);
        applyPatch({ strokeStyle: s.id, strokeDashArray: s.dash });
    };

    const changeStartEnding = (e) => {
        setStartEnding(e);
        applyPatch({ lineEndings: { start: e, end: endEnding } });
    };
    const changeEndEnding = (e) => {
        setEndEnding(e);
        applyPatch({ lineEndings: { start: startEnding, end: e } });
    };

    if (!annotation) return null;
    return (
        <>
            {/* stroke color */}
            <Section title="Line colour">
                <ColorSwatches colors={colorPresets} value={stroke} onChange={changeStroke} />
            </Section>

            {/* opacity */}
            <Section title="Opacity" value={`${Math.round(opacity * 100)}%`}>
                <Slider label="Opacity" value={opacity} min={0.1} max={1} step={0.05} onChange={changeOpacity} />
            </Section>

            {/* stroke style */}
            <Section title="Line style">
                <StrokeStyleSelect value={style} onChange={changeStyle} />
            </Section>

            {/* stroke width */}
            <Section title="Line width" value={`${strokeW} px`}>
                <Slider label="Line width" value={strokeW} min={1} max={10} step={1} onChange={changeWidth} />
            </Section>

            {/* line endings in a grid */}
            <Section title="Line ends">
                <div className="grid grid-cols-2 gap-3">
                    <div>
                        <p className="mb-2 text-[13px] text-p5/70">Start</p>
                        <LineEndingSelect value={startEnding} onChange={changeStartEnding} position="start" />
                    </div>
                    <div>
                        <p className="mb-2 text-[13px] text-p5/70">End</p>
                        <LineEndingSelect value={endEnding} onChange={changeEndEnding} position="end" />
                    </div>
                </div>
            </Section>

            {/* fill color */}
            <Section title="Fill colour">
                <ColorSwatches colors={colorPresets} value={fill} onChange={changeFill} />
            </Section>
        </>
    );
};

export default LineSidebar;
