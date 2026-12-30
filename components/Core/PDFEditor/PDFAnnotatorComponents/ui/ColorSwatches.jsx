import ColorSwatch from './ColorSwatch';

const ColorSwatches = ({ colors, value, onChange }) => (
    <div className="-m-1.5 flex flex-wrap">
        {colors.map((color) => (
            <ColorSwatch key={color} color={color} active={color.toLowerCase() === value?.toLowerCase()} onSelect={onChange} />
        ))}
    </div>
);

export default ColorSwatches;
