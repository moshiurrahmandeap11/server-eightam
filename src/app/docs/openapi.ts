import { env } from "../config/env";

const jsonBody = (schema: Record<string, unknown>, required = true) => ({
  required,
  content: { "application/json": { schema } },
});

const okResp = (description: string) => ({
  "200": { description },
  "400": { description: "Validation or business logic error" },
  "401": { description: "Unauthorized" },
  "403": { description: "Forbidden (insufficient role/permission)" },
});

export const openApiSpec = {
  openapi: "3.0.3",
  info: {
    title: "STNN reports API",
    version: "1.0.0",
    description:
      "Bilingual (EN/RU) digital newspaper backend API with HTTP-only cookie authentication, 9-role server-side RBAC, MFA, Cloudinary media library, 8-stage editorial workflow, reader community, and admin CMS.",
  },
  servers: [
    {
      url: `${env.BACKEND_URL}/api/v1`,
      description: "Configured API Server",
    },
  ],
  tags: [
    { name: "Auth", description: "HTTP-only cookie authentication, email verification & passwords" },
    { name: "MFA", description: "TOTP Multi-Factor Authentication" },
    { name: "Users", description: "Admin user, role & contributor verification management" },
    { name: "Upload", description: "Cloudinary media upload & library" },
    { name: "Categories & Tags", description: "Bilingual categories, subcategories & tags" },
    { name: "Homepage", description: "Curated homepage modules & breaking news banner" },
    { name: "Articles", description: "Public reading, contributor drafts & 8-stage editorial workflow" },
    { name: "Community", description: "Comments, reactions, bookmarks, reports & notifications" },
    { name: "Admin & SEO", description: "Policies CMS, site settings, analytics, audit logs & SEO" },
  ],
  components: {
    securitySchemes: {
      cookieAuth: {
        type: "apiKey",
        in: "cookie",
        name: "accessToken",
        description: "HTTP-only JWT accessToken cookie set by /auth/login",
      },
    },
  },
  paths: {
    "/auth/register": {
      post: {
        tags: ["Auth"],
        summary: "Register a new user and send clickable verification email",
        requestBody: jsonBody({
          type: "object",
          required: ["email", "password", "displayName"],
          properties: {
            email: { type: "string", format: "email" },
            password: { type: "string", minLength: 8 },
            displayName: { type: "string" },
            preferredLocale: { type: "string", enum: ["EN", "RU"], default: "EN" },
          },
        }),
        responses: { "201": { description: "Registered successfully" } },
      },
    },
    "/auth/verify-email": {
      get: {
        tags: ["Auth"],
        summary: "Verify email via clickable token query param",
        parameters: [{ name: "token", in: "query", required: true, schema: { type: "string" } }],
        responses: okResp("Email verified"),
      },
      post: {
        tags: ["Auth"],
        summary: "Verify email via token in JSON body",
        requestBody: jsonBody({
          type: "object",
          required: ["token"],
          properties: { token: { type: "string" } },
        }),
        responses: okResp("Email verified"),
      },
    },
    "/auth/resend-verification": {
      post: {
        tags: ["Auth"],
        summary: "Resend verification link",
        requestBody: jsonBody({
          type: "object",
          required: ["email"],
          properties: { email: { type: "string", format: "email" } },
        }),
        responses: okResp("Verification email sent if unverified"),
      },
    },
    "/auth/login": {
      post: {
        tags: ["Auth"],
        summary: "Login and set HTTP-only accessToken & refreshToken cookies",
        requestBody: jsonBody({
          type: "object",
          required: ["email", "password"],
          properties: {
            email: { type: "string", format: "email" },
            password: { type: "string" },
          },
        }),
        responses: okResp("Login successful or MFA challenge issued"),
      },
    },
    "/auth/refresh-token": {
      post: {
        tags: ["Auth"],
        summary: "Rotate refresh token cookie and issue new accessToken cookie",
        responses: okResp("Token refreshed"),
      },
    },
    "/auth/logout": {
      post: {
        tags: ["Auth"],
        summary: "Revoke session and clear HTTP-only auth cookies",
        responses: okResp("Logged out"),
      },
    },
    "/auth/forgot-password": {
      post: {
        tags: ["Auth"],
        summary: "Send clickable password reset link to email",
        requestBody: jsonBody({
          type: "object",
          required: ["email"],
          properties: { email: { type: "string", format: "email" } },
        }),
        responses: okResp("Reset link sent if account exists"),
      },
    },
    "/auth/verify-reset-token": {
      get: {
        tags: ["Auth"],
        summary: "Validate password reset token before showing reset form",
        parameters: [{ name: "token", in: "query", required: true, schema: { type: "string" } }],
        responses: okResp("Token is valid"),
      },
      post: {
        tags: ["Auth"],
        summary: "Validate password reset token via JSON body",
        requestBody: jsonBody({
          type: "object",
          required: ["token"],
          properties: { token: { type: "string" } },
        }),
        responses: okResp("Token is valid"),
      },
    },
    "/auth/reset-password": {
      post: {
        tags: ["Auth"],
        summary: "Reset password using clickable token",
        requestBody: jsonBody({
          type: "object",
          required: ["token", "newPassword"],
          properties: {
            token: { type: "string" },
            newPassword: { type: "string", minLength: 8 },
          },
        }),
        responses: okResp("Password reset successful"),
      },
    },
    "/auth/change-password": {
      post: {
        tags: ["Auth"],
        security: [{ cookieAuth: [] }],
        summary: "Change password while logged in",
        requestBody: jsonBody({
          type: "object",
          required: ["currentPassword", "newPassword"],
          properties: {
            currentPassword: { type: "string" },
            newPassword: { type: "string", minLength: 8 },
          },
        }),
        responses: okResp("Password changed"),
      },
    },
    "/auth/me": {
      get: {
        tags: ["Auth"],
        security: [{ cookieAuth: [] }],
        summary: "Get current authenticated user profile, roles & permissions",
        responses: okResp("Current user"),
      },
      patch: {
        tags: ["Auth"],
        security: [{ cookieAuth: [] }],
        summary: "Update own profile & preferred locale",
        requestBody: jsonBody({
          type: "object",
          properties: {
            displayName: { type: "string" },
            preferredLocale: { type: "string", enum: ["EN", "RU"] },
            bioEn: { type: "string" },
            bioRu: { type: "string" },
            portraitUrl: { type: "string" },
            languages: { type: "string" },
            areasOfInterest: { type: "string" },
          },
        }),
        responses: okResp("Profile updated"),
      },
    },
    "/auth/sessions": {
      get: {
        tags: ["Auth"],
        security: [{ cookieAuth: [] }],
        summary: "List active login sessions",
        responses: okResp("Active sessions"),
      },
    },
    "/auth/sessions/revoke": {
      post: {
        tags: ["Auth"],
        security: [{ cookieAuth: [] }],
        summary: "Revoke a specific session",
        requestBody: jsonBody({
          type: "object",
          required: ["sessionId"],
          properties: { sessionId: { type: "string", format: "uuid" } },
        }),
        responses: okResp("Session revoked"),
      },
    },
    "/auth/close-account": {
      post: {
        tags: ["Auth"],
        security: [{ cookieAuth: [] }],
        summary: "Request account closure / deactivation",
        responses: okResp("Account closed"),
      },
    },
    "/auth/mfa/setup": {
      post: {
        tags: ["MFA"],
        security: [{ cookieAuth: [] }],
        summary: "Generate TOTP secret & QR code",
        responses: okResp("QR code generated"),
      },
    },
    "/auth/mfa/enable": {
      post: {
        tags: ["MFA"],
        security: [{ cookieAuth: [] }],
        summary: "Enable TOTP MFA with 6-digit code",
        requestBody: jsonBody({
          type: "object",
          required: ["code"],
          properties: { code: { type: "string", minLength: 6, maxLength: 6 } },
        }),
        responses: okResp("MFA enabled"),
      },
    },
    "/auth/mfa/verify-login": {
      post: {
        tags: ["MFA"],
        summary: "Complete MFA login using mfaChallengeToken cookie and 6-digit TOTP code",
        requestBody: jsonBody({
          type: "object",
          required: ["code"],
          properties: { code: { type: "string", minLength: 6, maxLength: 6 } },
        }),
        responses: okResp("MFA verified and session cookies issued"),
      },
    },
    "/auth/mfa/disable": {
      post: {
        tags: ["MFA"],
        security: [{ cookieAuth: [] }],
        summary: "Disable TOTP MFA",
        requestBody: jsonBody({
          type: "object",
          required: ["code"],
          properties: { code: { type: "string", minLength: 6, maxLength: 6 } },
        }),
        responses: okResp("MFA disabled"),
      },
    },
    "/users": {
      get: {
        tags: ["Users"],
        security: [{ cookieAuth: [] }],
        summary: "List users (Admin)",
        parameters: [
          { name: "page", in: "query", schema: { type: "integer" } },
          { name: "limit", in: "query", schema: { type: "integer" } },
          { name: "search", in: "query", schema: { type: "string" } },
        ],
        responses: okResp("Users list"),
      },
    },
    "/users/{id}/roles": {
      post: {
        tags: ["Users"],
        security: [{ cookieAuth: [] }],
        summary: "Assign role (with optional section scope) to user",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        requestBody: jsonBody({
          type: "object",
          required: ["roleName"],
          properties: {
            roleName: { type: "string" },
            scopedCategoryId: { type: "string", nullable: true },
          },
        }),
        responses: okResp("Role assigned"),
      },
      delete: {
        tags: ["Users"],
        security: [{ cookieAuth: [] }],
        summary: "Remove role from user",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        requestBody: jsonBody({
          type: "object",
          required: ["roleName"],
          properties: {
            roleName: { type: "string" },
            scopedCategoryId: { type: "string", nullable: true },
          },
        }),
        responses: okResp("Role removed"),
      },
    },
    "/users/{id}/status": {
      patch: {
        tags: ["Users"],
        security: [{ cookieAuth: [] }],
        summary: "Suspend or reactivate user account",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        requestBody: jsonBody({
          type: "object",
          required: ["status"],
          properties: {
            status: { type: "string", enum: ["ACTIVE", "SUSPENDED", "DELETED"] },
            reason: { type: "string" },
          },
        }),
        responses: okResp("Status updated"),
      },
    },
    "/users/{id}/verify-contributor": {
      patch: {
        tags: ["Users"],
        security: [{ cookieAuth: [] }],
        summary: "Set verified contributor badge",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        requestBody: jsonBody({
          type: "object",
          required: ["isVerifiedContributor"],
          properties: { isVerifiedContributor: { type: "boolean" } },
        }),
        responses: okResp("Contributor verification updated"),
      },
    },
    "/upload/image": {
      post: {
        tags: ["Upload"],
        security: [{ cookieAuth: [] }],
        summary: "Upload image to Cloudinary with copyright & bilingual alt-text metadata",
        requestBody: {
          required: true,
          content: {
            "multipart/form-data": {
              schema: {
                type: "object",
                required: ["file"],
                properties: {
                  file: { type: "string", format: "binary" },
                  altTextEn: { type: "string" },
                  altTextRu: { type: "string" },
                  captionEn: { type: "string" },
                  captionRu: { type: "string" },
                  creatorName: { type: "string" },
                  sourceLicence: { type: "string" },
                },
              },
            },
          },
        },
        responses: { "201": { description: "Uploaded to Cloudinary" } },
      },
    },
    "/upload/media": {
      get: {
        tags: ["Upload"],
        security: [{ cookieAuth: [] }],
        summary: "List media library for reuse",
        responses: okResp("Media library"),
      },
    },
    "/upload/media/{id}": {
      delete: {
        tags: ["Upload"],
        security: [{ cookieAuth: [] }],
        summary: "Delete media from Cloudinary and DB",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: okResp("Media deleted"),
      },
    },
    "/categories": {
      get: {
        tags: ["Categories & Tags"],
        summary: "List active categories for navigation (hides empty by default)",
        parameters: [{ name: "includeEmpty", in: "query", schema: { type: "boolean" } }],
        responses: okResp("Public categories"),
      },
      post: {
        tags: ["Categories & Tags"],
        security: [{ cookieAuth: [] }],
        summary: "Create category (Admin)",
        responses: { "201": { description: "Category created" } },
      },
    },
    "/categories/admin/all": {
      get: {
        tags: ["Categories & Tags"],
        security: [{ cookieAuth: [] }],
        summary: "List all categories including inactive/empty (Admin)",
        responses: okResp("All categories"),
      },
    },
    "/categories/reorder": {
      patch: {
        tags: ["Categories & Tags"],
        security: [{ cookieAuth: [] }],
        summary: "Reorder categories (Admin)",
        responses: okResp("Categories reordered"),
      },
    },
    "/categories/{id}": {
      patch: {
        tags: ["Categories & Tags"],
        security: [{ cookieAuth: [] }],
        summary: "Update category (Admin)",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: okResp("Category updated"),
      },
      delete: {
        tags: ["Categories & Tags"],
        security: [{ cookieAuth: [] }],
        summary: "Deactivate category (Admin)",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: okResp("Category deactivated"),
      },
    },
    "/categories/{slug}": {
      get: {
        tags: ["Categories & Tags"],
        summary: "Get category page with featured story and paginated articles",
        parameters: [{ name: "slug", in: "path", required: true, schema: { type: "string" } }],
        responses: okResp("Category page data"),
      },
    },
    "/tags": {
      get: { tags: ["Categories & Tags"], summary: "List all tags", responses: okResp("Tags") },
      post: { tags: ["Categories & Tags"], security: [{ cookieAuth: [] }], summary: "Create tag", responses: { "201": { description: "Tag created" } } },
    },
    "/tags/{id}": {
      delete: {
        tags: ["Categories & Tags"],
        security: [{ cookieAuth: [] }],
        summary: "Delete tag (Admin)",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: okResp("Tag deleted"),
      },
    },
    "/homepage": {
      get: {
        tags: ["Homepage"],
        summary: "Get curated homepage (Lead, Top Stories, Breaking, Picks, Sections, Most Read, Latest)",
        responses: okResp("Homepage modules"),
      },
    },
    "/homepage/modules": {
      put: {
        tags: ["Homepage"],
        security: [{ cookieAuth: [] }],
        summary: "Set ordered stories for a homepage module",
        responses: okResp("Module updated"),
      },
    },
    "/homepage/breaking": {
      post: {
        tags: ["Homepage"],
        security: [{ cookieAuth: [] }],
        summary: "Activate or deactivate Breaking News banner",
        responses: okResp("Breaking news updated"),
      },
    },
    "/homepage/modules/{id}": {
      delete: {
        tags: ["Homepage"],
        security: [{ cookieAuth: [] }],
        summary: "Remove a story from homepage module without deleting the article",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: okResp("Removed from homepage"),
      },
    },
    "/articles/public": {
      get: {
        tags: ["Articles"],
        summary: "Search & filter published articles",
        parameters: [
          { name: "q", in: "query", schema: { type: "string" } },
          { name: "category", in: "query", schema: { type: "string" } },
          { name: "tag", in: "query", schema: { type: "string" } },
          { name: "locale", in: "query", schema: { type: "string", enum: ["EN", "RU"] } },
          { name: "sort", in: "query", schema: { type: "string", enum: ["latest", "most_read"] } },
          { name: "page", in: "query", schema: { type: "integer" } },
        ],
        responses: okResp("Paginated published articles"),
      },
    },
    "/articles/public/{slug}": {
      get: {
        tags: ["Articles"],
        summary: "Get published article by slug (handles redirects, increments views, returns related stories)",
        parameters: [{ name: "slug", in: "path", required: true, schema: { type: "string" } }],
        responses: okResp("Published article"),
      },
    },
    "/articles/author/{userId}": {
      get: {
        tags: ["Articles"],
        summary: "Public journalist portfolio & published stories",
        parameters: [{ name: "userId", in: "path", required: true, schema: { type: "string" } }],
        responses: okResp("Author portfolio"),
      },
    },
    "/articles/my-articles": {
      get: {
        tags: ["Articles"],
        security: [{ cookieAuth: [] }],
        summary: "Contributor private dashboard articles & status counts",
        responses: okResp("Contributor articles"),
      },
    },
    "/articles": {
      post: {
        tags: ["Articles"],
        security: [{ cookieAuth: [] }],
        summary: "Create bilingual article draft",
        responses: { "201": { description: "Draft created" } },
      },
    },
    "/articles/{id}": {
      patch: {
        tags: ["Articles"],
        security: [{ cookieAuth: [] }],
        summary: "Update draft or edit article",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: okResp("Article updated"),
      },
      delete: {
        tags: ["Articles"],
        security: [{ cookieAuth: [] }],
        summary: "Delete draft/submitted article (Author or Admin)",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: okResp("Article deleted"),
      },
    },
    "/articles/{id}/submit": {
      post: {
        tags: ["Articles"],
        security: [{ cookieAuth: [] }],
        summary: "Submit draft for editorial review",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: okResp("Submitted"),
      },
    },
    "/articles/queue": {
      get: {
        tags: ["Articles"],
        security: [{ cookieAuth: [] }],
        summary: "Editorial review queue (scoped for Section Editors)",
        responses: okResp("Queue items"),
      },
    },
    "/articles/{id}/review": {
      post: {
        tags: ["Articles"],
        security: [{ cookieAuth: [] }],
        summary: "Move to IN_REVIEW, REVISION_REQUESTED, or REJECTED",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: okResp("Review recorded"),
      },
    },
    "/articles/{id}/approve": {
      post: {
        tags: ["Articles"],
        security: [{ cookieAuth: [] }],
        summary: "Approve article (enforces senior approval if sensitive)",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: okResp("Approved"),
      },
    },
    "/articles/{id}/schedule": {
      post: {
        tags: ["Articles"],
        security: [{ cookieAuth: [] }],
        summary: "Schedule future publish / unpublish",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: okResp("Scheduled"),
      },
    },
    "/articles/{id}/publish": {
      post: {
        tags: ["Articles"],
        security: [{ cookieAuth: [] }],
        summary: "Publish article immediately",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: okResp("Published"),
      },
    },
    "/articles/{id}/correction": {
      post: {
        tags: ["Articles"],
        security: [{ cookieAuth: [] }],
        summary: "Publish correction, version snapshot & optional slug redirect",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: okResp("Correction published"),
      },
    },
    "/articles/{id}/preview": {
      get: {
        tags: ["Articles"],
        security: [{ cookieAuth: [] }],
        summary: "Preview draft/submitted article (Author or Editor only)",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: okResp("Article preview"),
      },
    },
    "/articles/{id}/versions": {
      get: {
        tags: ["Articles"],
        security: [{ cookieAuth: [] }],
        summary: "Get article revision history snapshots",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: okResp("Version history"),
      },
    },
    "/articles/{id}/assign": {
      post: {
        tags: ["Articles"],
        security: [{ cookieAuth: [] }],
        summary: "Assign article to a specific editor or fact-checker",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: okResp("Editor assigned"),
      },
    },
    "/articles/{id}/internal-notes": {
      get: {
        tags: ["Articles"],
        security: [{ cookieAuth: [] }],
        summary: "Get internal editorial/fact-check notes (never public)",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: okResp("Internal notes"),
      },
      post: {
        tags: ["Articles"],
        security: [{ cookieAuth: [] }],
        summary: "Add internal editorial/fact-check note",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: { "201": { description: "Note added" } },
      },
    },
    "/articles/{id}/unpublish": {
      post: {
        tags: ["Articles"],
        security: [{ cookieAuth: [] }],
        summary: "Unpublish article back to DRAFT",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: okResp("Article unpublished"),
      },
    },
    "/articles/{id}/archive": {
      post: {
        tags: ["Articles"],
        security: [{ cookieAuth: [] }],
        summary: "Archive article",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: okResp("Article archived"),
      },
    },
    "/comments/article/{articleId}": {
      get: {
        tags: ["Community"],
        summary: "Get visible comments for an article (sort=newest|most_liked)",
        parameters: [{ name: "articleId", in: "path", required: true, schema: { type: "string" } }],
        responses: okResp("Comments list"),
      },
    },
    "/comments": {
      post: {
        tags: ["Community"],
        security: [{ cookieAuth: [] }],
        summary: "Post comment or threaded reply",
        responses: { "201": { description: "Comment posted" } },
      },
    },
    "/comments/{id}": {
      patch: {
        tags: ["Community"],
        security: [{ cookieAuth: [] }],
        summary: "Edit own comment within policy window",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: okResp("Comment updated"),
      },
      delete: {
        tags: ["Community"],
        security: [{ cookieAuth: [] }],
        summary: "Delete own comment or remove as moderator",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: okResp("Comment removed"),
      },
    },
    "/comments/{id}/moderate": {
      patch: {
        tags: ["Community"],
        security: [{ cookieAuth: [] }],
        summary: "Moderate comment (VISIBLE | HIDDEN | REMOVED)",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: okResp("Moderation applied"),
      },
    },
    "/reactions/toggle": {
      post: {
        tags: ["Community"],
        security: [{ cookieAuth: [] }],
        summary: "Toggle or change reaction (1 per user per target)",
        responses: okResp("Reaction toggled"),
      },
    },
    "/bookmarks": {
      get: {
        tags: ["Community"],
        security: [{ cookieAuth: [] }],
        summary: "List user private bookmarks",
        responses: okResp("Bookmarks"),
      },
    },
    "/bookmarks/toggle": {
      post: {
        tags: ["Community"],
        security: [{ cookieAuth: [] }],
        summary: "Bookmark or remove bookmark",
        responses: okResp("Bookmark toggled"),
      },
    },
    "/reports": {
      post: {
        tags: ["Community"],
        security: [{ cookieAuth: [] }],
        summary: "Report comment or content",
        responses: { "201": { description: "Report submitted" } },
      },
      get: {
        tags: ["Community"],
        security: [{ cookieAuth: [] }],
        summary: "Moderator report queue",
        responses: okResp("Reports queue"),
      },
    },
    "/reports/{id}/resolve": {
      patch: {
        tags: ["Community"],
        security: [{ cookieAuth: [] }],
        summary: "Resolve report and optionally warn/suspend user",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: okResp("Report resolved"),
      },
    },
    "/reports/{id}/appeal": {
      post: {
        tags: ["Community"],
        security: [{ cookieAuth: [] }],
        summary: "Submit moderation appeal",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: okResp("Appeal submitted"),
      },
    },
    "/notifications": {
      get: {
        tags: ["Community"],
        security: [{ cookieAuth: [] }],
        summary: "Get in-site notifications and unread count",
        responses: okResp("Notifications"),
      },
    },
    "/notifications/read-all": {
      patch: {
        tags: ["Community"],
        security: [{ cookieAuth: [] }],
        summary: "Mark all notifications as read",
        responses: okResp("All marked as read"),
      },
    },
    "/notifications/{id}/read": {
      patch: {
        tags: ["Community"],
        security: [{ cookieAuth: [] }],
        summary: "Mark single notification as read",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: okResp("Notification marked as read"),
      },
    },
    "/admin/policies": {
      get: {
        tags: ["Admin & SEO"],
        summary: "List all policy page slugs and titles",
        responses: okResp("Policy pages list"),
      },
    },
    "/admin/policies/{slug}": {
      get: {
        tags: ["Admin & SEO"],
        summary: "Get public bilingual policy page",
        parameters: [{ name: "slug", in: "path", required: true, schema: { type: "string" } }],
        responses: okResp("Policy page"),
      },
      put: {
        tags: ["Admin & SEO"],
        security: [{ cookieAuth: [] }],
        summary: "Update bilingual policy page (Admin)",
        parameters: [{ name: "slug", in: "path", required: true, schema: { type: "string" } }],
        responses: okResp("Policy updated"),
      },
    },
    "/admin/settings/public": {
      get: { tags: ["Admin & SEO"], summary: "Get public site settings", responses: okResp("Settings") },
    },
    "/admin/settings": {
      put: {
        tags: ["Admin & SEO"],
        security: [{ cookieAuth: [] }],
        summary: "Update site settings (Admin)",
        responses: okResp("Settings updated"),
      },
    },
    "/admin/dashboard": {
      get: { tags: ["Admin & SEO"], security: [{ cookieAuth: [] }], summary: "Admin dashboard counts", responses: okResp("Dashboard") },
    },
    "/admin/analytics": {
      get: { tags: ["Admin & SEO"], security: [{ cookieAuth: [] }], summary: "Popular articles & engagement summary", responses: okResp("Analytics") },
    },
    "/admin/audit-logs": {
      get: { tags: ["Admin & SEO"], security: [{ cookieAuth: [] }], summary: "View immutable audit logs (Admin)", responses: okResp("Audit logs") },
    },
    "/admin/seo/urls": {
      get: { tags: ["Admin & SEO"], summary: "Get published URLs for Next.js XML sitemap generation", responses: okResp("SEO URLs") },
    },
  },
};
