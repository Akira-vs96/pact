export const BUNKER_CATEGORY_IMAGES: Record<string, string> = {
  PROFESSION: "/images/bunker/profession.svg",
  BIOLOGY: "/images/bunker/biology.svg",
  HEALTH: "/images/bunker/health.svg",
  PHOBIA: "/images/bunker/phobia.svg",
  HOBBY: "/images/bunker/hobby.svg",
  LUGGAGE: "/images/bunker/luggage.svg",
  FACT: "/images/bunker/fact.svg",
  SPECIAL_ACTION: "/images/bunker/special-action.svg",
};

export const BUNKER_BOARD_IMAGES = {
  CATASTROPHE: "/images/bunker/catastrophe.svg",
  FACILITY: "/images/bunker/facility.svg",
  EVENT: "/images/bunker/event.svg",
} as const;

export function getBunkerCategoryImage(categoryCode?: string | null): string {
  if (!categoryCode) return BUNKER_CATEGORY_IMAGES.FACT;
  return BUNKER_CATEGORY_IMAGES[categoryCode] ?? BUNKER_CATEGORY_IMAGES.FACT;
}
