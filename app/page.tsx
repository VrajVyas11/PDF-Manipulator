import Options from "../components/Navigation/Options";
import Art from "../components/Core/Kit/Art";
import { Column, Faq, Features } from "../components/Seo/Guide";
import JsonLd from "../components/Seo/JsonLd";
import { HOME } from "../lib/seo/guides";
import { homeMetadata } from "../lib/seo/metadata";
import { homeData } from "../lib/seo/structuredData";

export const metadata = homeMetadata;

const Home = () => (
  <>
    <JsonLd data={homeData()} />
    <section className="mx-auto flex w-full max-w-[1360px] flex-col gap-14 px-5 sm:px-8 md:gap-16 md:px-14 lg:min-h-[calc(100dvh-4rem)] lg:justify-center lg:gap-[clamp(20px,4.4dvh,56px)] lg:px-10 xl:px-14">
      <div className="group/art pt-2 md:pt-6 lg:pt-0">
        <div className="grid items-center gap-10 xl:grid-cols-[minmax(0,6fr)_minmax(0,7fr)]">
          <div>
            <h1 className="text-balance font-display text-[30px] font-bold leading-[1.12] tracking-[-0.045em] text-white md:text-[38px] xl:whitespace-nowrap xl:text-[clamp(30px,2.5vw,42px)]">Complete PDF Solution</h1>
            <p className="mt-3 max-w-[50ch] text-balance text-[15px] leading-relaxed text-p4/90 sm:text-[17px] xl:text-base min-[1800px]:text-lg">
              Edit, merge, split, compress and convert PDF files in one place. Look at the result before you download it. Your files stay on this device.
            </p>
          </div>
          <Art name="suite" id="hero" className="mx-auto w-full max-w-[500px] lg:max-h-[30dvh] lg:[@media(max-height:680px)]:max-h-[22dvh]" />
        </div>
      </div>
      <div className="pb-6 lg:pb-0">
        <h2 className="mb-4 font-display text-lg font-semibold leading-tight tracking-[-0.03em] text-white md:mb-5 md:text-[22px]">Choose a tool</h2>
        <Options />
      </div>
    </section>
    <Column>
      <Features title={HOME.heading} features={HOME.features} />
      <Faq faq={HOME.faq} />
    </Column>
  </>
);

export default Home;
