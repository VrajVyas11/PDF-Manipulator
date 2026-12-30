import { useRedactionCapability } from '@embedpdf/plugin-redaction/react';

const RedactionMenu = ({ selected, menuWrapperProps, rect, item }) => {
  const { provides } = useRedactionCapability();
  if (!selected) return null;
  return (
    <div {...menuWrapperProps}>
      <div
        className="flex items-center gap-1 rounded-xl bg-[#090e24] shadow-[inset_0_0_0_1px_rgba(122,146,236,0.3)] p-1.5 text-white"
        style={{ position: 'absolute', top: rect.size.height + 10, left: 0, pointerEvents: 'auto' }}
      >
        <button type="button" title="Remove this content from the PDF for good" className="min-h-10 rounded-[9px] bg-red-600 px-4 text-sm font-semibold hover:bg-red-500" onClick={() => provides?.commitPending(item.page, item.id)}>
          Redact
        </button>
        <button type="button" className="min-h-10 rounded-[9px] px-4 text-sm hover:bg-[#121b45]" onClick={() => provides?.removePending(item.page, item.id)}>
          Cancel
        </button>
      </div>
    </div>
  );
};

export default RedactionMenu;
