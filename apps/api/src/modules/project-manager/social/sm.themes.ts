import {
  desc,
  eq,
  pmSmThemes,
  type DatabaseExecutor,
  type PmSmThemeRow,
} from '@ai-preneur/database';
import {
  SM_PALETTES,
  SM_THEME_PREFIX,
  type SmPaletteColors,
  type SmThemeDto,
} from '@ai-preneur/shared';

/**
 * Video themes made by the AI Designer (palette + background motif). A campaign stores
 * its theme as a built-in palette key or `tema:<id>`; renders snapshot that value and
 * load the theme when they run (a deleted theme falls back to the default palette).
 */

export const themeRef = (id: string) => `${SM_THEME_PREFIX}${id}`;
export const themeIdOf = (ref: string): string | null =>
  ref.startsWith(SM_THEME_PREFIX) ? ref.slice(SM_THEME_PREFIX.length) : null;

/** A campaign's stored theme as shown/used (unknown values → default). */
export function normalizeThemeRef(value: string | null | undefined): string {
  if (!value) return 'ungu';
  if (themeIdOf(value)) return value;
  return SM_PALETTES.find((name) => name === value) ?? 'ungu';
}

export async function listThemes(db: DatabaseExecutor): Promise<PmSmThemeRow[]> {
  return db.select().from(pmSmThemes).orderBy(desc(pmSmThemes.createdAt));
}

export async function findTheme(
  db: DatabaseExecutor,
  id: string,
): Promise<PmSmThemeRow | undefined> {
  const [row] = await db.select().from(pmSmThemes).where(eq(pmSmThemes.id, id));
  return row;
}

export function toThemeDto(row: PmSmThemeRow, campaignId: string | null): SmThemeDto {
  return {
    id: row.id,
    ref: themeRef(row.id),
    name: row.name,
    description: row.description,
    colors: row.colors as SmPaletteColors,
    motif: row.motif,
    forThisCampaign: campaignId !== null && row.campaignId === campaignId,
    createdAt: row.createdAt.toISOString(),
  };
}

/** The renderer's theme for a stored value (null = use the built-in palette key). */
export async function renderTheme(
  db: DatabaseExecutor,
  ref: string | undefined,
): Promise<{ colors: SmPaletteColors; motif: string | null } | null> {
  const id = ref ? themeIdOf(ref) : null;
  if (!id) return null;
  const row = await findTheme(db, id);
  return row ? { colors: row.colors as SmPaletteColors, motif: row.motif } : null;
}
