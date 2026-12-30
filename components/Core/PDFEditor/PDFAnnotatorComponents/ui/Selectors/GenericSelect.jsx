import { ChevronDown } from "lucide-react";
import useDropdown from "../../hooks/useDropdown";

const GenericSelect = ({
    label,
    value,
    onChange,
    options,
    getOptionKey,
    renderValue,
    renderOption,
    triggerClass = 'px-4 py-3',
}) => {
    const { open, setOpen, rootRef, selectedItemRef } = useDropdown();

    return (
        <div ref={rootRef} className="relative inline-block w-full">
            <button
                type="button"
                aria-label={label}
                aria-expanded={open}
                className={`flex min-h-11 w-full min-w-0 items-center justify-between gap-2 rounded-xl border border-[#7a92ec]/30 bg-[#04060f] ${triggerClass} text-p5 focus:outline-none focus:border-p1/70 transition-all duration-300`}
                onClick={() => setOpen(!open)}
            >
                {renderValue(value)}
                <ChevronDown size={16} aria-hidden className="shrink-0 text-p5/70" />
            </button>

            {open && (
                <div className="absolute z-10 mt-2 max-h-48 w-full min-w-max overflow-y-auto overscroll-contain rounded-xl bg-[#090e24] shadow-[inset_0_0_0_1px_rgba(122,146,236,0.3)] p-1.5">
                    {options.map((option) => {
                        const isSelected = getOptionKey(option) === getOptionKey(value);
                        return (
                            <button
                                type="button"
                                aria-current={isSelected}
                                ref={isSelected ? selectedItemRef : null}
                                key={getOptionKey(option)}
                                className={`block w-full truncate rounded-[9px] text-left hover:bg-[#121b45] text-p5 transition-all duration-300 ${isSelected ? 'g4' : ''}`}
                                onClick={() => {
                                    onChange(option);
                                    setOpen(false);
                                }}
                            >
                                {renderOption(option, isSelected)}
                            </button>
                        );
                    })}
                </div>
            )}
        </div>
    );
};

export default GenericSelect