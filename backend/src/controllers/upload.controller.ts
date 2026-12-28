import { Request, Response } from "express";
import {
  presignDownload,
  presignUpload,
  normalizeR2ObjectKey,
  uploadBufferToR2,
} from "../models/services/upload.service";
import { isR2BucketPrivateVerified } from "../config/r2Client";
import { isR2KycObjectKeyOwnedBySeller } from "../config/r2Storage";
import { getBucketName } from "../utils/functions";
import fileType from "file-type";
import path from "path";

const APP_UPLOAD_FOLDERS = new Set([
  "userPp",
  "kyc",
  "logos",
  "signatures",
  "pickupAddresses",
  "invoices",
  "weight-disputes",
  "blogs",
]);

const APP_UPLOAD_MIME_TYPES = new Set([
  "application/pdf",
  "application/x-pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "image/gif",
  "image/heic",
  "image/heif",
  "image/jpg",
  "image/jpeg",
  "image/png",
  "image/webp",
  "text/csv",
  "video/mp4",
  "video/quicktime",
  "video/webm",
]);

const IDEMPOTENCY_KEY_PATTERN = /^[a-zA-Z0-9-]{16,80}$/;

const MIME_ALIASES: Record<string, string> = {
  "application/octet-stream": "",
  "application/vnd.ms-word": "application/msword",
  "application/x-pdf": "application/pdf",
  "image/jpg": "image/jpeg",
};

const MIME_BY_EXTENSION: Record<string, string> = {
  csv: "text/csv",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  gif: "image/gif",
  heic: "image/heic",
  heif: "image/heif",
  jpeg: "image/jpeg",
  jpg: "image/jpeg",
  mov: "video/quicktime",
  mp4: "video/mp4",
  pdf: "application/pdf",
  png: "image/png",
  webm: "video/webm",
  webp: "image/webp",
};

const normalizeDeclaredMimeType = (value: string) => {
  const normalized = String(value || "").trim().toLowerCase();
  if (!normalized) return "";
  return MIME_ALIASES[normalized] ?? normalized;
};

const normalizeUploadMimeType = async (file: Express.Multer.File) => {
  const detected = await fileType.fromBuffer(file.buffer);
  const declared = normalizeDeclaredMimeType(file.mimetype || "");
  const extension = path.extname(String(file.originalname || "")).slice(1).toLowerCase();
  const extensionMime = MIME_BY_EXTENSION[extension] || "";
  const contentType =
    (detected?.mime && APP_UPLOAD_MIME_TYPES.has(detected.mime) ? detected.mime : "") ||
    (declared && APP_UPLOAD_MIME_TYPES.has(declared) ? declared : "") ||
    (extensionMime && APP_UPLOAD_MIME_TYPES.has(extensionMime) ? extensionMime : "");

  if (!APP_UPLOAD_MIME_TYPES.has(contentType)) {
    console.warn("Upload rejected due to unsupported file type:", {
      originalName: file.originalname,
      declaredMime: file.mimetype,
      normalizedDeclaredMime: declared || null,
      detectedMime: detected?.mime || null,
      extension: extension || null,
      extensionMime: extensionMime || null,
      size: file.size,
    });
    throw Object.assign(
      new Error(
        "This file type is not supported. Please upload a PDF, image, CSV, Word, or supported video file."
      ),
      { statusCode: 415 }
    );
  }

  return contentType;
};

export const createPresignedUrl = async (
  req: any,
  res: Response
): Promise<any> => {
  const { filename, contentType, folder } = req.body;
  const { sub } = req?.user;

  if (!filename || !contentType) {
    return res.status(400).json({ message: "filename & contentType required" });
  }

  if (!APP_UPLOAD_FOLDERS.has(String(folder || ""))) {
    return res.status(400).json({ message: "Invalid upload folder." });
  }
  if (
    folder === "blogs" &&
    !["image/jpeg", "image/png", "image/webp"].includes(contentType)
  ) {
    return res.status(415).json({ message: "Blog covers must be JPEG, PNG, or WebP images." });
  }

  try {
    const data = await presignUpload({
      filename,
      contentType,
      userId: sub,
      folderKey: folder,
    });
    return res.status(200).json(data);
  } catch (err) {
    console.error("Presign error:", err);
    return res.status(500).json({ message: "Failed to presign URL" });
  }
};

export const createShopifyEmbeddedUpload = async (
  req: any,
  res: Response
): Promise<any> => {
  if (!req.shopifySession?.shop) {
    return res.status(403).json({
      message: "This upload path is available only inside the connected Shopify app.",
    });
  }

  const file = req.file as Express.Multer.File | undefined;
  const folder = String(req.body?.folder || "userPp").trim();
  const uploadId = String(req.body?.uploadId || "").trim();
  const userId = String(req.user?.sub || "").trim();

  if (!file || !userId) {
    return res.status(400).json({ message: "A file is required." });
  }

  if (!file.buffer?.length) {
    return res.status(400).json({ message: "The selected file is empty or unreadable." });
  }

  if (!APP_UPLOAD_FOLDERS.has(folder)) {
    return res.status(400).json({ message: "Invalid upload folder." });
  }

  if (!IDEMPOTENCY_KEY_PATTERN.test(uploadId)) {
    return res.status(400).json({ message: "A valid upload id is required." });
  }

  try {
    const contentType = await normalizeUploadMimeType(file);
    const data = await uploadBufferToR2({
      buffer: file.buffer,
      filename: file.originalname,
      contentType,
      userId,
      uploadId,
      folderKey: folder,
    });

    return res.status(200).set("Cache-Control", "no-store").json(data);
  } catch (error: any) {
    const timedOut = error?.name === "AbortError";
    const statusCode = timedOut
      ? 504
      : typeof error?.statusCode === "number"
        ? error.statusCode
        : 503;

    console.error("Shopify embedded upload failed:", {
      requestId: req.requestId || null,
      shop: req.shopifySession.shop,
      userId,
      folder,
      uploadId,
      statusCode,
      message: error?.message || String(error),
    });

    return res.status(statusCode).json({
      message: timedOut
        ? "The document upload timed out. It is safe to retry."
        : statusCode < 500
          ? error?.message || "The selected document is not valid."
          : "The document could not be uploaded. It is safe to retry.",
      retryable: statusCode >= 500,
      requestId: req.requestId || null,
    });
  }
};

export const createAuthenticatedUpload = async (
  req: any,
  res: Response
): Promise<any> => {
  const file = req.file as Express.Multer.File | undefined;
  const folder = String(req.body?.folder || "userPp").trim();
  const uploadId = String(req.body?.uploadId || "").trim();
  const userId = String(req.user?.sub || "").trim();

  if (!file || !userId) {
    return res.status(400).json({ message: "A file is required." });
  }

  if (!file.buffer?.length) {
    return res.status(400).json({ message: "The selected file is empty or unreadable." });
  }

  if (!APP_UPLOAD_FOLDERS.has(folder)) {
    return res.status(400).json({ message: "Invalid upload folder." });
  }

  if (!IDEMPOTENCY_KEY_PATTERN.test(uploadId)) {
    return res.status(400).json({ message: "A valid upload id is required." });
  }

  try {
    const contentType = await normalizeUploadMimeType(file);
    const data = await uploadBufferToR2({
      buffer: file.buffer,
      filename: file.originalname,
      contentType,
      userId,
      uploadId,
      folderKey: folder,
    });

    return res.status(200).set("Cache-Control", "no-store").json(data);
  } catch (error: any) {
    const timedOut = error?.name === "AbortError";
    const statusCode = timedOut
      ? 504
      : typeof error?.statusCode === "number"
        ? error.statusCode
        : 503;

    console.error("Authenticated upload failed:", {
      requestId: req.requestId || null,
      userId,
      folder,
      uploadId,
      statusCode,
      message: error?.message || String(error),
    });

    return res.status(statusCode).json({
      message: timedOut
        ? "The document upload timed out. It is safe to retry."
        : statusCode < 500
          ? error?.message || "The selected document is not valid."
          : "The document could not be uploaded. It is safe to retry.",
      retryable: statusCode >= 500,
      requestId: req.requestId || null,
    });
  }
};

/**
 * International ICL KYC uploads stay seller-scoped and key-only. Uploads are
 * refused until the bucket owner has verified that the existing R2 bucket is
 * private; the app does not change bucket policy or return a public URL.
 */
export const createAuthenticatedInternationalKycUpload = async (
  req: any,
  res: Response
): Promise<any> => {
  const file = req.file as Express.Multer.File | undefined;
  const uploadId = String(req.body?.uploadId || "").trim();
  const userId = String(req.user?.sub || "").trim();

  if (!isR2BucketPrivateVerified(getBucketName())) {
    return res.status(503).set("Cache-Control", "no-store").json({
      message: "International KYC upload is paused until the selected R2 bucket is verified private.",
      retryable: false,
    });
  }
  if (!file || !userId) {
    return res.status(400).json({ message: "A KYC document is required." });
  }
  if (!file.buffer?.length || file.size > 10 * 1024 * 1024) {
    return res.status(413).json({ message: "KYC documents must be non-empty and no larger than 10 MB." });
  }
  if (!IDEMPOTENCY_KEY_PATTERN.test(uploadId)) {
    return res.status(400).json({ message: "A valid upload id is required." });
  }

  try {
    const detected = await fileType.fromBuffer(file.buffer);
    const contentType = String(detected?.mime || "").toLowerCase();
    if (!["application/pdf", "image/jpeg", "image/png"].includes(contentType)) {
      return res.status(415).json({ message: "Upload a valid PDF, JPEG, or PNG document." });
    }
    const data = await uploadBufferToR2({
      buffer: file.buffer,
      filename: file.originalname,
      contentType,
      userId,
      uploadId,
      folderKey: "kyc",
      cacheControl: "private, no-store",
    });
    return res.status(200).set("Cache-Control", "no-store").json({
      key: data.key,
      contentType,
      size: file.size,
      originalName: path.basename(String(file.originalname || "document")),
    });
  } catch (error: any) {
    return res.status(503).set("Cache-Control", "no-store").json({
      message: "The KYC document could not be stored securely.",
      retryable: error?.name === "AbortError" || Number(error?.statusCode || 0) >= 500,
      requestId: req.requestId || null,
    });
  }
};

export const getPresignedDownloadUrl = async (
  req: Request,
  res: Response
): Promise<any> => {
  try {
    const { keys } = req.body;

    // Validate payload
    if (!keys || (typeof keys !== "string" && !Array.isArray(keys))) {
      return res
        .status(400)
        .json({ message: "'keys' must be a string or string[]" });
    }

    const sellerId = String((req as any).user?.sub || "").trim();
    if (!sellerId) return res.status(401).json({ message: "Authentication is required." });
    const requestedKeys = Array.isArray(keys) ? keys : [keys];
    for (const requested of requestedKeys) {
      const normalized = normalizeR2ObjectKey(String(requested || ""));
      if (normalized && !isR2KycObjectKeyOwnedBySeller(normalized, sellerId)) {
        return res.status(403).json({ message: "You cannot access another seller's KYC document." });
      }
    }

    // Generate signed URL(s)
    const result = await presignDownload(keys, { checkExists: true });

    if (Array.isArray(keys)) {
      const urls = Array.isArray(result) ? result : [];
      const missingFiles = keys.filter((_, index) => !urls[index]);
      const foundCount = urls.filter(Boolean).length;
      const missingCount = missingFiles.length;

      if (missingFiles.length > 0) {
        console.warn(`⚠️ Some files not found in storage:`, missingFiles);
      }

      const message =
        missingCount === 0
          ? 'Download links are ready.'
          : foundCount > 0
            ? `${foundCount} file(s) are ready. ${missingCount} file(s) could not be found or have not been generated yet.`
            : 'None of the requested files are available yet. They may still be generating or may need to be regenerated.';

      return res.status(200).json({
        urls,
        foundCount,
        missingCount,
        missingFiles,
        message,
      });
    } else {
      if (!result || result === null) {
        return res.status(404).json({ 
          message: "This file is not available yet. It may still be generating or may need to be regenerated.",
          key: keys 
        });
      }
      return res.status(200).json({ url: result as string });
    }
  } catch (error) {
    console.error("Presign download failed:", error);
    return res
      .status(500)
      .json({ message: "Failed to generate download URL(s)" });
  }
};
