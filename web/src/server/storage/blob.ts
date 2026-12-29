import { createHash } from "node:crypto";
import { Readable } from "node:stream";
import { DefaultAzureCredential } from "@azure/identity";
import {
  BlobSASPermissions,
  BlobServiceClient,
  SASProtocol,
  generateBlobSASQueryParameters,
} from "@azure/storage-blob";
import { getEnv } from "@/server/env";

const RECORDINGS = "recordings";
const TAKES = "takes";

function credential(): DefaultAzureCredential {
  const clientId = getEnv().AZURE_CLIENT_ID;
  return new DefaultAzureCredential(
    clientId ? { managedIdentityClientId: clientId } : undefined,
  );
}

function accountName(kind: "egress" | "capture"): string {
  const name = kind === "egress" ? getEnv().EGRESS_ACCOUNT : getEnv().CAPTURE_ACCOUNT;
  if (!name) {
    throw new Error(
      kind === "egress"
        ? "EGRESS_ACCOUNT is not configured"
        : "CAPTURE_ACCOUNT is not configured",
    );
  }
  return name;
}

function service(kind: "egress" | "capture"): BlobServiceClient {
  return new BlobServiceClient(
    `https://${accountName(kind)}.blob.core.windows.net`,
    credential(),
  );
}

export async function downloadBlob(blobPath: string): Promise<Buffer> {
  const blob = service("egress").getContainerClient(RECORDINGS).getBlobClient(blobPath);
  return blob.downloadToBuffer();
}

export async function downloadCaptureBlob(blobPath: string): Promise<Buffer> {
  const blob = service("capture").getContainerClient(TAKES).getBlobClient(blobPath);
  return blob.downloadToBuffer();
}

export async function uploadBlob(
  blobPath: string,
  data: Buffer,
  contentType: string,
): Promise<void> {
  const blob = service("egress")
    .getContainerClient(RECORDINGS)
    .getBlockBlobClient(blobPath);
  await blob.uploadData(data, {
    blobHTTPHeaders: { blobContentType: contentType },
  });
}

export async function downloadBlobToFile(blobPath: string, filePath: string): Promise<void> {
  await service("egress").getContainerClient(RECORDINGS).getBlobClient(blobPath).downloadToFile(filePath);
}

export async function uploadBlobFile(
  blobPath: string,
  filePath: string,
  contentType: string,
): Promise<void> {
  await service("egress")
    .getContainerClient(RECORDINGS)
    .getBlockBlobClient(blobPath)
    .uploadFile(filePath, { blobHTTPHeaders: { blobContentType: contentType } });
}

export async function uploadBlobStream(
  blobPath: string,
  chunks: AsyncIterable<Buffer>,
  contentType: string,
): Promise<{ bytes: number; sha256: string }> {
  const hash = createHash("sha256");
  let bytes = 0;
  async function* counted() {
    for await (const chunk of chunks) {
      hash.update(chunk);
      bytes += chunk.length;
      yield chunk;
    }
  }
  await service("egress")
    .getContainerClient(RECORDINGS)
    .getBlockBlobClient(blobPath)
    .uploadStream(Readable.from(counted(), { objectMode: false }), 8 * 1024 * 1024, 4, {
      blobHTTPHeaders: { blobContentType: contentType },
    });
  return { bytes, sha256: hash.digest("hex") };
}

export async function deleteBlob(blobPath: string): Promise<void> {
  await service("egress")
    .getContainerClient(RECORDINGS)
    .getBlobClient(blobPath)
    .deleteIfExists();
}

export async function deleteCaptureBlob(blobPath: string): Promise<void> {
  await service("capture")
    .getContainerClient(TAKES)
    .getBlobClient(blobPath)
    .deleteIfExists();
}

async function sasUrl(
  kind: "egress" | "capture",
  container: string,
  blobPath: string,
  permissions: string,
  minutes: number,
  downloadName?: string,
): Promise<string> {
  const account = accountName(kind);
  const client = service(kind);
  const startsOn = new Date(Date.now() - 5 * 60 * 1000);
  const expiresOn = new Date(Date.now() + minutes * 60 * 1000);
  const key = await client.getUserDelegationKey(startsOn, expiresOn);
  const sas = generateBlobSASQueryParameters(
    {
      containerName: container,
      blobName: blobPath,
      permissions: BlobSASPermissions.parse(permissions),
      protocol: SASProtocol.Https,
      startsOn,
      expiresOn,
      contentDisposition: downloadName
        ? `attachment; filename="${downloadName.replace(/[^\w .-]+/g, "_")}"; filename*=UTF-8''${encodeURIComponent(downloadName)}`
        : undefined,
    },
    key,
    account,
  ).toString();
  return `https://${account}.blob.core.windows.net/${container}/${blobPath}?${sas}`;
}

export async function blobReadUrl(
  blobPath: string,
  minutes: number,
  downloadName?: string,
): Promise<string> {
  return sasUrl("egress", RECORDINGS, blobPath, "r", minutes, downloadName);
}

export async function captureWriteUrl(
  blobPath: string,
  minutes: number,
): Promise<string> {
  return sasUrl("capture", TAKES, blobPath, "c", minutes);
}

export async function speechToken(): Promise<string> {
  const token = await credential().getToken(
    "https://cognitiveservices.azure.com/.default",
  );
  if (!token?.token) throw new Error("Could not get a speech token");
  return token.token;
}
