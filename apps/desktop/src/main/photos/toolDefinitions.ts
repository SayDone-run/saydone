import type { ToolDefinition } from "../llm/provider";

export const PHOTO_SEARCH_TOOLS: ToolDefinition[] = [
  {
    name: "photo_index_status",
    description:
      "Check which photo folders are indexed locally on this computer and how many photos are ready to search.",
    parameters: {
      type: "object",
      properties: {},
    },
  },
  {
    name: "photo_index_folder",
    description:
      "Index or re-index a local folder of photos (JPG, PNG, HEIC, WebP) entirely on this computer. Extracts EXIF dates, thumbnails, local multilingual search embeddings, OCR text, and anonymous selfie cues (no face recognition or identity). Skips sensitive guarded folders automatically.",
    parameters: {
      type: "object",
      properties: {
        folderPath: {
          type: "string",
          description: "Absolute path to the local folder of photos to index.",
        },
      },
      required: ["folderPath"],
    },
  },
  {
    name: "photo_search",
    description:
      "Search locally indexed photos in Russian or English by visual content (products, solar panels, equipment, vehicles, buildings, colours + objects, scenes), visible OCR text (documents, receipts, invoices, signs), date/month/year, and selfie vs non-selfie filter. Returns matching file paths, thumbnails, dates, and match reasons. To copy or move matched photos, follow up with fs_copy or fs_move.",
    parameters: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description:
            "Natural-language search query in Russian or English (e.g. 'solar panels on a roof', 'солнечные панели на крыше', 'red car', 'красная машина', 'receipts from March', 'чеки за март', 'documents I photographed').",
        },
        queryEnglish: {
          type: "string",
          description:
            "The same search in plain English, whenever query is in another language (e.g. 'solar panels on a roof'). Improves matching by what the photo shows; text inside photos is still searched with query.",
        },
        folder: {
          type: "string",
          description: "Optional folder path prefix to restrict results.",
        },
        selfieFilter: {
          type: "string",
          enum: ["any", "selfie", "not_selfie"],
          description: "Optional filter for selfies vs non-selfies.",
        },
        month: {
          type: "number",
          description: "Optional month filter (1-12).",
        },
        year: {
          type: "number",
          description: "Optional 4-digit year filter (e.g. 2026).",
        },
        limit: {
          type: "number",
          description: "Maximum number of results to return (default 20).",
        },
      },
      required: ["query"],
    },
  },
  {
    name: "photo_check_selfie",
    description:
      "Check whether a specific local photo is a selfie ('selfie', 'not_selfie', or 'not_sure') using EXIF front-camera metadata, anonymous face position/size geometry, and visual cues. Never identifies anyone or stores face embeddings.",
    parameters: {
      type: "object",
      properties: {
        photoPath: {
          type: "string",
          description: "Absolute path to the local photo file.",
        },
      },
      required: ["photoPath"],
    },
  },
];
