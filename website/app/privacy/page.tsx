import { JsonLd } from "@/components/blocks/json-ld";
import { DocumentSection } from "@/components/sections/document";
import { pageMeta } from "@/lib/meta";
import { APP_ID, SITE, graph } from "@/lib/site";

const TITLE = "Gridbolt privacy policy: zero telemetry & optional updates";
const DESCRIPTION = "Gridbolt desktop app holds zero accounts and zero product telemetry. Read how the optional website release digest and opt-out GitHub version check work.";

export const metadata = pageMeta("/privacy", TITLE, DESCRIPTION);

const schema = graph({
  "@type": "WebPage",
  name: "Gridbolt privacy policy",
  url: `${SITE}/privacy/`,
  description: "Zero telemetry desktop app; optional, un-gated website release and security digest.",
  about: { "@id": APP_ID },
});

export default function Page() {
  return (
    <>
      <JsonLd data={schema} />
      <DocumentSection fragment="privacy" />
    </>
  );
}
