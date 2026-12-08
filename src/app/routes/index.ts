import { Router } from "express";
import { authRoutes } from "../module/auth/auth.route";
import { uploadRoutes } from "../module/upload/upload.route";
import { userRoutes } from "../module/user/user.route";
import { categoryRoutes } from "../module/category/category.route";
import { tagRoutes } from "../module/tag/tag.route";
import { homepageRoutes } from "../module/homepage/homepage.route";
import { articleRoutes } from "../module/article/article.route";
import { commentRoutes } from "../module/comment/comment.route";
import { reactionRoutes } from "../module/reaction/reaction.route";
import { bookmarkRoutes } from "../module/bookmark/bookmark.route";
import { reportRoutes } from "../module/report/report.route";
import { notificationRoutes } from "../module/notification/notification.route";
import { adminRoutes } from "../module/admin/admin.route";
import { eventsRoutes } from "../module/events/events.route";

const router = Router();

router.use("/auth", authRoutes);
router.use("/upload", uploadRoutes);
router.use("/users", userRoutes);
router.use("/categories", categoryRoutes);
router.use("/tags", tagRoutes);
router.use("/homepage", homepageRoutes);
router.use("/articles", articleRoutes);
router.use("/comments", commentRoutes);
router.use("/reactions", reactionRoutes);
router.use("/bookmarks", bookmarkRoutes);
router.use("/reports", reportRoutes);
router.use("/notifications", notificationRoutes);
router.use("/admin", adminRoutes);
router.use("/events", eventsRoutes);

export const IndexRoutes = router;
