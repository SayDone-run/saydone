import JSZip from "jszip";
import fs from "node:fs/promises";
import path from "node:path";

export type WordFieldKind = "content_control" | "legacy_field" | "blank_placeholder" | "table_cell";

export interface DetectedWordField {
  name: string;
  label: string;
  kind: WordFieldKind;
  type: "text" | "checkbox" | "dropdown" | "date" | "signature";
  options?: string[];
  currentValue?: string | boolean;
  isSignatureOrDeclaration: boolean;
}

export interface WordFormInspection {
  sourcePath: string;
  fields: DetectedWordField[];
  warnings: string[];
}

const DECLARATION_RE =
  /(?:sign|signature|attest|perjury|declar|certif|consent|agree|подпис|декларац|соглас|توقيع)/iu;

function xmlEscape(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function stripXmlTags(xml: string): string {
  return xml
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .trim();
}

export async function inspectWordForm(filePath: string): Promise<WordFormInspection> {
  const buf = await fs.readFile(filePath);
  const zip = await JSZip.loadAsync(buf);
  const docFile = zip.file("word/document.xml");
  if (!docFile) throw new Error("Invalid .docx file: missing word/document.xml");
  const xml = await docFile.async("string");

  const fields: DetectedWordField[] = [];
  const seen = new Set<string>();

  const pushField = (f: DetectedWordField) => {
    if (!f.name || seen.has(f.name)) return;
    seen.add(f.name);
    fields.push(f);
  };

  // 1. Content Controls (<w:sdt>...</w:sdt>)
  const sdtRe = /<w:sdt\b[^>]*>([\s\S]*?)<\/w:sdt>/g;
  let m: RegExpExecArray | null;
  let sdtSeq = 1;
  while ((m = sdtRe.exec(xml)) !== null) {
    const body = m[1];
    const tagM = body.match(/<w:tag\b[^>]*w:val="([^"]+)"/);
    const aliasM = body.match(/<w:alias\b[^>]*w:val="([^"]+)"/);
    const name = tagM?.[1] ?? aliasM?.[1] ?? `sdt_${sdtSeq++}`;
    const label = aliasM?.[1] ?? tagM?.[1] ?? name;
    const isCheckbox = /<w14:checkbox\b/i.test(body);
    const isDate = /<w:date\b/i.test(body);
    const isDropdown = /<w:dropDownList\b|<w:comboBox\b/i.test(body);
    const options: string[] = [];
    if (isDropdown) {
      const optRe = /<w:listItem\b[^>]*w:value="([^"]+)"/g;
      let om: RegExpExecArray | null;
      while ((om = optRe.exec(body)) !== null) options.push(om[1]);
    }
    const contentM = body.match(/<w:sdtContent\b[^>]*>([\s\S]*?)<\/w:sdtContent>/);
    const curText = contentM ? stripXmlTags(contentM[1]) : "";
    const checkedM = body.match(/<w14:checked\b[^>]*w14:val="([01])"/);

    const type = isCheckbox ? "checkbox" : isDate ? "date" : isDropdown ? "dropdown" : "text";
    pushField({
      name,
      label,
      kind: "content_control",
      type,
      options: options.length > 0 ? options : undefined,
      currentValue: isCheckbox ? checkedM?.[1] === "1" : curText,
      isSignatureOrDeclaration: DECLARATION_RE.test(`${name} ${label}`),
    });
  }

  // 2. Legacy Form Fields (<w:ffData>...</w:ffData>)
  const ffRe = /<w:ffData\b[^>]*>([\s\S]*?)<\/w:ffData>/g;
  let ffSeq = 1;
  while ((m = ffRe.exec(xml)) !== null) {
    const body = m[1];
    const nameM = body.match(/<w:name\b[^>]*w:val="([^"]+)"/);
    const name = nameM?.[1] ?? `legacy_${ffSeq++}`;
    const isCheckbox = /<w:checkBox\b/i.test(body);
    const isDropdown = /<w:ddList\b/i.test(body);
    const options: string[] = [];
    if (isDropdown) {
      const optRe = /<w:listEntry\b[^>]*w:val="([^"]+)"/g;
      let om: RegExpExecArray | null;
      while ((om = optRe.exec(body)) !== null) options.push(om[1]);
    }
    const defM = body.match(/<w:default\b[^>]*w:val="([^"]+)"/);
    pushField({
      name,
      label: name,
      kind: "legacy_field",
      type: isCheckbox ? "checkbox" : isDropdown ? "dropdown" : "text",
      options: options.length > 0 ? options : undefined,
      currentValue: isCheckbox ? defM?.[1] === "1" : (defM?.[1] ?? ""),
      isSignatureOrDeclaration: DECLARATION_RE.test(name),
    });
  }

  // 3. Inline blanks ("Label: _____" or "{{field}}") inside paragraphs
  const pRe = /<w:p\b[^>]*>([\s\S]*?)<\/w:p>/g;
  while ((m = pRe.exec(xml)) !== null) {
    const txt = stripXmlTags(m[1]);
    // {{placeholder}}
    const braceRe = /\{\{\s*([A-Za-zА-Яа-яЁё0-9_ .-]{1,50})\s*\}\}/gu;
    let bm: RegExpExecArray | null;
    while ((bm = braceRe.exec(txt)) !== null) {
      const name = (bm[1] ?? "").trim();
      pushField({
        name,
        label: name,
        kind: "blank_placeholder",
        type: "text",
        currentValue: "",
        isSignatureOrDeclaration: DECLARATION_RE.test(name),
      });
    }
    // "Label: _____"
    const underM = txt.match(/^([A-Za-zА-Яа-яЁё0-9 ()\/.-]{2,45})\s*:\s*_{3,}/u);
    if (underM) {
      const label = (underM[1] ?? "").trim();
      pushField({
        name: label,
        label,
        kind: "blank_placeholder",
        type: "text",
        currentValue: "",
        isSignatureOrDeclaration: DECLARATION_RE.test(label),
      });
    }
  }

  // 4. Table key-value rows (2-column label + empty value cell)
  const trRe = /<w:tr\b[^>]*>([\s\S]*?)<\/w:tr>/g;
  while ((m = trRe.exec(xml)) !== null) {
    const cells = m[1].match(/<w:tc\b[^>]*>[\s\S]*?<\/w:tc>/g) ?? [];
    if (cells.length >= 2) {
      const label = stripXmlTags(cells[0] ?? "").replace(/:$/, "").trim();
      const val = stripXmlTags(cells[1] ?? "");
      if (label.length >= 2 && label.length <= 60 && (val === "" || /^_{3,}$/.test(val))) {
        pushField({
          name: label,
          label,
          kind: "table_cell",
          type: "text",
          currentValue: "",
          isSignatureOrDeclaration: DECLARATION_RE.test(label),
        });
      }
    }
  }

  return { sourcePath: filePath, fields, warnings: [] };
}

export async function fillWordForm(input: {
  sourcePath: string;
  outputPath: string;
  values: Record<string, string | boolean>;
  explicitDeclarationConfirmed?: boolean;
}): Promise<{
  outputPath: string;
  filledFields: string[];
  skippedFields: Array<{ name: string; reason: string }>;
}> {
  const inspection = await inspectWordForm(input.sourcePath);
  const metaMap = new Map(inspection.fields.map((f) => [f.name, f]));

  const buf = await fs.readFile(input.sourcePath);
  const zip = await JSZip.loadAsync(buf);
  const docFile = zip.file("word/document.xml");
  if (!docFile) throw new Error("Invalid .docx file: missing word/document.xml");
  let xml = await docFile.async("string");

  const filledFields: string[] = [];
  const skippedFields: Array<{ name: string; reason: string }> = [];

  for (const [name, rawVal] of Object.entries(input.values)) {
    const meta = metaMap.get(name);
    if (!meta) {
      skippedFields.push({ name, reason: "Field not found in Word form" });
      continue;
    }
    if (meta.isSignatureOrDeclaration && !input.explicitDeclarationConfirmed) {
      skippedFields.push({
        name,
        reason: "Blocked: signature or legal declaration field requires explicit user decision",
      });
      continue;
    }

    const strVal = typeof rawVal === "boolean" ? (rawVal ? "☑" : "☐") : String(rawVal ?? "");
    const escaped = xmlEscape(strVal);

    if (meta.kind === "content_control") {
      let replaced = false;
      xml = xml.replace(/<w:sdt\b[^>]*>[\s\S]*?<\/w:sdt>/g, (block) => {
        const tagM = block.match(/<w:tag\b[^>]*w:val="([^"]+)"/);
        const aliasM = block.match(/<w:alias\b[^>]*w:val="([^"]+)"/);
        const bName = tagM?.[1] ?? aliasM?.[1] ?? "";
        if (bName !== name) return block;
        replaced = true;
        let updated = block;
        if (meta.type === "checkbox") {
          const checked = rawVal === true || String(rawVal).toLowerCase() === "true" || String(rawVal) === "1";
          updated = updated.replace(/(<w14:checked\b[^>]*w14:val=")[01](")/, `$1${checked ? "1" : "0"}$2`);
          updated = updated.replace(
            /(<w:sdtContent\b[^>]*>[\s\S]*?<w:t\b[^>]*>)([\s\S]*?)(<\/w:t>)/,
            `$1${checked ? "☒" : "☐"}$3`,
          );
        } else {
          if (/<w:sdtContent\b[^>]*>[\s\S]*?<w:t\b[^>]*>/.test(updated)) {
            updated = updated.replace(
              /(<w:sdtContent\b[^>]*>[\s\S]*?<w:t\b[^>]*>)([\s\S]*?)(<\/w:t>)/,
              `$1${escaped}$3`,
            );
          } else {
            updated = updated.replace(
              /(<w:sdtContent\b[^>]*>)([\s\S]*?)(<\/w:sdtContent>)/,
              `$1<w:r><w:t xml:space="preserve">${escaped}</w:t></w:r>$3`,
            );
          }
        }
        return updated;
      });
      if (replaced) filledFields.push(name);
      else skippedFields.push({ name, reason: "Content control XML block not matched" });
    } else if (meta.kind === "legacy_field") {
      // Replace the result run between separate and end fldChar after the named ffData
      const escName = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const re = new RegExp(
        `(<w:ffData\\b[^>]*>[\\s\\S]*?<w:name\\b[^>]*w:val="${escName}"[\\s\\S]*?<\\/w:ffData>[\\s\\S]*?<w:fldChar\\b[^>]*w:fldCharType="separate"[^>]*\\/>)([\\s\\S]*?)(<w:r[^>]*>[\\s\\S]*?<w:fldChar\\b[^>]*w:fldCharType="end")`,
      );
      if (re.test(xml)) {
        xml = xml.replace(re, `$1<w:r><w:t xml:space="preserve">${escaped}</w:t></w:r>$3`);
        filledFields.push(name);
      } else if (meta.type === "checkbox") {
        const checked = rawVal === true || String(rawVal).toLowerCase() === "true" || String(rawVal) === "1";
        const cbRe = new RegExp(
          `(<w:ffData\\b[^>]*>[\\s\\S]*?<w:name\\b[^>]*w:val="${escName}"[\\s\\S]*?<w:default\\b[^>]*w:val=")[01](")`,
        );
        if (cbRe.test(xml)) {
          xml = xml.replace(cbRe, `$1${checked ? "1" : "0"}$2`);
          filledFields.push(name);
        } else {
          skippedFields.push({ name, reason: "Legacy checkbox default element not found" });
        }
      } else {
        skippedFields.push({ name, reason: "Legacy field separate/end markers not found" });
      }
    } else if (meta.kind === "blank_placeholder") {
      const escName = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const braceRe = new RegExp(`\\{\\{\\s*${escName}\\s*\\}\\}`, "g");
      if (braceRe.test(xml)) {
        xml = xml.replace(braceRe, escaped);
        filledFields.push(name);
      } else {
        // Replace underline inside matching paragraph while preserving label
        let done = false;
        xml = xml.replace(/<w:p\b[^>]*>[\s\S]*?<\/w:p>/g, (pBlock) => {
          if (done) return pBlock;
          const plain = stripXmlTags(pBlock);
          if (plain.startsWith(name) && /_{3,}/.test(plain)) {
            done = true;
            return pBlock.replace(/_{3,}/, escaped);
          }
          return pBlock;
        });
        if (done) filledFields.push(name);
        else skippedFields.push({ name, reason: "Blank placeholder not matched in paragraph XML" });
      }
    } else if (meta.kind === "table_cell") {
      let done = false;
      xml = xml.replace(/<w:tr\b[^>]*>[\s\S]*?<\/w:tr>/g, (trBlock) => {
        if (done) return trBlock;
        const cells = trBlock.match(/<w:tc\b[^>]*>[\s\S]*?<\/w:tc>/g);
        if (!cells || cells.length < 2) return trBlock;
        const lbl = stripXmlTags(cells[0] ?? "").replace(/:$/, "").trim();
        if (lbl !== name) return trBlock;
        done = true;
        let secondCell = cells[1] ?? "";
        if (/<w:t\b[^>]*>[\s\S]*?<\/w:t>/.test(secondCell)) {
          secondCell = secondCell.replace(/(<w:t\b[^>]*>)([\s\S]*?)(<\/w:t>)/, `$1${escaped}$3`);
        } else if (/<w:p\b[^>]*\/>/.test(secondCell)) {
          secondCell = secondCell.replace(/<w:p\b[^>]*\/>/, `<w:p><w:r><w:t xml:space="preserve">${escaped}</w:t></w:r></w:p>`);
        } else {
          secondCell = secondCell.replace(/(<w:p\b[^>]*>)([\s\S]*?)(<\/w:p>)/, `$1$2<w:r><w:t xml:space="preserve">${escaped}</w:t></w:r>$3`);
        }
        return trBlock.replace(cells[1] ?? "", secondCell);
      });
      if (done) filledFields.push(name);
      else skippedFields.push({ name, reason: "Table key-value cell not matched" });
    }
  }

  zip.file("word/document.xml", xml);
  const outBuf = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
  await fs.mkdir(path.dirname(input.outputPath), { recursive: true });
  await fs.writeFile(input.outputPath, outBuf);

  return { outputPath: input.outputPath, filledFields, skippedFields };
}
