import status from "http-status";
import { prisma } from "../../lib/prisma";
import AppError from "../../errorHelpers/AppError";
import { deleteFromCloudinary, uploadBufferToCloudinary } from "../../utils/cloudinary";
import { auditLog } from "../../utils/audit";

interface IUploadMetadata {
  altTextEn?: string;
  altTextRu?: string;
  captionEn?: string;
  captionRu?: string;
  creatorName?: string;
  sourceLicence?: string;
  folder?: string;
}

export const uploadService = {
  uploadImage: async (
    file: Express.Multer.File,
    uploaderId: string,
    metadata: IUploadMetadata,
    ipAddress?: string
  ) => {
    const folder = metadata.folder || "eightam/media";
    const uploaded = await uploadBufferToCloudinary(file.buffer, folder);

    const media = await prisma.media.create({
      data: {
        publicId: uploaded.public_id,
        url: uploaded.secure_url,
        mimeType: file.mimetype,
        bytes: uploaded.bytes,
        width: uploaded.width ?? null,
        height: uploaded.height ?? null,
        altTextEn: metadata.altTextEn ?? null,
        altTextRu: metadata.altTextRu ?? null,
        captionEn: metadata.captionEn ?? null,
        captionRu: metadata.captionRu ?? null,
        creatorName: metadata.creatorName ?? null,
        sourceLicence: metadata.sourceLicence ?? null,
        uploaderId,
      },
    });

    await auditLog({
      actorId: uploaderId,
      action: "MEDIA_UPLOADED",
      objectType: "Media",
      objectId: media.id,
      ipAddress,
    });

    return media;
  },

  listMedia: async (page = 1, limit = 20, search?: string) => {
    const skip = (page - 1) * limit;
    const where = search
      ? {
          OR: [
            { altTextEn: { contains: search, mode: "insensitive" as const } },
            { altTextRu: { contains: search, mode: "insensitive" as const } },
            { captionEn: { contains: search, mode: "insensitive" as const } },
            { creatorName: { contains: search, mode: "insensitive" as const } },
            { sourceLicence: { contains: search, mode: "insensitive" as const } },
          ],
        }
      : {};

    const [items, total] = await Promise.all([
      prisma.media.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: "desc" },
        include: {
          uploader: { select: { id: true, displayName: true } },
        },
      }),
      prisma.media.count({ where }),
    ]);

    return {
      items,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  },

  updateMedia: async (
    mediaId: string,
    payload: {
      altTextEn?: string | null;
      altTextRu?: string | null;
      captionEn?: string | null;
      captionRu?: string | null;
      creatorName?: string | null;
      sourceLicence?: string | null;
    },
    actorId: string,
    ipAddress?: string
  ) => {
    const existing = await prisma.media.findUnique({ where: { id: mediaId } });
    if (!existing) {
      throw new AppError(status.NOT_FOUND, "Media record not found.");
    }

    const updated = await prisma.media.update({
      where: { id: mediaId },
      data: payload,
      include: { uploader: { select: { id: true, displayName: true } } },
    });

    await auditLog({
      actorId,
      action: "MEDIA_UPDATED",
      objectType: "Media",
      objectId: mediaId,
      ipAddress,
    });

    return updated;
  },

  deleteMedia: async (mediaId: string, actorId: string, ipAddress?: string) => {
    const media = await prisma.media.findUnique({ where: { id: mediaId } });
    if (!media) {
      throw new AppError(status.NOT_FOUND, "Media record not found.");
    }

    await deleteFromCloudinary(media.publicId);
    await prisma.media.delete({ where: { id: mediaId } });

    await auditLog({
      actorId,
      action: "MEDIA_DELETED",
      objectType: "Media",
      objectId: mediaId,
      ipAddress,
    });

    return { deleted: true };
  },
};
