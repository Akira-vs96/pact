export const MAFIA_CARD_BACK_IMAGE = "/images/mafia/card-back.png";

export const MAFIA_ROLE_IMAGES: Record<string, string> = {
  CIVILIAN: "/images/mafia/civilian.png",
  MAFIA: "/images/mafia/mafia.png",
  DON: "/images/mafia/don.png",
  COMMISSIONER: "/images/mafia/commissioner.png",
  DOCTOR: "/images/mafia/doctor.png",
  MANIAC: "/images/mafia/maniac.png",
  COURTESAN: "/images/mafia/courtesan.png",
  STRIPPER: "/images/mafia/stripper.png",
  LAWYER: "/images/mafia/lawyer.png",
  WEREWOLF: "/images/mafia/werewolf.png",
};

export function getMafiaRoleImage(roleCode?: string | null): string {
  if (!roleCode) return MAFIA_CARD_BACK_IMAGE;
  return MAFIA_ROLE_IMAGES[roleCode] ?? MAFIA_CARD_BACK_IMAGE;
}
