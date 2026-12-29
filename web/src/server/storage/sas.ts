import { captureWriteUrl } from "./blob";

export async function createOnlyUrl(blobPath: string): Promise<string> {
  return captureWriteUrl(blobPath, 15);
}
