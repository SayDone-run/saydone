import type { ToolDefinition } from "../llm/provider";

export const PHOTO_SEARCH_TOOLS: ToolDefinition[] = [
  {
    name: "photo_index_status",
    description:
      "Get the local photo index status: registered photo folders, indexed photo count, indexing progress, and whether local face memory is enabled.",
    parameters: {
      type: "object",
      properties: {},
    },
  },
  {
    name: "photo_index_folder",
    description:
      "Add a local folder of photos and index it locally (thumbnails, EXIF date/camera, local image-text search embedding, OCR text, selfie check). Incremental, skips unchanged and guarded folders. Photos never leave this computer.",
    parameters: {
      type: "object",
      properties: {
        folderPath: {
          type: "string",
          description: "Absolute path to the photo folder to add and index.",
        },
      },
      required: ["folderPath"],
    },
  },
  {
    name: "photo_search",
    description:
      "Search the person's locally indexed photos in Russian or English by what is in them, visible text on receipts/documents, date/month/year, or selfie status (e.g., 'photos with a red car', 'receipts from March', 'documents I photographed', 'чеки за март', 'селфи'). To copy or move found photos into a folder, follow up with fs_copy or fs_move so confirmation and undo apply.",
    parameters: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description: "Natural-language search query in Russian or English.",
        },
        folder: {
          type: "string",
          description: "Optional folder path prefix to restrict results.",
        },
        selfieFilter: {
          type: "string",
          enum: ["any", "selfie", "not_selfie"],
          description: "Optional filter for selfie vs non-selfie photos.",
        },
        month: {
          type: "number",
          description: "Optional calendar month (1–12).",
        },
        year: {
          type: "number",
          description: "Optional 4-digit year (e.g. 2026).",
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
      "Check whether a local photo is a selfie, not a selfie, or 'not_sure', combining front-camera EXIF metadata, face position/size geometry, and local visual evidence. Works without face memory and creates no face vectors.",
    parameters: {
      type: "object",
      properties: {
        photoPath: {
          type: "string",
          description: "Absolute path to the local photo.",
        },
      },
      required: ["photoPath"],
    },
  },
  {
    name: "photo_face_memory_status",
    description:
      "Check whether local encrypted Face Memory is enabled (OFF by default, personal use only, business use blocked), list named people, and check OS key-store encryption status. Never returns face vectors.",
    parameters: {
      type: "object",
      properties: {},
    },
  },
  {
    name: "photo_name_person",
    description:
      "Name a face from one of the person's own local photos (e.g. 'this is Anna'). Requires Face Memory to be explicitly enabled with personal-use consent in Settings → Photos first. Never looks up strangers online or guesses sensitive traits.",
    parameters: {
      type: "object",
      properties: {
        photoPath: {
          type: "string",
          description: "Absolute path to the user's local photo containing the person.",
        },
        personName: {
          type: "string",
          description: "Name given by the user (e.g. 'Anna').",
        },
        faceIndex: {
          type: "number",
          description: "Optional 0-based index of the face sorted largest-first (default 0).",
        },
      },
      required: ["photoPath", "personName"],
    },
  },
  {
    name: "photo_find_person",
    description:
      "Find locally indexed photos of a person previously named by the user (e.g. 'find photos with Anna'). Returns confidentMatches and uncertainMatches separately. Requires Face Memory to be enabled.",
    parameters: {
      type: "object",
      properties: {
        personName: {
          type: "string",
          description: "Name of the person previously saved in local face memory.",
        },
      },
      required: ["personName"],
    },
  },
  {
    name: "photo_delete_person",
    description:
      "Delete one named person from local encrypted face memory in a single action and verify erasure.",
    parameters: {
      type: "object",
      properties: {
        personName: {
          type: "string",
          description: "Name or ID of the person to erase from face memory.",
        },
      },
      required: ["personName"],
    },
  },
  {
    name: "photo_delete_all_faces",
    description:
      "Erase all named people and all encrypted face vectors from this computer in one action, turn Face Memory off, and verify complete erasure.",
    parameters: {
      type: "object",
      properties: {},
    },
  },
];
