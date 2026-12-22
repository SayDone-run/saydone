import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import JSZip from "jszip";
import * as XLSX from "xlsx";
import { PDFDocument } from "pdf-lib";
import { PDFParse } from "pdf-parse";
import mammoth from "mammoth";
import { describe, expect, it } from "vitest";
import { NativeOsEngine } from "../src/main/os/engine";
import { findLibreOfficeBinary } from "../src/main/files/convert/libreoffice";

// eslint-disable-next-line @typescript-eslint/no-var-requires
const officeCrypto = require("officecrypto-tool") as {
  encrypt: (input: Buffer, options: { password: string }) => Promise<Buffer>;
};

async function makeTmpDir(prefix = "saydone-conv-test-"): Promise<string> {
  return fs.mkdtemp(path.join(os.tmpdir(), prefix));
}

async function createSamplePng(filePath: string, width = 320, height = 180, text?: string): Promise<void> {
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="' +
    width +
    '" height="' +
    height +
    '">' +
    '<rect width="100%" height="100%" fill="#ffffff"/>' +
    (text
      ? '<text x="24" y="' +
        Math.round(height / 2 + 10) +
        '" font-family="DejaVu Sans, Arial, sans-serif" font-size="36" fill="#000000">' +
        text +
        "</text>"
      : '<circle cx="80" cy="90" r="50" fill="#2244aa"/>') +
    "</svg>";
  await sharp(Buffer.from(svg)).png().toFile(filePath);
}

describe("Nested folders, format conversions, Office/MS formats, PDFs, resize, OCR, and passwords", () => {
  it("creates nested folder trees in a single fs_mkdir call and supports undo", async () => {
    const tmpDir = await makeTmpDir();
    try {
      const engine = new NativeOsEngine({ platform: process.platform, backupRoot: path.join(tmpDir, "_bk") });
      const res = await engine.dispatch({
        id: "mk-tree",
        tool: "fs_mkdir",
        payload: {
          basePath: tmpDir,
          folders: ["Clients/2026/Contracts", "Clients/2026/Invoices", "Archive/Q4"],
        },
      });
      expect(res.status).toBe("executed");
      const out = res.output as { createdPaths: string[] };
      expect(out.createdPaths).toHaveLength(3);
      for (const p of out.createdPaths) {
        expect((await fs.stat(p)).isDirectory()).toBe(true);
      }

      const undone = await engine.dispatch({ id: "u-mk", tool: "fs_undo", payload: {} });
      expect(undone.status).toBe("executed");
      await expect(fs.stat(path.join(tmpDir, "Archive/Q4"))).rejects.toThrow();
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it("converts spreadsheets & data across xls, xlsx, ods, csv, tsv, json, xml preserving content", async () => {
    const tmpDir = await makeTmpDir();
    try {
      const engine = new NativeOsEngine({ platform: process.platform, backupRoot: path.join(tmpDir, "_bk") });

      // Generate a real legacy binary .xls file using SheetJS BIFF8
      const wb = XLSX.utils.book_new();
      const ws = XLSX.utils.aoa_to_sheet([
        ["Product", "Qty", "Price"],
        ["Widget", 4, 25],
        ["Gadget", 2, 50],
      ]);
      XLSX.utils.book_append_sheet(wb, ws, "Sales");
      const xlsPath = path.join(tmpDir, "legacy.xls");
      await fs.writeFile(xlsPath, XLSX.write(wb, { type: "buffer", bookType: "biff8" }) as Buffer);

      // Read legacy .xls directly (no LibreOffice needed!)
      const readXls = await engine.dispatch({ id: "r-xls", tool: "fs_read_document", payload: { path: xlsPath } });
      expect(readXls.status).toBe("executed");
      expect((readXls.output as { content: string }).content).toContain("Widget");
      expect((readXls.output as { content: string }).content).toContain("50");

      // Convert .xls -> .xlsx -> .csv -> .tsv -> .json -> .xml -> .ods
      const xlsxPath = path.join(tmpDir, "modern.xlsx");
      const csvPath = path.join(tmpDir, "table.csv");
      const tsvPath = path.join(tmpDir, "table.tsv");
      const jsonPath = path.join(tmpDir, "table.json");
      const xmlPath = path.join(tmpDir, "table.xml");
      const odsPath = path.join(tmpDir, "table.ods");

      expect((await engine.dispatch({ id: "c1", tool: "fs_convert", payload: { source: xlsPath, destination: xlsxPath } })).status).toBe("executed");
      expect((await engine.dispatch({ id: "c2", tool: "fs_convert", payload: { source: xlsxPath, destination: csvPath } })).status).toBe("executed");
      expect((await engine.dispatch({ id: "c3", tool: "fs_convert", payload: { source: csvPath, destination: tsvPath } })).status).toBe("executed");
      expect((await engine.dispatch({ id: "c4", tool: "fs_convert", payload: { source: tsvPath, destination: jsonPath } })).status).toBe("executed");
      expect((await engine.dispatch({ id: "c5", tool: "fs_convert", payload: { source: jsonPath, destination: xmlPath } })).status).toBe("executed");
      expect((await engine.dispatch({ id: "c6", tool: "fs_convert", payload: { source: xlsxPath, destination: odsPath } })).status).toBe("executed");

      // Independently reopen outputs and verify content survived round trips
      const parsedJson = JSON.parse(await fs.readFile(jsonPath, "utf8")) as Array<Record<string, unknown>>;
      expect(parsedJson[0].Product).toBe("Widget");
      expect(Number(parsedJson[1].Price)).toBe(50);

      const xmlContent = await fs.readFile(xmlPath, "utf8");
      expect(xmlContent).toContain("<Product>Widget</Product>");

      const readOds = await engine.dispatch({ id: "r-ods", tool: "fs_read_document", payload: { path: odsPath } });
      expect(readOds.status).toBe("executed");
      expect((readOds.output as { content: string }).content).toContain("Gadget");

      // Never overwrite existing destination without confirmation
      const overwriteGuard = await engine.dispatch({ id: "c-ow", tool: "fs_convert", payload: { source: xlsPath, destination: xlsxPath } });
      expect(overwriteGuard.status).toBe("needs_confirm");
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it("converts documents (md <-> html, docx -> html/pdf, pdf -> docx with loss warning) and handles missing LibreOffice cleanly", async () => {
    const tmpDir = await makeTmpDir();
    try {
      const engine = new NativeOsEngine({ platform: process.platform, backupRoot: path.join(tmpDir, "_bk") });

      // md -> html -> md
      const mdPath = path.join(tmpDir, "spec.md");
      const htmlPath = path.join(tmpDir, "spec.html");
      const mdBackPath = path.join(tmpDir, "spec-back.md");
      await fs.writeFile(mdPath, "# Business Plan\n\nTarget revenue: 500000 EUR.\n", "utf8");

      expect((await engine.dispatch({ id: "d1", tool: "fs_convert", payload: { source: mdPath, destination: htmlPath } })).status).toBe("executed");
      expect(await fs.readFile(htmlPath, "utf8")).toContain("<h1>Business Plan</h1>");

      expect((await engine.dispatch({ id: "d2", tool: "fs_convert", payload: { source: htmlPath, destination: mdBackPath } })).status).toBe("executed");
      expect(await fs.readFile(mdBackPath, "utf8")).toContain("# Business Plan");

      // docx -> pdf (LibreOffice if present) -> docx (with plain-word layout loss warning)
      const docxPath = path.join(tmpDir, "memo.docx");
      const pdfPath = path.join(tmpDir, "memo.pdf");
      const docxFromPdf = path.join(tmpDir, "memo-from-pdf.docx");
      await engine.dispatch({
        id: "d3",
        tool: "fs_create_document",
        payload: { path: docxPath, title: "Quarterly Memo", paragraphs: ["Net margin reached 18.5%."] },
      });

      if (findLibreOfficeBinary()) {
        const toPdf = await engine.dispatch({ id: "d4", tool: "fs_convert", payload: { source: docxPath, destination: pdfPath } });
        expect(toPdf.status).toBe("executed");
        const parser = new PDFParse({ data: await fs.readFile(pdfPath) });
        const pdfText = (await parser.getText()).text;
        await parser.destroy();
        expect(pdfText).toContain("Quarterly Memo");
        expect(pdfText).toContain("18.5%");

        const toDocx = await engine.dispatch({ id: "d5", tool: "fs_convert", payload: { source: pdfPath, destination: docxFromPdf } });
        expect(toDocx.status).toBe("executed");
        const convOut = toDocx.output as { losses: string[] };
        expect(convOut.losses.join(" ")).toMatch(/layout/i);
        const extracted = await mammoth.extractRawText({ path: docxFromPdf });
        expect(extracted.value).toContain("18.5%");
      }

      // Test no-LibreOffice honest explanation
      const prevLo = process.env.SAYDONE_LIBREOFFICE_BIN;
      process.env.SAYDONE_LIBREOFFICE_BIN = "none";
      try {
        const noLo = await engine.dispatch({
          id: "d6",
          tool: "fs_convert",
          payload: { source: docxPath, destination: path.join(tmpDir, "no-lo.odt") },
        });
        expect(noLo.status).toBe("error");
        expect(noLo.error).toMatch(/LibreOffice/i);
      } finally {
        if (prevLo === undefined) delete process.env.SAYDONE_LIBREOFFICE_BIN;
        else process.env.SAYDONE_LIBREOFFICE_BIN = prevLo;
      }
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it("creates, edits, reads, and converts PowerPoint (.pptx) and preserves macros in .docm/.pptm while warning on .xlsm edits", async () => {
    const tmpDir = await makeTmpDir();
    try {
      const engine = new NativeOsEngine({ platform: process.platform, backupRoot: path.join(tmpDir, "_bk") });
      const pptxPath = path.join(tmpDir, "deck.pptx");

      // Create .pptx
      const created = await engine.dispatch({
        id: "pp1",
        tool: "fs_create_document",
        payload: {
          path: pptxPath,
          slides: [
            { title: "Q4 Strategy", bullets: ["Expand EU sales", "Launch v2"] },
            { title: "Финансовый план", paragraphs: ["Выручка 2026: 1.2M EUR"] },
          ],
        },
      });
      expect(created.status).toBe("executed");

      // Edit .pptx in place (replace + append_slide)
      const rep = await engine.dispatch({
        id: "pp2",
        tool: "fs_edit_document",
        payload: { path: pptxPath, mode: "replace", find: "Launch v2", replace: "Launch v3" },
      });
      expect(rep.status).toBe("executed");

      const appSlide = await engine.dispatch({
        id: "pp3",
        tool: "fs_edit_document",
        payload: { path: pptxPath, mode: "append_slide", slideTitle: "Next Steps", content: "Sign partner contracts" },
      });
      expect(appSlide.status).toBe("executed");

      if (findLibreOfficeBinary()) {
        const pptxToPdf = await engine.dispatch({ id: "pp-pdf", tool: "fs_convert", payload: { source: pptxPath, destination: path.join(tmpDir, "deck.pdf") } });
        expect(pptxToPdf.status).toBe("executed");
        expect((await PDFDocument.load(await fs.readFile(path.join(tmpDir, "deck.pdf")))).getPageCount()).toBe(3);
      }

      const readDeck = await engine.dispatch({ id: "pp4", tool: "fs_read_document", payload: { path: pptxPath } });
      expect(readDeck.status).toBe("executed");
      const deckOut = readDeck.output as { content: string; slideCount: number };
      expect(deckOut.slideCount).toBe(3);
      expect(deckOut.content).toContain("Launch v3");
      expect(deckOut.content).toContain("Выручка 2026");
      expect(deckOut.content).toContain("Sign partner contracts");

      // .docm with vbaProject.bin: in-place edit preserves macros without executing them
      const docmPath = path.join(tmpDir, "macro.docm");
      await engine.dispatch({
        id: "dm1",
        tool: "fs_create_document",
        payload: { path: docmPath.replace(/\.docm$/, ".docx"), paragraphs: ["Macro document text"] },
      });
      const baseZip = await JSZip.loadAsync(await fs.readFile(docmPath.replace(/\.docm$/, ".docx")));
      baseZip.file("word/vbaProject.bin", Buffer.from("FAKE_VBA_PAYLOAD"));
      await fs.writeFile(docmPath, await baseZip.generateAsync({ type: "nodebuffer" }));

      const editDocm = await engine.dispatch({
        id: "dm2",
        tool: "fs_edit_document",
        payload: { path: docmPath, mode: "append", content: "Appended safely" },
      });
      expect(editDocm.status).toBe("executed");
      const afterZip = await JSZip.loadAsync(await fs.readFile(docmPath));
      expect(afterZip.file("word/vbaProject.bin")).not.toBeNull();

      // .xlsm with vbaProject.bin: warns & pauses at Confirm before ExcelJS save would drop macros
      const xlsmPath = path.join(tmpDir, "budget.xlsm");
      await engine.dispatch({
        id: "xm1",
        tool: "fs_create_document",
        payload: { path: xlsmPath.replace(/\.xlsm$/, ".xlsx"), rows: [["A", 1]] },
      });
      const xlZip = await JSZip.loadAsync(await fs.readFile(xlsmPath.replace(/\.xlsm$/, ".xlsx")));
      xlZip.file("xl/vbaProject.bin", Buffer.from("FAKE_VBA_EXCEL"));
      await fs.writeFile(xlsmPath, await xlZip.generateAsync({ type: "nodebuffer" }));

      const editXlsm = await engine.dispatch({
        id: "xm2",
        tool: "fs_edit_document",
        payload: { path: xlsmPath, mode: "set_cells", cells: [{ cell: "B1", value: 2 }] },
      });
      expect(editXlsm.status).toBe("needs_confirm");
      expect(editXlsm.proposedAction?.summary).toMatch(/VBA macros/i);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it("reads Outlook .eml with attachments, Visio .vsdx, and gives honest gap errors for .one and .pst", async () => {
    const tmpDir = await makeTmpDir();
    try {
      const engine = new NativeOsEngine({ platform: process.platform, backupRoot: path.join(tmpDir, "_bk") });

      // Real RFC822 .eml with attachment
      const emlPath = path.join(tmpDir, "invoice.eml");
      const emlRaw = [
        "From: billing@example.com",
        "To: client@example.com",
        "Subject: Invoice #442",
        "MIME-Version: 1.0",
        'Content-Type: multipart/mixed; boundary="BOUND"',
        "",
        "--BOUND",
        "Content-Type: text/plain; charset=utf-8",
        "",
        "Please find invoice #442 attached.",
        "--BOUND",
        'Content-Type: text/plain; name="details.txt"',
        'Content-Disposition: attachment; filename="details.txt"',
        "",
        "Line 1: Consulting 900 EUR",
        "--BOUND--",
      ].join("\r\n");
      await fs.writeFile(emlPath, emlRaw, "utf8");

      const attDir = path.join(tmpDir, "extracted");
      const emlRes = await engine.dispatch({
        id: "eml1",
        tool: "fs_read_document",
        payload: { path: emlPath, extractAttachmentsDir: attDir },
      });
      expect(emlRes.status).toBe("executed");
      const emlOut = emlRes.output as { content: string; attachments: Array<{ filename: string; savedPath?: string }> };
      expect(emlOut.content).toContain("Invoice #442");
      expect(emlOut.attachments[0].filename).toBe("details.txt");
      expect(await fs.readFile(path.join(attDir, "details.txt"), "utf8")).toContain("900 EUR");

      // Minimal Visio .vsdx OOXML zip
      const vsdxZip = new JSZip();
      vsdxZip.file(
        "visio/pages/page1.xml",
        '<?xml version="1.0" encoding="UTF-8"?><PageContents><Shapes><Shape ID="1"><Text>API Gateway</Text></Shape><Shape ID="2"><Text>Database Cluster</Text></Shape></Shapes></PageContents>',
      );
      const vsdxPath = path.join(tmpDir, "arch.vsdx");
      await fs.writeFile(vsdxPath, await vsdxZip.generateAsync({ type: "nodebuffer" }));
      const vsdxRes = await engine.dispatch({ id: "v1", tool: "fs_read_document", payload: { path: vsdxPath } });
      expect(vsdxRes.status).toBe("executed");
      expect((vsdxRes.output as { content: string }).content).toContain("API Gateway");
      expect((vsdxRes.output as { content: string }).content).toContain("Database Cluster");

      // Honest gap messages for .one and .pst
      const onePath = path.join(tmpDir, "notes.one");
      const pstPath = path.join(tmpDir, "mailbox.pst");
      await fs.writeFile(onePath, "stub", "utf8");
      await fs.writeFile(pstPath, "stub", "utf8");
      const oneRes = await engine.dispatch({ id: "g1", tool: "fs_read_document", payload: { path: onePath } });
      expect(oneRes.status).toBe("error");
      expect(oneRes.error).toMatch(/OneNote.*not supported/i);
      const pstRes = await engine.dispatch({ id: "g2", tool: "fs_read_document", payload: { path: pstPath } });
      expect(pstRes.status).toBe("error");
      expect(pstRes.error).toMatch(/Outlook mailbox archives.*not supported/i);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it("converts images (png/jpg/webp/tiff/bmp/gif/avif/svg), builds images->PDF, PDF->images, and merge/split/rotate/reorder PDFs", async () => {
    const tmpDir = await makeTmpDir();
    try {
      const engine = new NativeOsEngine({ platform: process.platform, backupRoot: path.join(tmpDir, "_bk") });
      const png1 = path.join(tmpDir, "p1.png");
      const png2 = path.join(tmpDir, "p2.png");
      await createSamplePng(png1, 300, 200, "PAGE ONE");
      await createSamplePng(png2, 200, 300, "PAGE TWO");

      // Image format conversions
      for (const ext of [".jpg", ".webp", ".tiff", ".bmp", ".gif", ".avif"]) {
        const dst = path.join(tmpDir, "out" + ext);
        const r = await engine.dispatch({ id: "img-" + ext, tool: "fs_convert", payload: { source: png1, destination: dst } });
        expect(r.status, "convert png -> " + ext).toBe("executed");
        expect((await fs.stat(dst)).size).toBeGreaterThan(50);
      }
      // BMP round-trip back to PNG
      const bmpToPng = await engine.dispatch({
        id: "bmp-rt",
        tool: "fs_convert",
        payload: { source: path.join(tmpDir, "out.bmp"), destination: path.join(tmpDir, "from-bmp.png") },
      });
      expect(bmpToPng.status).toBe("executed");
      const bmpMeta = await sharp(path.join(tmpDir, "from-bmp.png")).metadata();
      expect(bmpMeta.width).toBe(300);
      expect(bmpMeta.height).toBe(200);

      // Raster -> SVG honestly refused
      const toSvg = await engine.dispatch({
        id: "no-svg",
        tool: "fs_convert",
        payload: { source: png1, destination: path.join(tmpDir, "nope.svg") },
      });
      expect(toSvg.status).toBe("error");
      expect(toSvg.error).toMatch(/vector \.svg is not supported/i);

      // Photos -> PDF (order, A4, landscape, margin)
      const albumPdf = path.join(tmpDir, "album.pdf");
      const imgPdf = await engine.dispatch({
        id: "i2p",
        tool: "fs_images_to_pdf",
        payload: {
          imagePaths: [png1, png2],
          destination: albumPdf,
          pageSize: "A4",
          orientation: "landscape",
          marginPt: 30,
        },
      });
      expect(imgPdf.status).toBe("executed");
      const loadedAlbum = await PDFDocument.load(await fs.readFile(albumPdf));
      expect(loadedAlbum.getPageCount()).toBe(2);
      expect(loadedAlbum.getPage(0).getWidth()).toBeGreaterThan(loadedAlbum.getPage(0).getHeight());

      // PDF -> images
      const renderedDir = path.join(tmpDir, "pages");
      const p2i = await engine.dispatch({
        id: "p2i",
        tool: "fs_pdf_to_images",
        payload: { source: albumPdf, outputDir: renderedDir, format: "png", scale: 1.0 },
      });
      expect(p2i.status).toBe("executed");
      const p2iOut = p2i.output as { files: string[] };
      expect(p2iOut.files).toHaveLength(2);
      expect((await sharp(p2iOut.files[0]).metadata()).width).toBeGreaterThan(100);

      // Merge, Rotate, Reorder, Split PDFs
      const pdfA = path.join(tmpDir, "a.pdf");
      const pdfB = path.join(tmpDir, "b.pdf");
      await engine.dispatch({ id: "pa", tool: "fs_create_document", payload: { path: pdfA, content: "Alpha Page" } });
      await engine.dispatch({ id: "pb", tool: "fs_create_document", payload: { path: pdfB, content: "Beta Page" } });

      const merged = path.join(tmpDir, "merged.pdf");
      expect((await engine.dispatch({ id: "pm", tool: "fs_pdf_ops", payload: { operation: "merge", sourcePaths: [pdfA, pdfB], destination: merged } })).status).toBe("executed");
      expect((await PDFDocument.load(await fs.readFile(merged))).getPageCount()).toBe(2);

      const reordered = path.join(tmpDir, "reordered.pdf");
      expect((await engine.dispatch({ id: "pr", tool: "fs_pdf_ops", payload: { operation: "reorder", source: merged, destination: reordered, order: [2, 1] } })).status).toBe("executed");
      const parserRe = new PDFParse({ data: await fs.readFile(reordered) });
      const reText = (await parserRe.getText({ first: 1, last: 1 })).text;
      await parserRe.destroy();
      expect(reText).toContain("Beta Page");

      const rotated = path.join(tmpDir, "rotated.pdf");
      expect((await engine.dispatch({ id: "prot", tool: "fs_pdf_ops", payload: { operation: "rotate", source: reordered, destination: rotated, angle: 90, pages: [1] } })).status).toBe("executed");
      expect((await PDFDocument.load(await fs.readFile(rotated))).getPage(0).getRotation().angle).toBe(90);

      const splitDir = path.join(tmpDir, "split");
      const splitRes = await engine.dispatch({ id: "ps", tool: "fs_pdf_ops", payload: { operation: "split", source: merged, outputDir: splitDir, pagesPerFile: 1 } });
      expect(splitRes.status).toBe("executed");
      expect((splitRes.output as { outputs: string[] }).outputs).toHaveLength(2);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it("resizes images smaller & larger, compresses under a byte limit, and reports honestly when target cannot be met", async () => {
    const tmpDir = await makeTmpDir();
    try {
      const engine = new NativeOsEngine({ platform: process.platform, backupRoot: path.join(tmpDir, "_bk") });
      // Create a noisy 1200x900 PNG (~several hundred KB)
      const raw = Buffer.alloc(1200 * 900 * 3);
      for (let i = 0; i < raw.length; i++) raw[i] = (i * 37) % 251;
      const bigImg = path.join(tmpDir, "photo.png");
      await sharp(raw, { raw: { width: 1200, height: 900, channels: 3 } }).png().toFile(bigImg);

      // Resize larger (width: 1600)
      const bigger = path.join(tmpDir, "bigger.png");
      expect((await engine.dispatch({ id: "rz1", tool: "fs_resize_compress", payload: { source: bigImg, destination: bigger, width: 1600 } })).status).toBe("executed");
      expect((await sharp(bigger).metadata()).width).toBe(1600);

      // Compress under 25 KB as JPG
      const smallJpg = path.join(tmpDir, "under25k.jpg");
      const compRes = await engine.dispatch({
        id: "rz2",
        tool: "fs_resize_compress",
        payload: { source: bigImg, destination: smallJpg, maxSizeBytes: 25 * 1024 },
      });
      expect(compRes.status).toBe("executed");
      const compOut = compRes.output as { resultBytes: number; targetMet: boolean };
      expect(compOut.targetMet).toBe(true);
      expect(compOut.resultBytes).toBeLessThanOrEqual(25 * 1024);

      // Impossible target (100 bytes) reported honestly
      const impossible = path.join(tmpDir, "impossible.jpg");
      const impRes = await engine.dispatch({
        id: "rz3",
        tool: "fs_resize_compress",
        payload: { source: bigImg, destination: impossible, maxSizeBytes: 100 },
      });
      expect(impRes.status).toBe("executed");
      const impOut = impRes.output as { targetMet: boolean; note?: string };
      expect(impOut.targetMet).toBe(false);
      expect(impOut.note).toMatch(/Could not reach target/i);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it("opens password-protected DOCX only with user-supplied one-time password, never cracking or leaking it", async () => {
    const tmpDir = await makeTmpDir();
    try {
      const engine = new NativeOsEngine({ platform: process.platform, backupRoot: path.join(tmpDir, "_bk") });
      const plainDocx = path.join(tmpDir, "plain.docx");
      const lockedDocx = path.join(tmpDir, "secret.docx");

      await engine.dispatch({
        id: "pw0",
        tool: "fs_create_document",
        payload: { path: plainDocx, paragraphs: ["Top secret board resolution: APPROVED-2026"] },
      });
      const encryptedBuf = await officeCrypto.encrypt(await fs.readFile(plainDocx), { password: "UserSuppliedPass!99" });
      await fs.writeFile(lockedDocx, encryptedBuf);

      // Without password -> refused cleanly
      const noPw = await engine.dispatch({ id: "pw1", tool: "fs_read_document", payload: { path: lockedDocx } });
      expect(noPw.status).toBe("error");
      expect(noPw.error).toMatch(/password-protected/i);

      // Wrong password -> refused cleanly
      engine.fileOps.passwordVault.supplyPassword(lockedDocx, "wrong-pass");
      const wrongPw = await engine.dispatch({ id: "pw2", tool: "fs_read_document", payload: { path: lockedDocx } });
      expect(wrongPw.status).toBe("error");
      expect(wrongPw.error).toMatch(/incorrect password/i);

      // Correct one-time password -> opens, never leaks password in output, and is consumed
      engine.fileOps.passwordVault.supplyPassword(lockedDocx, "UserSuppliedPass!99");
      const okPw = await engine.dispatch({ id: "pw3", tool: "fs_read_document", payload: { path: lockedDocx } });
      expect(okPw.status).toBe("executed");
      const serialized = JSON.stringify(okPw.output);
      expect(serialized).toContain("APPROVED-2026");
      expect(serialized).not.toContain("UserSuppliedPass!99");

      // Second read without re-supplying fails (password was one-time, never stored)
      const secondTry = await engine.dispatch({ id: "pw4", tool: "fs_read_document", payload: { path: lockedDocx } });
      expect(secondTry.status).toBe("error");
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it("runs local OCR on English & Russian scans and flags low-confidence blank scans", async () => {
    const tmpDir = await makeTmpDir();
    try {
      const engine = new NativeOsEngine({ platform: process.platform, backupRoot: path.join(tmpDir, "_bk") });
      const scanEn = path.join(tmpDir, "scan-en.png");
      const scanRu = path.join(tmpDir, "scan-ru.png");
      const blankScan = path.join(tmpDir, "blank.png");

      await createSamplePng(scanEn, 640, 140, "INVOICE TOTAL 450 USD");
      await createSamplePng(scanRu, 640, 140, "ДОГОВОР СУММА 900");
      await sharp({ create: { width: 300, height: 100, channels: 3, background: { r: 255, g: 255, b: 255 } } })
        .png()
        .toFile(blankScan);

      const ocrEn = await engine.dispatch({
        id: "ocr1",
        tool: "fs_ocr",
        payload: { path: scanEn, languages: "eng" },
      });
      expect(ocrEn.status).toBe("executed");
      expect((ocrEn.output as { text: string }).text.toUpperCase()).toContain("INVOICE");
      expect((ocrEn.output as { text: string }).text).toContain("450");

      const ocrRu = await engine.dispatch({
        id: "ocr2",
        tool: "fs_ocr",
        payload: { path: scanRu, languages: "rus" },
      });
      expect(ocrRu.status).toBe("executed");
      expect((ocrRu.output as { text: string }).text.toUpperCase()).toContain("ДОГОВОР");

      // Blank scan flags lowConfidence cleanly instead of guessing
      const ocrBlank = await engine.dispatch({
        id: "ocr3",
        tool: "fs_ocr",
        payload: { path: blankScan, languages: "eng" },
      });
      expect(ocrBlank.status).toBe("executed");
      const blankOut = ocrBlank.output as { lowConfidence: boolean; warning?: string };
      expect(blankOut.lowConfidence).toBe(true);
      expect(blankOut.warning).toMatch(/Low OCR confidence/i);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  }, 60000);

  it("reads a scanned page inside an ordinary PDF and a photo lying on its side", async () => {
    const tmpDir = await makeTmpDir();
    try {
      const engine = new NativeOsEngine({ platform: process.platform, backupRoot: path.join(tmpDir, "_bk") });
      const picture = path.join(tmpDir, "page.png");
      await createSamplePng(picture, 900, 200, "INVOICE TOTAL 450 USD");
      const page = await sharp(picture).extend({ top: 300, bottom: 700, left: 100, right: 100, background: "#fff" }).flatten({ background: "#fff" }).png().toBuffer();

      const pdf = await PDFDocument.create();
      pdf.addPage([600, 800]).drawText("Ordinary first page", { x: 50, y: 700 });
      const img = await pdf.embedPng(page);
      pdf.addPage([600, 600]).drawImage(img, { x: 0, y: 0, width: 600, height: (600 * img.height) / img.width });
      const mixed = path.join(tmpDir, "mixed.pdf");
      await fs.writeFile(mixed, await pdf.save());
      const res = await engine.dispatch({ id: "1", tool: "fs_read_document", payload: { path: mixed, languages: "eng" } });
      expect(res.status).toBe("executed");
      const out = res.output as { content: string; readFromPicture: { pages: number[] } };
      expect(out.content).toMatch(/Page 1 ---\s+Ordinary first page[\s\S]+Page 2 ---[\s\S]*INVOICE TOTAL 450 USD/);
      expect(out.readFromPicture.pages).toEqual([2]);

      const side = path.join(tmpDir, "side.jpg");
      await sharp(page).rotate(90).jpeg().toFile(side);
      const photo = await engine.dispatch({ id: "2", tool: "fs_read_document", payload: { path: side, languages: "eng" } });
      expect((photo.output as { content: string }).content).toContain("450 USD");
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  }, 60000);
});
