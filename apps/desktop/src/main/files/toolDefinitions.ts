import type { ToolDefinition } from "../llm/provider";

export const FILE_DOCUMENT_TOOLS: ToolDefinition[] = [
  {
    name: "fs_list",
    description: "List files and folders inside a safe directory.",
    parameters: {
      type: "object",
      properties: { path: { type: "string" } },
      required: ["path"],
    },
  },
  {
    name: "fs_search",
    description:
      "Search for files by filename, and optionally inside document text (.txt, .md, .csv, .json, .docx, .xlsx, .pdf) when includeContent is true.",
    parameters: {
      type: "object",
      properties: {
        path: { type: "string", description: "Root directory to search" },
        query: { type: "string", description: "Text or filename fragment to search for" },
        includeContent: {
          type: "boolean",
          description: "If true, also search inside readable documents (txt, md, csv, json, docx, xlsx, pdf).",
        },
        limit: { type: "number", description: "Max matches to return (default 25, max 50)" },
      },
      required: ["path", "query"],
    },
  },
  {
    name: "fs_search_content",
    description:
      "Search inside the text of local documents (.txt, .md, .csv, .json, .docx, .xlsx, .pdf) in a directory and return matching paths and snippets.",
    parameters: {
      type: "object",
      properties: {
        path: { type: "string" },
        query: { type: "string" },
        limit: { type: "number" },
      },
      required: ["path", "query"],
    },
  },
  {
    name: "fs_read_document",
    description:
      "Read text from a local file (.txt, .md, .csv, .json, .docx, .xlsx, .pdf, and also scanned .pdf and photos of documents .jpg, .png, .heic, .tiff, which are read on this computer). Supports reading long files in parts using offset and maxChars, selecting an xlsx sheet, or PDF page range. For a question about a whole long document use doc_ask_whole.",
    parameters: {
      type: "object",
      properties: {
        path: { type: "string" },
        offset: { type: "number", description: "Character offset to start reading from (default 0)" },
        maxChars: { type: "number", description: "Max characters to return (default 8000, max 24000)" },
        sheet: { type: "string", description: "Optional worksheet name for .xlsx files" },
        startPage: { type: "number", description: "Optional 1-based start page for .pdf files" },
        endPage: { type: "number", description: "Optional 1-based end page for .pdf files" },
        languages: { type: "string", description: "For a scan or photo: its likely languages, e.g. 'eng+rus'. Give the language the user speaks and any language named; fewer is faster" },
      },
      required: ["path"],
    },
  },
  {
    name: "fs_create_document",
    description:
      "Create a new local document (.txt, .md, .csv, .docx, .xlsx, or simple .pdf). Overwriting an existing file pauses for human confirmation.",
    parameters: {
      type: "object",
      properties: {
        path: { type: "string", description: "Full destination path with extension (.txt, .md, .csv, .docx, .xlsx, .pdf)" },
        title: { type: "string", description: "Optional document title (used in .docx, .pdf, .md, .txt)" },
        content: { type: "string", description: "Text body. In .docx, lines written as ## Heading, - item, **bold** and | a | b | tables become real Word headings, lists and tables" },
        paragraphs: {
          type: "array",
          items: { type: "string" },
          description: "List of paragraphs (for .docx, .pdf, .txt, .md)",
        },
        headers: {
          type: "array",
          items: { type: "string" },
          description: "Optional header row (for .csv, .xlsx, or .docx table)",
        },
        rows: {
          type: "array",
          items: { type: "array", items: {} },
          description: "2D array of rows (for .csv, .xlsx, or .docx table). With headers, the headers are row 1 of the sheet and the first of these rows is row 2: count formulas like =SUM(B2:B4) from there",
        },
        sheetName: { type: "string", description: "Worksheet name for .xlsx (default Sheet1)" },
        cells: {
          type: "array",
          items: {
            type: "object",
            properties: {
              cell: { type: "string", description: "Cell reference e.g. B10" },
              value: {},
              formula: { type: "string", description: "Excel formula e.g. SUM(B2:B9)" },
            },
            required: ["cell"],
          },
          description: "Optional explicit cells/formulas for .xlsx",
        },
      },
      required: ["path"],
    },
  },
  {
    name: "fs_edit_document",
    description:
      "Edit an existing local document (.txt, .md, .csv, .docx, .xlsx) while keeping a backup for undo. Preserves existing .docx formatting and .xlsx styles/formulas. Editing .pdf in place is not supported.",
    parameters: {
      type: "object",
      properties: {
        path: { type: "string" },
        mode: {
          type: "string",
          enum: ["append", "replace", "overwrite", "set_cells", "append_rows", "add_sheet", "update_cell"],
          description:
            "For .txt/.md: append, replace, overwrite. For .csv: append_rows, update_cell, overwrite. For .docx: append, replace. For .xlsx: set_cells, append_rows, add_sheet.",
        },
        content: { type: "string" },
        paragraphs: { type: "array", items: { type: "string" } },
        find: { type: "string" },
        replace: { type: "string" },
        replaceAll: { type: "boolean" },
        sheet: { type: "string" },
        sheetName: { type: "string" },
        cells: {
          type: "array",
          items: {
            type: "object",
            properties: {
              sheet: { type: "string" },
              cell: { type: "string", description: "Cell reference like B6" },
              value: {},
              formula: { type: "string", description: "Excel formula like SUM(B2:B5)" },
            },
            required: ["cell"],
          },
        },
        rows: { type: "array", items: { type: "array", items: {} } },
        row: { type: "number", description: "1-based row index for CSV update_cell" },
        column: { type: "number", description: "1-based column index for CSV update_cell" },
        value: {},
      },
      required: ["path", "mode"],
    },
  },
  {
    name: "fs_rename",
    description: "Rename a file or folder. Overwriting an existing target requires confirmation.",
    parameters: {
      type: "object",
      properties: {
        path: { type: "string", description: "Current full path of the file or folder" },
        newName: { type: "string", description: "New filename in the same folder" },
        destination: { type: "string", description: "Optional full destination path instead of newName" },
      },
      required: ["path"],
    },
  },
  {
    name: "fs_copy",
    description: "Copy a file or folder to a new location. Overwriting an existing target requires confirmation.",
    parameters: {
      type: "object",
      properties: {
        source: { type: "string" },
        destination: { type: "string" },
      },
      required: ["source", "destination"],
    },
  },
  {
    name: "fs_move",
    description:
      "Move a file/folder or multiple files. Bulk moves (>1 item) or overwriting an existing destination require confirmation showing exact paths.",
    parameters: {
      type: "object",
      properties: {
        source: { type: "string", description: "Source path for single move" },
        destination: { type: "string", description: "Destination file or folder path for single move" },
        items: {
          type: "array",
          items: {
            type: "object",
            properties: {
              source: { type: "string" },
              destination: { type: "string" },
            },
            required: ["source", "destination"],
          },
          description: "Optional list of {source, destination} for bulk moves",
        },
      },
    },
  },
  {
    name: "fs_mkdir",
    description: "Create one folder, multiple folders, or nested folder trees in a single request (creates parent folders automatically).",
    parameters: {
      type: "object",
      properties: {
        path: { type: "string", description: "Single folder path to create (may include nested subfolders)" },
        paths: { type: "array", items: { type: "string" }, description: "Multiple full folder paths to create in one call" },
        basePath: { type: "string", description: "Optional base folder when using folders[]" },
        folders: { type: "array", items: { type: "string" }, description: "Relative nested folder paths under basePath, e.g. ['2026/Invoices', '2026/Contracts']" },
      },
    },
  },
  {
    name: "fs_open",
    description: "Open a local file or folder in its default system application.",
    parameters: {
      type: "object",
      properties: { path: { type: "string" } },
      required: ["path"],
    },
  },
  {
    name: "fs_organize",
    description:
      "Organize loose files in a folder into Documents/Images/Archives/Code subfolders. Always pauses for confirmation unless dryRun is true.",
    parameters: {
      type: "object",
      properties: { path: { type: "string" }, dryRun: { type: "boolean" } },
      required: ["path"],
    },
  },
  {
    name: "fs_delete",
    description:
      "Move one or more files/folders to the system trash (always gated by Confirm showing exact paths).",
    parameters: {
      type: "object",
      properties: {
        path: { type: "string", description: "Single path to delete" },
        paths: { type: "array", items: { type: "string" }, description: "Multiple paths to delete" },
      },
    },
  },
  {
    name: "fs_convert",
    description:
      "Convert a file to another format in one step, for example Word to PDF, Excel to CSV or PNG to JPG. Always use this to convert; never read and rewrite the file. Supports documents (docx, docm, dotx, doc, odt, rtf, txt, md, html, pdf), spreadsheets/data (xlsx, xlsm, xlsb, xltx, xls, ods, csv, tsv, json, xml), presentations (pptx, pptm, ppsx, ppt, odp -> pdf/images/txt), and images (png, jpg, webp, tiff, bmp, gif, svg, heic, avif -> images/pdf). Always writes a new file and reports any format losses.",
    parameters: {
      type: "object",
      properties: {
        source: { type: "string", description: "Full source file path" },
        destination: { type: "string", description: "Full destination path with desired target extension" },
        sheet: { type: "string", description: "Optional worksheet name when exporting spreadsheet to csv/tsv/json/xml" },
        quality: { type: "number", description: "Optional image quality 1-100" },
      },
      required: ["source", "destination"],
    },
  },
  {
    name: "fs_images_to_pdf",
    description: "Combine one or more photos/images into a single PDF in the specified order, with page size, orientation, and margins.",
    parameters: {
      type: "object",
      properties: {
        imagePaths: { type: "array", items: { type: "string" }, description: "Ordered list of image paths" },
        destination: { type: "string", description: "Output .pdf file path" },
        pageSize: { type: "string", enum: ["A4", "Letter", "Legal", "Fit"] },
        orientation: { type: "string", enum: ["portrait", "landscape", "auto"] },
        marginPt: { type: "number", description: "Page margin in points (default 24)" },
      },
      required: ["imagePaths", "destination"],
    },
  },
  {
    name: "fs_pdf_to_images",
    description: "Render PDF pages as PNG, JPG, or WebP images inside an output folder.",
    parameters: {
      type: "object",
      properties: {
        source: { type: "string", description: "Source .pdf path" },
        outputDir: { type: "string", description: "Folder where page images will be saved" },
        format: { type: "string", enum: ["png", "jpg", "webp"] },
        scale: { type: "number", description: "Render scale 0.5-3.0 (default 1.5)" },
        startPage: { type: "number" },
        endPage: { type: "number" },
      },
      required: ["source", "outputDir"],
    },
  },
  {
    name: "fs_pdf_ops",
    description: "Merge, split, rotate, or reorder pages of PDF files, always writing new file(s).",
    parameters: {
      type: "object",
      properties: {
        operation: { type: "string", enum: ["merge", "split", "rotate", "reorder"] },
        source: { type: "string", description: "Source PDF for split, rotate, or reorder" },
        sourcePaths: { type: "array", items: { type: "string" }, description: "Ordered source PDFs for merge" },
        destination: { type: "string", description: "Output PDF path for merge, rotate, or reorder" },
        outputDir: { type: "string", description: "Output folder for split" },
        ranges: { type: "string", description: "Page ranges for split, e.g. '1-2,3-5'" },
        pagesPerFile: { type: "number", description: "Pages per split output when ranges is omitted" },
        angle: { type: "number", description: "Rotation angle (90, 180, 270)" },
        pages: { type: "array", items: { type: "number" }, description: "1-based pages to rotate (default all)" },
        order: { type: "array", items: { type: "number" }, description: "1-based new page order for reorder, e.g. [3, 1, 2]" },
      },
      required: ["operation"],
    },
  },
  {
    name: "fs_resize_compress",
    description: "Resize and/or compress an image or PDF smaller or larger, including targeting a maximum file size ('make it under N MB'). Always writes a new file and reports exact resulting size.",
    parameters: {
      type: "object",
      properties: {
        source: { type: "string" },
        destination: { type: "string" },
        width: { type: "number" },
        height: { type: "number" },
        scale: { type: "number", description: "Scale factor e.g. 0.5 or 2.0" },
        quality: { type: "number", description: "Quality 1-100" },
        maxSizeMb: { type: "number", description: "Target maximum size in megabytes" },
        maxSizeBytes: { type: "number", description: "Target maximum size in bytes" },
      },
      required: ["source", "destination"],
    },
  },
  {
    name: "fs_ocr",
    description: "Run local OCR on a scanned PDF or photographed document. Languages: eng, rus, ukr, deu, lav, ara, spa, fra, ita, por, pol, nld, tur, lit, est, ces, chi_sim, jpn, kor, hin. Flags low-confidence text instead of guessing.",
    parameters: {
      type: "object",
      properties: {
        path: { type: "string", description: "Path to image or scanned PDF" },
        languages: { type: "string", description: "Language code(s) e.g. 'eng', 'rus', 'eng+rus', 'ukr', 'deu', 'lav', 'ara'" },
        startPage: { type: "number" },
        endPage: { type: "number" },
      },
      required: ["path"],
    },
  },
  {
    name: "fs_undo",
    description: "Undo the most recent file edit, creation, rename, move, organize, or delete (or a specific undoId).",
    parameters: {
      type: "object",
      properties: {
        undoId: { type: "string", description: "Optional undo entry ID to revert" },
      },
    },
  },
];
