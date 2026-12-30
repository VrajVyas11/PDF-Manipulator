/** A titled group of settings in the Styles panel. */
const Section = ({ title, value, children }) => (
    <section className="mb-5" aria-label={title}>
        <h3 className="mb-2 flex items-baseline justify-between text-[13px] font-semibold text-white">
            {title}
            {value && <span className="text-[13px] font-medium tabular-nums text-p5/70">{value}</span>}
        </h3>
        {children}
    </section>
);

export default Section;
