import { useCallback, useEffect, useState } from 'react'
import Select from '@/components/Core/Kit/Select';
import Slider from '../ui/Slider';
import ColorSwatches from '../ui/ColorSwatches';
import Section from '../ui/Section';
import useApplySoon from '../hooks/useApplySoon';
import { useAnnotationCapability } from '@embedpdf/plugin-annotation/react';
import { blendModeSelectOptions, PdfBlendMode } from '@embedpdf/models';

/** The library's names, in the site's spelling: "Color Dodge" becomes "Colour dodge". */
const nameOf = (label) => label.charAt(0) + label.slice(1).toLowerCase().replace('olor', 'olour');
const BLEND_MODES = blendModeSelectOptions.map(({ value, label }) => ({ value: String(value), label: nameOf(label) }));

const TextMarkupSidebar = ({
    selected,
    activeTool,
    colorPresets,
}) => {
    const { provides: annotation } = useAnnotationCapability();
    const anno = selected?.object;
    const defaults = activeTool?.defaults;
    const editing = !!anno;

    const baseColor = editing ? anno.color : (defaults?.color ?? '#FFFF00');
    const baseOpacity = editing ? anno.opacity : (defaults?.opacity ?? 1);
    const baseBlend = editing
        ? (anno.blendMode ?? PdfBlendMode.Normal)
        : (defaults?.blendMode ?? PdfBlendMode.Normal);

    const [color, setColor] = useState(baseColor);
    const [opacity, setOpacity] = useState(baseOpacity);
    const [blend, setBlend] = useState(baseBlend);

    useEffect(() => setColor(baseColor), [baseColor]);
    useEffect(() => setOpacity(baseOpacity), [baseOpacity]);
    useEffect(() => setBlend(baseBlend), [baseBlend]);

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
        setOpacity(value);
        applySoon({ opacity: value });
    };

    const changeColor = (c) => {
        setColor(c);
        applyPatch({ color: c });
    };

    const changeBlend = (val) => {
        const bm = val;
        setBlend(bm);
        applyPatch({ blendMode: bm });
    };

    if (!annotation) return null;
    return (
        <>
            {/* color */}
            <Section title="Colour">
                <ColorSwatches colors={colorPresets} value={color} onChange={changeColor} />
            </Section>

            {/* opacity */}
            <Section title="Opacity" value={`${Math.round(opacity * 100)}%`}>
                <Slider label="Opacity" value={opacity} min={0.1} max={1} step={0.05} onChange={changeOpacity} />

            </Section>

            {/* blend mode */}
            <Section title="Blend mode">
                <Select label="Blend mode" value={String(blend)} options={BLEND_MODES} onChange={(value) => changeBlend(Number(value))} />
            </Section>
        </>
    );
};

export default TextMarkupSidebar;
