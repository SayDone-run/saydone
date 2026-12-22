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
      "Read text from a local file (.txt, .md, .csv, .json, .docx, .xlsx, .pdf with selectable text). Supports reading long files in parts using offset and maxChars, selecting an xlsx sheet, or PDF page range.",
    parameters: {
      type: "object",
      properties: {
        path: { type: "string" },
        offset: { type: "number", description: "Character offset to start reading from (default 0)" },
        maxChars: { type: "number", description: "Max characters to return (default 8000, max 24000)" },
        sheet: { type: "string", description: "Optional worksheet name for .xlsx files" },
        startPage: { type: "number", description: "Optional 1-based start page for .pdf files" },
        endPage: { type: "number", description: "Optional 1-based end page for .pdf files" },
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
        content: { type: "string", description: "Plain text body (for .txt, .md, .docx, .pdf, .csv)" },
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
          description: "2D array of rows (for .csv, .xlsx, or .docx table)",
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
    description: "Create a new folder (creates parent folders as needed).",
    parameters: {
      type: "object",
      properties: { path: { type: "string" } },
      required: ["path"],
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
