import "dotenv/config";
import bcrypt from "bcryptjs";
import { PrismaClient, RoleName } from "../src/generated/prisma";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter });

const PERMISSIONS: { code: string; description: string }[] = [
  { code: "article:read_public", description: "Read published articles" },
  { code: "article:react", description: "Like or react to articles" },
  { code: "article:bookmark", description: "Bookmark articles" },
  { code: "comment:create", description: "Create comments and replies" },
  { code: "comment:report", description: "Report inappropriate content" },
  { code: "article:create_draft", description: "Create and edit own drafts" },
  { code: "article:submit", description: "Submit own draft for editorial review" },
  { code: "media:upload", description: "Upload media assets" },
  { code: "article:internal_notes", description: "Add internal editorial/fact-check notes" },
  { code: "article:review", description: "Review submissions and request revisions" },
  { code: "article:publish", description: "Approve, schedule, publish, or unpublish articles" },
  { code: "article:approve_sensitive", description: "Approve sensitive stories and corrections" },
  { code: "homepage:curate", description: "Curate homepage modules and breaking banner" },
  { code: "comment:moderate", description: "Hide, remove, restore comments and suspend users" },
  { code: "user:manage_roles", description: "Manage users, roles, and contributor verification" },
  { code: "category:manage", description: "Create and manage categories and tags" },
  { code: "system:settings", description: "Manage system settings and view audit logs" },
];

const ROLE_PERMISSION_MAP: Record<RoleName, string[]> = {
  VISITOR: ["article:read_public"],
  REGISTERED_READER: [
    "article:read_public",
    "article:react",
    "article:bookmark",
    "comment:create",
    "comment:report",
  ],
  CONTRIBUTOR: [
    "article:read_public",
    "article:react",
    "article:bookmark",
    "comment:create",
    "comment:report",
    "article:create_draft",
    "article:submit",
    "media:upload",
  ],
  COPY_EDITOR: [
    "article:read_public",
    "article:react",
    "article:bookmark",
    "comment:create",
    "comment:report",
    "article:internal_notes",
    "article:review",
  ],
  SECTION_EDITOR: [
    "article:read_public",
    "article:react",
    "article:bookmark",
    "comment:create",
    "comment:report",
    "article:create_draft",
    "article:submit",
    "media:upload",
    "article:internal_notes",
    "article:review",
    "article:publish",
    "comment:moderate",
  ],
  MANAGING_EDITOR: [
    "article:read_public",
    "article:react",
    "article:bookmark",
    "comment:create",
    "comment:report",
    "article:create_draft",
    "article:submit",
    "media:upload",
    "article:internal_notes",
    "article:review",
    "article:publish",
    "homepage:curate",
  ],
  EDITOR_IN_CHIEF: [
    "article:read_public",
    "article:react",
    "article:bookmark",
    "comment:create",
    "comment:report",
    "article:create_draft",
    "article:submit",
    "media:upload",
    "article:internal_notes",
    "article:review",
    "article:publish",
    "article:approve_sensitive",
    "homepage:curate",
    "comment:moderate",
  ],
  COMMENT_MODERATOR: [
    "article:read_public",
    "article:react",
    "article:bookmark",
    "comment:create",
    "comment:report",
    "comment:moderate",
  ],
  ADMIN: [
    "article:read_public",
    "article:react",
    "article:bookmark",
    "comment:create",
    "comment:report",
    "media:upload",
    "user:manage_roles",
    "category:manage",
    "system:settings",
  ],
};

async function main() {
  console.log("Seeding permissions and 9 newsroom roles...");

  for (const perm of PERMISSIONS) {
    await prisma.permission.upsert({
      where: { code: perm.code },
      update: { description: perm.description },
      create: perm,
    });
  }

  for (const [roleName, permCodes] of Object.entries(ROLE_PERMISSION_MAP)) {
    const role = await prisma.role.upsert({
      where: { name: roleName as RoleName },
      update: {},
      create: { name: roleName as RoleName, description: `${roleName} newsroom role` },
    });

    for (const code of permCodes) {
      const perm = await prisma.permission.findUnique({ where: { code } });
      if (perm) {
        await prisma.rolePermission.upsert({
          where: { roleId_permissionId: { roleId: role.id, permissionId: perm.id } },
          update: {},
          create: { roleId: role.id, permissionId: perm.id },
        });
      }
    }
  }

  console.log("RBAC seed complete.");

  const DEFAULT_CATEGORIES = [
    { slug: "world", nameEn: "World", nameRu: "Мир", displayOrder: 1 },
    { slug: "campus", nameEn: "Campus", nameRu: "Кампус", displayOrder: 2 },
    { slug: "politics-society", nameEn: "Politics & Society", nameRu: "Политика и общество", displayOrder: 3 },
    { slug: "culture", nameEn: "Culture", nameRu: "Культура", displayOrder: 4 },
    { slug: "sports", nameEn: "Sports", nameRu: "Спорт", displayOrder: 5 },
    { slug: "technology", nameEn: "Technology", nameRu: "Технологии", displayOrder: 6 },
    { slug: "opinion", nameEn: "Opinion", nameRu: "Мнения", displayOrder: 7 },
    { slug: "interviews", nameEn: "Interviews", nameRu: "Интервью", displayOrder: 8 },
    { slug: "photo-stories", nameEn: "Photo Stories", nameRu: "Фотоистории", displayOrder: 9 },
  ];

  for (const cat of DEFAULT_CATEGORIES) {
    await prisma.category.upsert({
      where: { slug: cat.slug },
      update: {},
      create: cat,
    });
  }

  await prisma.siteSetting.upsert({
    where: { id: "default" },
    update: {},
    create: {
      id: "default",
      siteTitle: "8AM NEWS",
      taglineEn: "The World, Through Student Journalism.",
      taglineRu: "Мир глазами студенческой журналистики.",
      timezone: process.env.DEFAULT_TIMEZONE || "UTC",
      commentPolicyEn: "Be respectful, stay on topic, and avoid personal attacks or misinformation.",
      commentPolicyRu: "Будьте уважительны, придерживайтесь темы и избегайте оскорблений или дезинформации.",
    },
  });

  const DEFAULT_POLICIES = [
    { slug: "about", titleEn: "About 8AM NEWS", titleRu: "О 8AM NEWS" },
    { slug: "contact", titleEn: "Contact Us", titleRu: "Контакты" },
    { slug: "editorial-policy", titleEn: "Editorial Policy", titleRu: "Редакционная политика" },
    { slug: "corrections", titleEn: "Corrections Policy", titleRu: "Политика исправлений" },
    { slug: "privacy", titleEn: "Privacy Policy", titleRu: "Политика конфиденциальности" },
    { slug: "terms", titleEn: "Terms of Use", titleRu: "Условия использования" },
    { slug: "comment-policy", titleEn: "Comment Policy", titleRu: "Правила комментирования" },
  ];

  for (const p of DEFAULT_POLICIES) {
    await prisma.policyPage.upsert({
      where: { slug: p.slug },
      update: {},
      create: {
        slug: p.slug,
        titleEn: p.titleEn,
        titleRu: p.titleRu,
        bodyHtmlEn: `<p>${p.titleEn} content to be updated by administrators.</p>`,
        bodyHtmlRu: `<p>${p.titleRu} — содержание будет обновлено администраторами.</p>`,
      },
    });
  }

  console.log("Categories, site settings, and policy pages seeded.");

  const adminEmail = process.env.ADMIN_EMAIL?.toLowerCase().trim();
  const adminPassword = process.env.ADMIN_PASSWORD;
  const adminDisplayName = process.env.ADMIN_DISPLAY_NAME || "Admin";

  if (adminEmail && adminPassword) {
    const existingAdmin = await prisma.user.findUnique({ where: { email: adminEmail } });
    const passwordHash = await bcrypt.hash(adminPassword, 12);

    const adminUser = existingAdmin
      ? await prisma.user.update({
          where: { id: existingAdmin.id },
          data: { emailVerified: true, isVerifiedContributor: true },
        })
      : await prisma.user.create({
          data: {
            email: adminEmail,
            passwordHash,
            displayName: adminDisplayName,
            emailVerified: true,
            isVerifiedContributor: true,
            profile: { create: {} },
          },
        });

    const rolesToGrant = await prisma.role.findMany({
      where: {
        name: {
          in: [
            RoleName.ADMIN,
            RoleName.EDITOR_IN_CHIEF,
            RoleName.MANAGING_EDITOR,
            RoleName.CONTRIBUTOR,
            RoleName.COMMENT_MODERATOR,
          ],
        },
      },
    });

    for (const r of rolesToGrant) {
      const hasRole = await prisma.userRole.findFirst({
        where: { userId: adminUser.id, roleId: r.id, scopedCategoryId: null },
      });
      if (!hasRole) {
        await prisma.userRole.create({
          data: { userId: adminUser.id, roleId: r.id },
        });
      }
    }

    console.log(`Admin roles ensured for ${adminEmail}`);
  } else {
    console.log("ADMIN_EMAIL or ADMIN_PASSWORD not set in .env; skipping admin seed.");
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
