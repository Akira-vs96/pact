import type { Metadata } from "next";
import { RoomClient } from "./RoomClient";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ code: string }>;
}): Promise<Metadata> {
  const { code: rawCode } = await params;
  const code = rawCode.toUpperCase();
  const title = `Комната ${code} — Pact (Пакт)`;
  const description = `Присоединяйтесь к игре в комнате ${code} на Pact — вечерние игры для компании: Бункер, Мафия и Империя.`;

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      url: `/room/${code}`,
      siteName: "Pact (Пакт)",
      locale: "ru_RU",
      type: "website",
      images: [
        {
          url: "/og-image.png",
          width: 1200,
          height: 630,
          alt: "Pact — Вечерние игры для компании",
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: ["/og-image.png"],
    },
  };
}

export default function RoomPage() {
  return <RoomClient />;
}
