/** Defer browser encoding until a large image or a direct-upload fallback needs it. */
export function createUploadPreparation(file: File, resize: (file: File) => Promise<File | Blob>) {
  let directUploadFile: Promise<File> | undefined;
  function getDirectUploadFile(): Promise<File> {
    return directUploadFile ??= resize(file).then(blob => blob instanceof File ? blob : new File(
      [blob], file.name.replace(/\.[^/.]+$/, "") + ".webp", { type: blob.type },
    ));
  }
  return {
    getDirectUploadFile,
    getVariantInput: () => file.size <= 4 * 1024 * 1024 ? Promise.resolve(file) : getDirectUploadFile(),
  };
}
