import { JsonLd } from "@/components/blocks/json-ld";
import { DocumentSection } from "@/components/sections/document";
import { guideSchema, pageMeta } from "@/lib/meta";

const ROUTE = "/guides/mcp-permissions";
const TITLE = "MCP permissions & firewall controls: Gridbolt";
const DESCRIPTION = "How Gridbolt's local MCP firewall shares connections with coding agents: constant-time bearer auth, read-only defaults, refused writes, row caps, and engine-specific protections.";

export const metadata = pageMeta(ROUTE, TITLE, DESCRIPTION);

export default function Page() {
  return (
    <>
      <JsonLd data={guideSchema(ROUTE, "Gridbolt MCP permissions & firewall controls", DESCRIPTION)} />
      <DocumentSection fragment="mcp-permissions" />
    </>
  );
}
