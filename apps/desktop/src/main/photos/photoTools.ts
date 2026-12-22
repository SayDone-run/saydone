import type { PhotoEngine } from "./photoIndex";

export const PHOTO_TOOLS = new Set([
  "photo_index_status",
  "photo_index_folder",
  "photo_search",
  "photo_check_selfie",
  "photo_face_memory_status",
  "photo_name_person",
  "photo_find_person",
  "photo_delete_person",
  "photo_delete_all_faces",
]);

export function inspectPhotoToolRisk(
  tool: string,
  payload: Record<string, unknown>,
): { requireConfirm: boolean; reason?: string } | null {
  if (!PHOTO_TOOLS.has(tool)) return null;
  if (tool === "photo_delete_person") {
    return {
      requireConfirm: true,
      reason: `Erase local face memory for "${String(payload.personName ?? "person")}"?`,
    };
  }
  if (tool === "photo_delete_all_faces") {
    return {
      requireConfirm: true,
      reason: "Erase ALL named people and encrypted face vectors from this computer?",
    };
  }
  return { requireConfirm: false };
}

export async function executePhotoTool(
  engine: PhotoEngine,
  tool: string,
  payload: Record<string, unknown>,
): Promise<unknown> {
  switch (tool) {
    case "photo_index_status": {
      const snap = engine.getSnapshot();
      return {
        folders: snap.folders,
        totalIndexed: snap.totalIndexed,
        progress: snap.progress,
        faceMemoryEnabled: snap.faceMemory.enabled,
        namedPeopleCount: snap.faceMemory.namedPeopleCount,
        cloudDescriptionsEnabled: snap.cloudDescriptions.enabled,
      };
    }

    case "photo_index_folder": {
      const folderPath = String(payload.folderPath ?? "").trim();
      if (!folderPath) {
        return { ok: false, error: "folderPath is required." };
      }
      const progress = await engine.indexFolders(folderPath);
      return {
        ok: progress.state !== "error",
        progress,
        totalIndexed: engine.getSnapshot().totalIndexed,
      };
    }

    case "photo_search": {
      const query = String(payload.query ?? "").trim();
      if (!query) {
        return { ok: false, error: "query is required." };
      }
      const res = await engine.search({
        query,
        folder: typeof payload.folder === "string" ? payload.folder : undefined,
        selfieFilter:
          payload.selfieFilter === "selfie" ||
          payload.selfieFilter === "not_selfie" ||
          payload.selfieFilter === "any"
            ? payload.selfieFilter
            : undefined,
        month: typeof payload.month === "number" ? payload.month : undefined,
        year: typeof payload.year === "number" ? payload.year : undefined,
        limit: typeof payload.limit === "number" ? payload.limit : undefined,
      });
      return {
        ok: true,
        ...res,
        note: "To copy or move matching photos into a folder, use fs_copy or fs_move (which ask for confirmation and support undo).",
      };
    }

    case "photo_check_selfie": {
      const photoPath = String(payload.photoPath ?? "").trim();
      if (!photoPath) {
        return { ok: false, error: "photoPath is required." };
      }
      return engine.checkSelfie(photoPath);
    }

    case "photo_face_memory_status": {
      return engine.faceVault.getStatus();
    }

    case "photo_name_person": {
      const photoPath = String(payload.photoPath ?? "").trim();
      const personName = String(payload.personName ?? "").trim();
      const faceIndex = typeof payload.faceIndex === "number" ? payload.faceIndex : 0;
      if (!photoPath || !personName) {
        return { ok: false, error: "photoPath and personName are required." };
      }
      return engine.namePersonFromPhoto(photoPath, personName, faceIndex);
    }

    case "photo_find_person": {
      const personName = String(payload.personName ?? "").trim();
      if (!personName) {
        return { ok: false, error: "personName is required." };
      }
      return engine.findPhotosByPerson(personName);
    }

    case "photo_delete_person": {
      const personName = String(payload.personName ?? "").trim();
      if (!personName) {
        return { ok: false, error: "personName is required." };
      }
      return engine.deletePerson(personName);
    }

    case "photo_delete_all_faces": {
      return engine.deleteAllFaceData();
    }

    default:
      throw new Error(`Unknown photo tool: ${tool}`);
  }
}
