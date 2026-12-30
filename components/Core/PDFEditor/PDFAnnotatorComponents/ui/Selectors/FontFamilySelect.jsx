import {
	STANDARD_FONT_FAMILIES,
	standardFontFamilyLabel,
} from '@embedpdf/models';
import GenericSelect from './GenericSelect';
const FontFamilySelect = ({ value, onChange }) => (
    <GenericSelect
        label="Font"
        value={value}
        onChange={onChange}
        options={STANDARD_FONT_FAMILIES}
        getOptionKey={(f) => f}
        triggerClass="px-3 text-sm"
        renderValue={(v) => <span className="truncate">{standardFontFamilyLabel(v)}</span>}
        renderOption={(f) => <div className="px-3 py-2.5 text-sm">{standardFontFamilyLabel(f)}</div>}
    />
);

export default FontFamilySelect