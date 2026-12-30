import {
	PdfStandardFont,
	standardFontFamily,
	standardFontIsBold,
	standardFontIsItalic,
	makeStandardFont,
	PdfTextAlignment,
	PdfVerticalAlignment,
} from '@embedpdf/models';
import {
	Bold,
	Italic,
	AlignLeft,
	AlignCenter,
	AlignRight,
	AlignVerticalJustifyCenter,
	AlignVerticalJustifyStart,
	AlignVerticalJustifyEnd,
} from 'lucide-react';

import { useAnnotationCapability } from "@embedpdf/plugin-annotation/react";
import ColorSwatches from '../ui/ColorSwatches';
import Section from '../ui/Section';
import { useCallback, useEffect, useState } from 'react';
import useApplySoon from '../hooks/useApplySoon';
import FontFamilySelect from '../ui/Selectors/FontFamilySelect';
import FontSizeInputSelect from '../ui/Selectors/FontSizeInputSelect';
import Slider from '../ui/Slider';
import Button from '../ui/Button';

const TEXT_ALIGNMENTS = [
	{ value: PdfTextAlignment.Left, icon: AlignLeft, label: 'Align left' },
	{ value: PdfTextAlignment.Center, icon: AlignCenter, label: 'Align centre' },
	{ value: PdfTextAlignment.Right, icon: AlignRight, label: 'Align right' },
];
const VERTICAL_ALIGNMENTS = [
	{ value: PdfVerticalAlignment.Top, icon: AlignVerticalJustifyStart, label: 'Top' },
	{ value: PdfVerticalAlignment.Middle, icon: AlignVerticalJustifyCenter, label: 'Middle' },
	{ value: PdfVerticalAlignment.Bottom, icon: AlignVerticalJustifyEnd, label: 'Bottom' },
];

const FreeTextSidebar = ({
	selected,
	activeTool,
	colorPresets,
}) => {
	const { provides: annotation } = useAnnotationCapability();
	const anno = selected?.object;
	const defaults = activeTool?.defaults;
	const editing = !!anno;

	const baseFont = editing
		? anno.fontFamily
		: (defaults?.fontFamily ?? PdfStandardFont.Helvetica);
	const baseFamily = standardFontFamily(baseFont);
	const baseBold = standardFontIsBold(baseFont);
	const baseItalic = standardFontIsItalic(baseFont);

	const baseFontColor = editing ? anno.fontColor : (defaults?.fontColor ?? '#ffffff');
	const baseOpacity = editing ? anno.opacity : (defaults?.opacity ?? 1);
	const baseBackgroundColor = editing
		? anno.backgroundColor
		: (defaults?.backgroundColor ?? '#000000');
	const baseFontSize = editing ? anno.fontSize : (defaults?.fontSize ?? 12);
	const baseTextAlign = editing ? anno.textAlign : (defaults?.textAlign ?? PdfTextAlignment.Left);
	const baseVerticalAlign = editing
		? anno.verticalAlign
		: (defaults?.verticalAlign ?? PdfVerticalAlignment.Top);

	const [fontFamily, setFontFamily] = useState(baseFamily);
	const [fontSize, setFontSize] = useState(baseFontSize);
	const [bold, setBold] = useState(baseBold);
	const [italic, setItalic] = useState(baseItalic);
	const [textAlign, setTextAlign] = useState(baseTextAlign);
	const [verticalAlign, setVerticalAlign] = useState(baseVerticalAlign);

	const [fontColor, setFontColor] = useState(baseFontColor);
	const [opacity, setOpacity] = useState(baseOpacity);
	const [backgroundColor, setBackgroundColor] = useState(baseBackgroundColor);

	useEffect(() => {
		setFontFamily(baseFamily);
		setBold(baseBold);
		setItalic(baseItalic);
	}, [baseFamily, baseBold, baseItalic]);

	useEffect(() => setFontColor(baseFontColor), [baseFontColor]);
	useEffect(() => setOpacity(baseOpacity), [baseOpacity]);
	useEffect(() => setBackgroundColor(baseBackgroundColor), [baseBackgroundColor]);
	useEffect(() => setFontSize(baseFontSize), [baseFontSize]);
	useEffect(() => setTextAlign(baseTextAlign), [baseTextAlign]);
	useEffect(() => setVerticalAlign(baseVerticalAlign), [baseVerticalAlign]);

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

	const changeFontColor = (c) => {
		setFontColor(c);
		applyPatch({ fontColor: c });
	};

	const changeBackgroundColor = (c) => {
		setBackgroundColor(c);
		applyPatch({ backgroundColor: c });
	};

	const changeFontSize = (size) => {
		if (!Number.isFinite(size) || size <= 0) return;
		setFontSize(size);
		applyPatch({ fontSize: size });
	};

	const updateFontEnum = (fam, b, i) => {
		const id = makeStandardFont(fam, { bold: b, italic: i });
		applyPatch({ fontFamily: id, fontWeight: 900 });
	};

	const onFamilyChange = (fam) => {
		const supportsBold = standardFontIsBold(makeStandardFont(fam, { bold: true, italic: false }));
		const supportsItalic = standardFontIsItalic(
			makeStandardFont(fam, { bold: false, italic: true }),
		);
		const newBold = supportsBold ? bold : false;
		const newItalic = supportsItalic ? italic : false;

		setFontFamily(fam);
		setBold(newBold);
		setItalic(newItalic);
		updateFontEnum(fam, newBold, newItalic);
	};

	const toggleBold = () => {
		const supports = standardFontIsBold(
			makeStandardFont(fontFamily, { bold: true, italic: false }),
		);
		if (!supports) return;
		const newBold = !bold;
		setBold(newBold);
		updateFontEnum(fontFamily, newBold, italic);
	};

	const toggleItalic = () => {
		const supports = standardFontIsItalic(
			makeStandardFont(fontFamily, { bold: false, italic: true }),
		);
		if (!supports) return;
		const newItalic = !italic;
		setItalic(newItalic);
		updateFontEnum(fontFamily, bold, newItalic);
	};

	const changeTextAlign = (align) => {
		setTextAlign(align);
		applyPatch({ textAlign: align });
	};

	const changeVerticalAlign = (align) => {
		setVerticalAlign(align);
		applyPatch({ verticalAlign: align });
	};
	if (!annotation) return null;
	return (
		<>
			{/* font family + style */}
			<Section title="Font">

				{/* Family + size */}
				<div className="mb-3 flex gap-2">
					<FontFamilySelect value={fontFamily} onChange={onFamilyChange} />
					<div className="w-20 shrink-0">
						<FontSizeInputSelect value={fontSize} onChange={changeFontSize} />
					</div>
				</div>

				<div className="flex gap-2">
					<Button
						icon={Bold}
						label="Bold"
						active={bold}
						disabled={!standardFontIsBold(makeStandardFont(fontFamily, { bold: true, italic: false }))}
						onClick={toggleBold}
					/>
					<Button
						icon={Italic}
						label="Italic"
						active={italic}
						disabled={!standardFontIsItalic(makeStandardFont(fontFamily, { bold: false, italic: true }))}
						onClick={toggleItalic}
					/>
				</div>
			</Section>

			<Section title="Alignment">
				<div className="flex gap-2">
					{TEXT_ALIGNMENTS.map(({ value, icon, label }) => (
						<Button key={value} icon={icon} label={label} active={textAlign === value} onClick={() => changeTextAlign(value)} />
					))}
				</div>
			</Section>

			<Section title="Vertical position">
				<div className="flex gap-2">
					{VERTICAL_ALIGNMENTS.map(({ value, icon, label }) => (
						<Button key={value} icon={icon} label={label} active={verticalAlign === value} onClick={() => changeVerticalAlign(value)} />
					))}
				</div>
			</Section>

			{/* font colour */}
			<Section title="Text colour">
				<ColorSwatches colors={colorPresets} value={fontColor} onChange={changeFontColor} />
			</Section>

			{/* background colour */}
			<Section title="Background">
				<ColorSwatches colors={colorPresets} value={backgroundColor} onChange={changeBackgroundColor} />
			</Section>

			{/* opacity */}
			<Section title="Opacity" value={`${Math.round(opacity * 100)}%`}>
				<Slider label="Opacity" value={opacity} min={0.1} max={1} step={0.05} onChange={changeOpacity} />
			</Section>
		</>
	);
};

export default FreeTextSidebar;
