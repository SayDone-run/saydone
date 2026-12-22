# Third-Party Licenses

SayDone Desktop is licensed under the MIT License. All bundled runtime dependencies
use MIT, Apache-2.0, or BSD-compatible licenses (no GPL or AGPL libraries are bundled).

## Document, File, Conversion, and OCR Dependencies

| Package | Version | License | Role |
| --- | --- | --- | --- |
| `mammoth` | ^1.13.1 | BSD-2-Clause | DOCX/DOCM/DOTX text & HTML extraction |
| `docx` | ^9.19.0 | MIT | Creating DOCX documents |
| `jszip` | ^3.10.2 | MIT (dual MIT / GPL-3.0-or-later; used under MIT) | In-place OOXML editing (DOCX/DOCM/DOTX/PPTX/PPTM/PPSX) & ODF/VSDX reading |
| `exceljs` | ^4.4.0 | MIT | Creating, reading, and editing XLSX workbooks with styles & formulas |
| `xlsx` | ^0.18.5 | Apache-2.0 | Reading/converting XLS, XLSB, XLSM, XLTX, ODS, CSV, TSV |
| `pdfkit` | ^0.21.0 | MIT | Creating simple Unicode PDFs |
| `pdf-parse` (incl. `pdfjs-dist`, `@napi-rs/canvas`) | ^2.4.5 | Apache-2.0 / MIT | Extracting PDF text (incl. user-supplied passwords) & rendering PDF pages to images |
| `pdf-lib` | ^1.17.1 | MIT | Images-to-PDF, PDF merge, split, rotate, reorder, compression |
| `sharp` | ^0.35.6 | Apache-2.0 | Image conversion, resize, and compression (PNG, JPG, WebP, TIFF, GIF, SVG, AVIF, HEIC) |
| `bmp-js` | ^0.1.0 | MIT | BMP image decoding and encoding |
| `tesseract.js` | ^7.0.0 | Apache-2.0 | Local OCR (language data downloaded on demand at runtime) |
| `word-extractor` | ^1.0.4 | MIT | Reading legacy binary .doc files without LibreOffice |
| `pptxgenjs` | ^4.0.1 | MIT | Creating PowerPoint (.pptx) presentations |
| `marked` | ^18.4.2 | MIT | Markdown to HTML conversion |
| `fast-xml-parser` | ^5.12.1 | MIT | XML parsing and serialization |
| `officecrypto-tool` | ^0.0.19 | MIT | Decrypting password-protected Office files with user-supplied password |
| `mailparser` | ^3.15.7 | MIT | Reading Outlook/RFC822 .eml files and attachments |
| `@kenjiuno/msgreader` | ^1.29.0 | Apache-2.0 | Reading Outlook .msg files and attachments |
| `mdb-reader` | ^4.0.0 | MIT | Reading Microsoft Access .mdb/.accdb databases |

## Website Voice Previews

- **VoxCPM2** (Apache-2.0, OpenBMB): the previews in `public/audio` were generated with this model. The model is not bundled.

## Optional System Software (Not Bundled)

- **LibreOffice** (MPL-2.0): If already installed on the user's computer, SayDone can invoke `soffice` in headless mode (isolated profile, macros disabled) for high-fidelity Office/OpenDocument conversions. LibreOffice is never bundled in SayDone installers.
