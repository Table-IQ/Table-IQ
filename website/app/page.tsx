import { AgentIntegrations } from "@/components/sections/agent-integrations";
import { Comparison } from "@/components/sections/comparison";
import { Demo } from "@/components/sections/demo";
import { Engines } from "@/components/sections/engines";
import { FaqSection } from "@/components/sections/faq";
import { FinalCta } from "@/components/sections/final-cta";
import { Hero } from "@/components/sections/hero";
import { TaglineReveal } from "@/components/sections/tagline-reveal";
import { HowItWorks } from "@/components/sections/how-it-works";
import { Problem } from "@/components/sections/problem";
import { Toolkit } from "@/components/sections/toolkit";
import { WhatYouGet } from "@/components/sections/what-you-get";
import { WhyUs } from "@/components/sections/why-us";
import { JsonLd } from "@/components/blocks/json-ld";
import { pageMeta } from "@/lib/meta";
import { APP_ID, APP_LINE, DESCRIPTION, FAQ, ORG, SITE, TITLE, graph } from "@/lib/site";

export const metadata = pageMeta("/", TITLE, DESCRIPTION);

const schema = graph(
  {
    "@type": "SoftwareApplication", "@id": APP_ID, name: "Gridbolt", url: `${SITE}/`,
    applicationCategory: "DeveloperApplication", operatingSystem: "macOS, Windows, Linux", description: APP_LINE,
    offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
    license: "https://opensource.org/licenses/MIT", image: `${SITE}/img/og.png`, author: { "@id": ORG["@id"] },
  },
  { "@type": "WebSite", "@id": `${SITE}/#site`, url: `${SITE}/`, name: "Gridbolt", publisher: { "@id": ORG["@id"] } },
  { "@type": "FAQPage", mainEntity: FAQ.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })) },
);

export default function Home() {
  return (
    <>
      <JsonLd data={schema} />
      <Hero />
      <TaglineReveal />
      <AgentIntegrations />
      <WhyUs />
      <Demo />
      <WhatYouGet />
      <Comparison />
      <HowItWorks />
      <Problem />
      <Toolkit />
      <Engines />
      <FaqSection />
      <FinalCta />
    </>
  );
}
