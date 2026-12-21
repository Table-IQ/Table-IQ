import { JsonLd } from "@/components/blocks/json-ld";
import { DocumentSection } from "@/components/sections/document";
import { guideSchema, pageMeta } from "@/lib/meta";

const ROUTE = "/guides/postgres-investigation";
const TITLE = "Investigate a Postgres issue with MCP: Gridbolt";
const DESCRIPTION = "Connect Claude Code or Cursor to Gridbolt's local MCP firewall, investigate unshipped paid orders in Postgres with a read-only role, and watch a blocked write in MCP Activity.";

export const metadata = pageMeta(ROUTE, TITLE, DESCRIPTION);

export default function Page() {
  return (
    <>
      <JsonLd data={guideSchema(ROUTE, "Investigate a Postgres data issue with Gridbolt", DESCRIPTION)} />
      <DocumentSection fragment="postgres-investigation" />
    </>
  );
}
