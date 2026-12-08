import multer from "multer";
import status from "http-status";
import AppError from "../errorHelpers/AppError";

const ALLOWED_IMAGE_MIME_TYPES = [
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/avif",
];

const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

export const uploadImageMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_SIZE_BYTES },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_IMAGE_MIME_TYPES.includes(file.mimetype)) {
      return cb(
        new AppError(
          status.BAD_REQUEST,
          "Invalid file type. Only JPEG, PNG, WebP, and AVIF images are allowed."
        )
      );
    }
    cb(null, true);
  },
});
