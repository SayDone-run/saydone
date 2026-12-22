# Third-Party Licenses & Model Weights (SayDone Desktop)

All local ML models and libraries used by SayDone Desktop for photo indexing, semantic search, OCR, selfie detection, and optional local face memory are verified to allow **free redistribution and commercial use** for **both code and pretrained weights**.

Non-commercial pretrained weights (such as InsightFace pretrained models) are **not** used.

## Local ML Model Weights

| Model | Purpose | Weight License | Commercial Use & Redistribution | Approx. Download Size | Official Source |
| --- | --- | --- | --- | --- | --- |
| **Google SigLIP 2 Base Patch16-224** (`onnx-community/siglip2-base-patch16-224-ONNX`, `q8` vision + text encoders) | Local multilingual (RU/EN) image-text search, zero-shot tags/short descriptions, visual selfie cues | **Apache-2.0** | Yes | ~378 MB (94.6 MB vision + 283.4 MB text) | https://huggingface.co/onnx-community/siglip2-base-patch16-224-ONNX |
| **OpenCV Zoo YuNet** (`face_detection_yunet_2023mar.onnx`, Copyright Shiqi Yu) | Local face bounding-box & 5-landmark geometry for selfie detection and face alignment (creates zero biometric face vectors) | **MIT** | Yes | ~0.23 MB | https://github.com/opencv/opencv_zoo/tree/main/models/face_detection_yunet |
| **OpenCV Zoo SFace** (`face_recognition_sface_2021dec.onnx`, MobileFaceNet + SFace loss) | Local 128-dim face embeddings (ONLY downloaded and used when Face Memory is explicitly enabled with personal-use consent) | **Apache-2.0** | Yes | ~38.7 MB | https://github.com/opencv/opencv_zoo/tree/main/models/face_recognition_sface |
| **Tesseract tessdata_fast** (`eng.traineddata`, `rus.traineddata`) | Local OCR for visible text on receipts, documents, invoices, and signs (RU & EN) | **Apache-2.0** | Yes | ~4.5 MB | https://github.com/tesseract-ocr/tessdata_fast |

## Photo & ML Runtime Libraries

| Package | License | Purpose |
| --- | --- | --- |
| `@huggingface/transformers` | Apache-2.0 | Local ONNX inference & tokenization for SigLIP 2 |
| `onnxruntime-node` | MIT | Local CPU ONNX execution for YuNet, SFace, and SigLIP 2 |
| `sharp` (libvips) | Apache-2.0 (libvips LGPL-3.0 dynamically linked) | Local JPEG thumbnails, EXIF rotation, image preprocessing |
| `exifr` | MIT | Local EXIF date, camera, lens, and front-camera metadata parsing |
| `tesseract.js` | Apache-2.0 | Local WASM OCR runner for English & Russian text |
