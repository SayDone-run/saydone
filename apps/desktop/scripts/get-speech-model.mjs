// Puts the offline speech model (openai/whisper-small, Apache-2.0) into speech-model/, from where the installer takes it.
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REVISION = "36050c46d777d46dc4b5f43f6d90574fc38f8732";
const FILES = {
  "config.json": "457854d452f17661e197d74aee12b8e74fb75ba30ebfaa7426d0d61ea1e08a18",
  "generation_config.json": "f538b28220c6a6d6f1af1458d4141cacb4ef4963df3de98a19490440c412ddf0",
  "onnx/decoder_model_merged_quantized.onnx": "ec07c3cbb64172c39791e26ee870a65ac22b458c36722bfe2776b3dbf741e0c9",
  "onnx/encoder_model_quantized.onnx": "a43a83f3c5361cd591cfa7c36f14b43cf7cb22f47a415cc14a8d557be800fa92",
  "preprocessor_config.json": "a6a76d28c93edb273669eb9e0b0636a2bddbb1272c3261e47b7ca6dfdbac1b8d",
  "tokenizer.json": "27fc476bfe7f17299480be2273fc0608e4d5a99aba2ab5dec5374b4482d1a566",
  "tokenizer_config.json": "2a4c4281cf9f51ac6ccc406fdc711a087afe6530f671fa7b80953edc498275ce",
};
const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "speech-model", "whisper-small");
const good = (file, sum) => fs.existsSync(file) && createHash("sha256").update(fs.readFileSync(file)).digest("hex") === sum;

for (const [name, sum] of Object.entries(FILES)) {
  const file = path.join(dir, name);
  if (good(file, sum)) continue;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(`https://huggingface.co/onnx-community/whisper-small/resolve/${REVISION}/${name}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
      if (!good(file, sum)) throw new Error("wrong checksum");
      break;
    } catch (err) {
      if (attempt === 4) throw new Error(`Could not download ${name}: ${err.message}`);
      await new Promise((r) => setTimeout(r, attempt * 3000));
    }
  }
}
console.log("Speech model ready");
