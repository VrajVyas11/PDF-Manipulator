import { useCallback, useEffect, useMemo, useState } from 'react'
import Slider from '../ui/Slider';
import StrokeStyleSelect from '../ui/Selectors/StrokeStyleSelect';
import ColorSwatches from '../ui/ColorSwatches';
import Section from '../ui/Section';
import useApplySoon from '../hooks/useApplySoon';
import { PdfAnnotationBorderStyle } from '@embedpdf/models';
import { useAnnotationCapability } from '@embedpdf/plugin-annotation/react';

const ShapeSidebar = ({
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

	useEffect(() => setFill(baseFill), [baseFill]);
	useEffect(() => setStroke(baseStroke), [baseStroke]);
	useEffect(() => setOpac(baseOpac), [baseOpac]);
	useEffect(() => setWidth(baseWidth), [baseWidth]);
	useEffect(() => setStyle(baseStyle), [baseStyle]);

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
	if (!annotation) return null;

	return (
		<>
			{/* fill color */}
			<Section title="Fill colour">
				<ColorSwatches colors={colorPresets} value={fill} onChange={changeFill} />
			</Section>

			{/* opacity */}
			<Section title="Opacity" value={`${Math.round(opacity * 100)}%`}>
				<Slider label="Opacity" value={opacity} min={0.1} max={1} step={0.05} onChange={changeOpacity} />
			</Section>

			{/* stroke color */}
			<Section title="Line colour">
				<ColorSwatches colors={colorPresets} value={stroke} onChange={changeStroke} />
			</Section>

			{/* stroke style */}
			<Section title="Line style">
				<StrokeStyleSelect value={style} onChange={changeStyle} />
			</Section>

			{/* stroke-width */}
			<Section title="Line width" value={`${strokeW} px`}>
				<Slider label="Line width" value={strokeW} min={1} max={30} step={1} onChange={changeWidth} />
			</Section>
		</>
	);
};

export default ShapeSidebar;
