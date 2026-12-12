// Expo SDK 58 copies asynchronously. Never hash or upload a partial file.
export async function verifiedCopy<
  T extends {
    readonly exists: boolean;
    readonly size: number;
    bytes(): Promise<Uint8Array<ArrayBuffer>>;
  },
>(
  source: { readonly size: number; copy(destination: T): Promise<void> },
  destination: T,
) {
  const expected = source.size;
  await source.copy(destination);
  if (
    !destination.exists ||
    destination.size === 0 ||
    (expected > 0 && destination.size !== expected)
  ) {
    throw new Error(
      "The file did not finish saving. Nothing was sent. Please try again.",
    );
  }
  const bytes = await destination.bytes();
  if (!bytes.length || bytes.length !== destination.size)
    throw new Error("Could not read the full file. Nothing was sent.");
  return bytes;
}
