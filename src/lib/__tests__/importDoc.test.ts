import { beforeEach, describe, expect, it } from "vitest";
import JSZip from "jszip";
import { importDocument } from "@/lib/importDoc";
import { clearAllData } from "@/lib/db/localStore";

async function zipFile(files: Record<string, string>, name: string, type: string): Promise<File> {
  const zip = new JSZip();
  for (const [path, content] of Object.entries(files)) zip.file(path, content);
  const blob = await zip.generateAsync({ type: "blob" });
  return new File([blob], name, { type });
}

const CONTAINER_XML = `<?xml version="1.0"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles>
</container>`;

beforeEach(async () => {
  await clearAllData();
});

describe("EPUB import", () => {
  it("resolves percent-encoded and fragment manifest hrefs", async () => {
    const opf = `<?xml version="1.0"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:title>Href Fixture</dc:title>
    <dc:creator>Fixture Author</dc:creator>
  </metadata>
  <manifest>
    <item id="c1" href="ch%20one.xhtml" media-type="application/xhtml+xml"/>
    <item id="c2" href="./ch2.xhtml#top" media-type="application/xhtml+xml"/>
  </manifest>
  <spine><itemref idref="c1"/><itemref idref="c2"/></spine>
</package>`;

    const file = await zipFile(
      {
        "META-INF/container.xml": CONTAINER_XML,
        "OEBPS/content.opf": opf,
        "OEBPS/ch one.xhtml": `<html xmlns="http://www.w3.org/1999/xhtml"><body><h1>Encoded Chapter</h1><p>First body paragraph.</p></body></html>`,
        "OEBPS/ch2.xhtml": `<html xmlns="http://www.w3.org/1999/xhtml"><body><h1>Fragment Chapter</h1><p>Second body paragraph.</p></body></html>`,
      },
      "href-fixture.epub",
      "application/epub+zip",
    );

    const result = await importDocument(file);
    expect(result.document.format).toBe("epub");
    expect(result.document.fullText).toContain("Encoded Chapter");
    expect(result.document.fullText).toContain("Fragment Chapter");
    expect(result.document.fullText).toContain("First body paragraph.");
    expect(result.document.chapters).toHaveLength(2);
    expect(result.document.title).toBe("Href Fixture");
  });

  it("rejects manifest hrefs that escape the archive root", async () => {
    // JSZip sanitizes "../" entry names on load, so the traversal attempt is
    // exercised through the OPF href resolver instead.
    const opf = `<?xml version="1.0"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Escape</dc:title></metadata>
  <manifest>
    <item id="c1" href="../../outside.xhtml" media-type="application/xhtml+xml"/>
  </manifest>
  <spine><itemref idref="c1"/></spine>
</package>`;
    const file = await zipFile(
      {
        "META-INF/container.xml": CONTAINER_XML,
        "OEBPS/content.opf": opf,
      },
      "evil.epub",
      "application/epub+zip",
    );
    await expect(importDocument(file)).rejects.toThrow(/Unsafe archive path/);
  });

  it("rejects absolute-path entries", async () => {
    const zip = new JSZip();
    zip.file("/etc/passwd", "nope");
    zip.file("META-INF/container.xml", CONTAINER_XML);
    const blob = await zip.generateAsync({ type: "blob" });
    const file = new File([blob], "absolute.epub", { type: "application/epub+zip" });
    await expect(importDocument(file)).rejects.toThrow(/Unsafe archive path/);
  });
});
