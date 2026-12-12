import { verifiedCopy } from "./verified-copy";
import { Directory, File, Paths } from "expo-file-system";
import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import * as Crypto from "expo-crypto";
import {
  asRecord,
  type AttachmentData,
  type StoredRecord,
} from "../domain/types";
const vault = () => new Directory(Paths.document, "beme-media");
export function attachmentFile(record: StoredRecord<AttachmentData>): File {
  if (!/^[a-f\d-]+\.[a-z\d]{1,8}$/i.test(record.data.relativePath))
    throw new Error("Invalid private attachment path.");
  return new File(vault(), record.data.relativePath);
}
export async function importMedia(
  origin: "files" | "library" | "camera",
): Promise<StoredRecord<AttachmentData> | undefined> {
  let uri: string, mime: string, name: string;
  if (origin === "files") {
    const result = await DocumentPicker.getDocumentAsync({
      copyToCacheDirectory: true,
      multiple: false,
    });
    if (result.canceled) return;
    ({ uri, name } = result.assets[0]);
    mime = result.assets[0].mimeType ?? "application/octet-stream";
  } else {
    if (origin === "camera") {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted)
        throw new Error(
          "Camera access was not granted. You can still write or choose a file.",
        );
    }
    const result =
      origin === "camera"
        ? await ImagePicker.launchCameraAsync({
            mediaTypes: ["images"],
            quality: 0.8,
            exif: false,
          })
        : await ImagePicker.launchImageLibraryAsync({
            mediaTypes: ["images", "videos"],
            quality: 0.8,
            exif: false,
          });
    if (result.canceled) return;
    uri = result.assets[0].uri;
    mime = result.assets[0].mimeType ?? "application/octet-stream";
    name = result.assets[0].fileName ?? uri.split("/").pop() ?? "attachment";
  }
  return persistMedia(
    uri,
    mime,
    name,
    origin === "camera" ? "camera" : "import",
  );
}
export async function persistMedia(
  uri: string,
  mime: string,
  name: string,
  origin: AttachmentData["origin"],
  extra: Partial<AttachmentData> = {},
): Promise<StoredRecord<AttachmentData>> {
  const source = new File(uri);
  if (!source.exists || source.size > 100 * 1024 * 1024)
    throw new Error("Choose a file smaller than 100 MB.");
  const id = Crypto.randomUUID(),
    suffix = name.split(".").pop()?.toLowerCase();
  const extension = suffix && /^[a-z\d]{1,8}$/.test(suffix) ? suffix : "bin";
  const relativePath = `${id}.${extension}`;
  vault().create({ idempotent: true, intermediates: true });
  const destination = new File(vault(), relativePath);
  // Streaming-safe hashing will replace this bounded first image/file path for larger videos.
  const bytes = await verifiedCopy<File>(source, destination);
  const digest = new Uint8Array(
    await Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, bytes),
  );
  const sha256 = Array.from(digest, (n) =>
    n.toString(16).padStart(2, "0"),
  ).join("");
  if (source.uri.startsWith(Paths.cache.uri) && source.uri !== destination.uri)
    source.delete();
  const record = asRecord(id, "Attachment", name, {
    ...extra,
    relativePath,
    mime,
    size: destination.size,
    sha256,
    origin,
    status: "stored" as const,
  });
  record.sharing = "local";
  return record;
}
export async function clearVault() {
  const dir = vault();
  if (dir.exists) dir.delete();
  // Also remove this app's staged picker copies and analysis derivatives.
  const cache = new Directory(Paths.cache);
  if (cache.exists) for (const entry of cache.list()) entry.delete();
}
