#!/usr/bin/env python3
"""
Pre-renders atmospheric Russian neural voice tracks for Mafia Auto-Host
using Microsoft Edge TTS (ru-RU-DmitryNeural) and ffmpeg concatenation with
dramatic pauses and loudness normalization.
"""

import asyncio
import os
import subprocess
import tempfile
from pathlib import Path
import edge_tts

VOICE = "ru-RU-DmitryNeural"
RATE = "-12%"
PITCH = "-4Hz"

OUT_DIR = Path(__file__).resolve().parent.parent / "public" / "audio" / "mafia"

# Each track is a list of (sentence_text, pause_ms_after_sentence).
TRACKS: dict[str, list[tuple[str, int]]] = {
    "meet_mafia": [
        ("Город засыпает.", 850),
        ("Все закрывают глаза.", 950),
        ("Просыпается Мафия — посмотрите друг на друга и запомните своих.", 1100),
        ("Мафия засыпает.", 400),
    ],
    "night_start": [
        ("Наступает ночь.", 800),
        ("Город погружается во тьму.", 750),
        ("Все закрывают глаза.", 700),
    ],
    "night_mafia": [
        ("Просыпается Мафия.", 800),
        ("Выберите свою жертву в телефоне.", 600),
    ],
    "night_don": [
        ("Просыпается Дон мафии.", 800),
        ("Выберите цель для проверки и выстрела.", 600),
    ],
    "night_commissar": [
        ("Просыпается Комиссар.", 800),
        ("Выберите игрока для проверки на принадлежность к мафии.", 600),
    ],
    "night_doctor": [
        ("Просыпается Доктор.", 800),
        ("Кого вы спасёте этой ночью?", 600),
    ],
    "night_maniac": [
        ("Просыпается Маньяк.", 800),
        ("Время одиночной охоты — выберите цель.", 600),
    ],
    "night_courtesan": [
        ("Просыпается Куртизанка.", 800),
        ("Выберите того, кто проведёт эту ночь с вами и потеряет ход.", 600),
    ],
    "morning_wake": [
        ("Наступает утро.", 850),
        ("Город просыпается.", 750),
        ("Все открывают глаза и узнают итоги ночи.", 500),
    ],
    "day_discuss": [
        ("Наступает день.", 750),
        ("Обсудите ночные события и выдвиньте подозреваемых на суд.", 500),
    ],
    "day_vote": [
        ("Внимание, дневное голосование!", 850),
        ("Выберите игрока на выбывание в своих телефонах.", 500),
    ],
    "game_over": [
        ("Игра завершена!", 850),
        ("Все маски сброшены — смотрите итоги партии на экране.", 500),
    ],
}


async def synth_segment(text: str, out_path: Path) -> None:
    last_err: Exception | None = None
    for attempt in range(4):
        try:
            communicate = edge_tts.Communicate(text=text, voice=VOICE, rate=RATE, pitch=PITCH)
            await communicate.save(str(out_path))
            await asyncio.sleep(0.35)
            return
        except Exception as exc:
            last_err = exc
            await asyncio.sleep(1.5 * (attempt + 1))
    if last_err:
        raise last_err


def build_track(track_name: str, segments: list[tuple[str, int]], tmp_dir: Path) -> Path:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    final_mp3 = OUT_DIR / f"{track_name}.mp3"

    wav_parts: list[Path] = []
    for idx, (text, pause_ms) in enumerate(segments):
        raw_mp3 = tmp_dir / f"{track_name}_{idx}.mp3"
        asyncio.run(synth_segment(text, raw_mp3))

        # Decode segment to uniform 44100Hz mono WAV
        seg_wav = tmp_dir / f"{track_name}_{idx}.wav"
        subprocess.run(
            ["ffmpeg", "-y", "-i", str(raw_mp3), "-ar", "44100", "-ac", "1", str(seg_wav)],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        wav_parts.append(seg_wav)

        if pause_ms > 0:
            sil_wav = tmp_dir / f"{track_name}_{idx}_sil.wav"
            dur_sec = pause_ms / 1000.0
            subprocess.run(
                [
                    "ffmpeg",
                    "-y",
                    "-f",
                    "lavfi",
                    "-i",
                    f"anullsrc=r=44100:cl=mono",
                    "-t",
                    f"{dur_sec:.3f}",
                    str(sil_wav),
                ],
                check=True,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
            wav_parts.append(sil_wav)

    concat_list = tmp_dir / f"{track_name}_list.txt"
    concat_list.write_text(
        "\n".join(f"file '{p.as_posix()}'" for p in wav_parts),
        encoding="utf-8",
    )

    merged_wav = tmp_dir / f"{track_name}_merged.wav"
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-f",
            "concat",
            "-safe",
            "0",
            "-i",
            str(concat_list),
            "-c",
            "copy",
            str(merged_wav),
        ],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )

    # Loudness-normalize and encode to 128kbps MP3
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-i",
            str(merged_wav),
            "-af",
            "loudnorm=I=-16:TP=-1.5:LRA=11",
            "-c:a",
            "libmp3lame",
            "-b:a",
            "128k",
            "-ar",
            "44100",
            str(final_mp3),
        ],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    return final_mp3


def main() -> None:
    with tempfile.TemporaryDirectory() as tmp:
        tmp_dir = Path(tmp)
        for name, segs in TRACKS.items():
            out = build_track(name, segs, tmp_dir)
            size_kb = os.path.getsize(out) / 1024
            print(f"Generated {out.name} ({size_kb:.1f} KB)")


if __name__ == "__main__":
    main()
