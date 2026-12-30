import Image from "next/image";

/** The boat and the name. `size` is the height of the boat; the name follows the font size around it. */
const Brand = ({ size }) => (
  <>
    <Image src="/images/UI_Nav/logo.svg" alt="" width={size} height={size} />
    <span className="whitespace-nowrap font-brand font-extrabold italic leading-tight tracking-[-0.02em] text-white">
      PDF <span className="bg-gradient-to-r from-blue-500 to-cyan-400 bg-clip-text pr-1 text-transparent">Manipulator</span>
    </span>
  </>
);

export default Brand;
