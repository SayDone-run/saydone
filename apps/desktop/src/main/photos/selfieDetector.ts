import type { PhotoExifMetadata, SelfieSignals, SelfieVerdict } from "../../shared/photoTypes";
import type { DetectedFace } from "./localModels";

export interface SelfieDetectionInput {
  exif: PhotoExifMetadata;
  /** Bounding boxes & 5 landmarks from YuNet only — NO biometric face vectors are used or created. */
  faces: DetectedFace[];
  /** Visual selfie vs non-selfie cosine margin from local SigLIP 2 (optional). */
  visualSelfieMargin: number | null;
}

/**
 * Classifies whether a photo is a selfie, not a selfie, or genuinely "not_sure".
 * Combines:
 *  1. EXIF front-camera metadata (LensModel / Model / focal length)
 *  2. Face bounding-box size, position, count, and frontal pose geometry (zero biometric vectors)
 *  3. Local image-text visual evidence (SigLIP 2)
 */
export function detectSelfie(input: SelfieDetectionInput): SelfieVerdict {
  const { exif, faces, visualSelfieMargin } = input;
  const imgW = Math.max(1, exif.width);
  const imgH = Math.max(1, exif.height);
  const imgArea = imgW * imgH;

  const sortedFaces = [...faces].sort(
    (a, b) => b.box.width * b.box.height - a.box.width * a.box.height,
  );
  const primary = sortedFaces[0] ?? null;

  let largestFaceAreaRatio = 0;
  let faceCenteredScore = 0;
  let frontalPoseScore = 0;

  if (primary) {
    largestFaceAreaRatio = (primary.box.width * primary.box.height) / imgArea;
    const cx = (primary.box.x + primary.box.width / 2) / imgW;
    const cy = (primary.box.y + primary.box.height / 2) / imgH;
    const dx = Math.abs(cx - 0.5);
    const dy = Math.abs(cy - 0.42); // Selfies usually frame head in upper-center
    faceCenteredScore = Math.max(0, 1 - Math.sqrt(dx * dx * 2.2 + dy * dy * 1.6));

    // Frontal symmetry from 5 landmarks: rightEye, leftEye, nose, rightMouth, leftMouth
    const [re, le, nose] = primary.landmarks;
    const eyeDist = Math.hypot(le[0] - re[0], le[1] - re[1]);
    if (eyeDist > 2) {
      const eyeMidX = (re[0] + le[0]) / 2;
      const yawOffset = Math.abs(nose[0] - eyeMidX) / eyeDist; // 0 = perfectly frontal
      const rollAngle = Math.abs(Math.atan2(le[1] - re[1], le[0] - re[0])); // radians
      frontalPoseScore = Math.max(0, 1 - yawOffset * 1.8 - rollAngle * 0.45);
    }
  }

  const cameraHint = [exif.cameraMake, exif.cameraModel, exif.lensModel]
    .filter(Boolean)
    .join(" ") || null;

  const signals: SelfieSignals = {
    frontCameraExif: exif.isFrontCamera,
    cameraHint,
    faceCount: faces.length,
    largestFaceAreaRatio: Number(largestFaceAreaRatio.toFixed(4)),
    faceCenteredScore: Number(faceCenteredScore.toFixed(3)),
    frontalPoseScore: Number(frontalPoseScore.toFixed(3)),
    visualSelfieMargin:
      visualSelfieMargin === null ? null : Number(visualSelfieMargin.toFixed(4)),
  };

  const reasons: string[] = [];

  // Hard negative: no detected face and not explicitly marked as front-camera mirror selfie
  if (faces.length === 0) {
    if (exif.isFrontCamera === true && (visualSelfieMargin ?? -1) > 0.025) {
      return {
        status: "not_sure",
        confidence: 0.45,
        reasons: ["EXIF indicates front camera, but no clear face was detected"],
        signals,
      };
    }
    return {
      status: "not_selfie",
      confidence: 0.94,
      reasons: ["No face detected in the photo"],
      signals,
    };
  }

  // Score accumulation (-1.0 .. +1.0, >0 leans selfie, <0 leans not_selfie)
  let score = 0;

  // 1. EXIF front/rear camera evidence
  if (exif.isFrontCamera === true) {
    score += 0.48;
    reasons.push("EXIF metadata indicates front-facing / selfie camera");
  } else if (exif.isFrontCamera === false) {
    score -= 0.34;
    reasons.push("EXIF metadata indicates rear camera");
  } else if (exif.focalLength35mm !== null) {
    if (exif.focalLength35mm >= 18 && exif.focalLength35mm <= 30) {
      score += 0.08;
      reasons.push(`Wide-angle focal length (${exif.focalLength35mm}mm eq.)`);
    } else if (exif.focalLength35mm >= 50) {
      score -= 0.24;
      reasons.push(`Telephoto/portrait focal length (${exif.focalLength35mm}mm eq.) suggests another photographer`);
    }
  }

  // 2. Face size, count, position, and frontal pose geometry
  if (largestFaceAreaRatio >= 0.085) {
    score += 0.30;
    reasons.push(`Large close-up face (${Math.round(largestFaceAreaRatio * 100)}% of frame)`);
  } else if (largestFaceAreaRatio >= 0.04) {
    score += 0.10;
    reasons.push(`Medium close-up face (${Math.round(largestFaceAreaRatio * 100)}% of frame)`);
  } else if (largestFaceAreaRatio < 0.018) {
    score -= 0.38;
    reasons.push(`Small distant face (${(largestFaceAreaRatio * 100).toFixed(1)}% of frame)`);
  } else {
    score -= 0.12;
    reasons.push("Face is relatively small in frame");
  }

  if (faces.length === 1 || faces.length === 2) {
    if (faceCenteredScore >= 0.55 && frontalPoseScore >= 0.5) {
      score += 0.14;
      reasons.push("Subject is centered and facing the camera");
    }
  } else if (faces.length >= 4) {
    score -= 0.26;
    reasons.push(`Group photo with ${faces.length} faces`);
  }

  // 3. Visual evidence from SigLIP 2
  if (visualSelfieMargin !== null) {
    if (visualSelfieMargin >= 0.02) {
      score += 0.24;
      reasons.push("Visual framing resembles a close-up selfie");
    } else if (visualSelfieMargin >= 0.005) {
      score += 0.10;
      reasons.push("Visual cues moderately favor selfie framing");
    } else if (visualSelfieMargin <= -0.025) {
      score -= 0.28;
      reasons.push("Visual framing resembles a non-selfie scene or distant portrait");
    } else if (visualSelfieMargin <= -0.008) {
      score -= 0.12;
      reasons.push("Visual cues lean away from selfie");
    }
  }

  // Honest conflict & middle-band check -> "not_sure"
  const strongConflict =
    (exif.isFrontCamera === true && largestFaceAreaRatio < 0.015) ||
    (exif.isFrontCamera === false && largestFaceAreaRatio >= 0.12 && (visualSelfieMargin ?? 0) > 0.015);

  if (strongConflict) {
    reasons.push("Camera metadata and visual framing conflict");
    return {
      status: "not_sure",
      confidence: 0.48,
      reasons,
      signals,
    };
  }

  if (score >= 0.34) {
    const confidence = Math.min(0.98, 0.62 + (score - 0.34) * 0.55);
    return {
      status: "selfie",
      confidence: Number(confidence.toFixed(3)),
      reasons,
      signals,
    };
  }

  if (score <= -0.18) {
    const confidence = Math.min(0.98, 0.62 + Math.abs(score + 0.18) * 0.55);
    return {
      status: "not_selfie",
      confidence: Number(confidence.toFixed(3)),
      reasons,
      signals,
    };
  }

  reasons.push("Signals are ambiguous between a selfie and a close-up portrait taken by someone else");
  return {
    status: "not_sure",
    confidence: Number((0.5 + Math.abs(score) * 0.3).toFixed(3)),
    reasons,
    signals,
  };
}
