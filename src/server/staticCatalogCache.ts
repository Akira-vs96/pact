import { prisma } from "@/lib/prisma";

const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes

export interface StaticCatalogs {
  subModes: Awaited<ReturnType<typeof prisma.gameSubMode.findMany>>;
  mafiaRoles: Awaited<ReturnType<typeof prisma.mafiaRole.findMany>>;
  empireThemes: Awaited<ReturnType<typeof prisma.empireTheme.findMany>>;
  bunkerCardCategories: Awaited<ReturnType<typeof prisma.bunkerCardCategory.findMany>>;
}

let cachedCatalogs: StaticCatalogs | null = null;
let cachedAt = 0;
let inflightPromise: Promise<StaticCatalogs> | null = null;

/**
 * Loads read-only seeded dictionary tables from PostgreSQL (Neon) and caches them
 * in memory to avoid repeating 3–4 identical lookup queries on every room broadcast.
 */
export async function getStaticCatalogs(): Promise<StaticCatalogs> {
  const now = Date.now();
  if (cachedCatalogs && now - cachedAt < CACHE_TTL_MS) {
    return cachedCatalogs;
  }
  if (inflightPromise) {
    return inflightPromise;
  }

  inflightPromise = Promise.all([
    prisma.gameSubMode.findMany({ orderBy: { sortOrder: "asc" } }),
    prisma.mafiaRole.findMany({ orderBy: { nightOrder: "asc" } }),
    prisma.empireTheme.findMany({ orderBy: { id: "asc" } }),
    prisma.bunkerCardCategory.findMany({ orderBy: { sortOrder: "asc" } }),
  ])
    .then(([subModes, mafiaRoles, empireThemes, bunkerCardCategories]) => {
      cachedCatalogs = {
        subModes,
        mafiaRoles,
        empireThemes,
        bunkerCardCategories,
      };
      cachedAt = Date.now();
      return cachedCatalogs;
    })
    .finally(() => {
      inflightPromise = null;
    });

  return inflightPromise;
}

export function clearStaticCatalogCache(): void {
  cachedCatalogs = null;
  cachedAt = 0;
  inflightPromise = null;
}
