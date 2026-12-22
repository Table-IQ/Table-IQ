import { JsonLd } from "@/components/blocks/json-ld";
import { DocumentSection } from "@/components/sections/document";
import { pageMeta } from "@/lib/meta";
import { APP_ID, SITE, graph } from "@/lib/site";

const TITLE = "Gridbolt licensing: MIT License and third-party notices";
const DESCRIPTION = "Gridbolt application code is licensed under the MIT License with zero CLA required. Read the full license, third-party notices, and historical release policy.";

export const metadata = pageMeta("/license", TITLE, DESCRIPTION);

const schema = graph({
  "@type": "WebPage", name: "Gridbolt licensing", url: `${SITE}/license/`,
  description: "MIT License for Gridbolt-owned application code; third-party notices preserved.",
  about: { "@id": APP_ID },
});

export default function Page() {
  return (
    <>
      <JsonLd data={schema} />
      <DocumentSection fragment="license" />
    </>
  );
}
