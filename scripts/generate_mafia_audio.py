#!/usr/bin/env python3
"""
Pre-renders atmospheric native Russian neural voice tracks for Mafia Auto-Host
using Silero TTS v4 (speaker 'eugene', zero foreign accent) and ffmpeg
concatenation with dramatic pauses, noir pacing, and loudness normalization.
"""

import os
import subprocess
import tempfile
import urllib.request
from pathlib import Path
import numpy as np
import scipy.io.wavfile as wavfile
import torch

MODEL_URL = "https://models.silero.ai/models/tts/ru/v4_ru.pt"
MODEL_PATH = Path("/tmp/silero_v4_ru.pt")
SPEAKER = "eugene"
SAMPLE_RATE = 48000

OUT_DIR = Path(__file__).resolve().parent.parent / "public" / "audio" / "mafia"

# Each track is a list of (russian_text_with_optional_stress_marks, pause_ms_after_sentence).
TRACKS: dict[str, list[tuple[str, int]]] = {
    "meet_mafia": [
        ("Г+ород засып+ает.", 850),
        ("Все закрыв+ают глаз+а.", 950),
        ("Просып+ается М+афия — посмотр+ите друг на др+уга и зап+омните сво+их.", 1100),
        ("М+афия засып+ает.", 400),
    ],
    "night_start": [
        ("Наступ+ает ночь.", 800),
        ("Г+ород погруж+ается во тьму.", 750),
        ("Все закрыв+ают глаз+а.", 700),
    ],
    "night_mafia": [
        ("Просып+ается М+афия.", 800),
        ("В+ыберите сво+ю ж+ертву в телеф+оне.", 600),
    ],
    "night_don": [
        ("Просып+ается Дон м+афии.", 800),
        ("В+ыберите цель для пров+ерки и в+ыстрела.", 600),
    ],
    "night_commissar": [
        ("Просып+ается Комисс+ар.", 800),
        ("В+ыберите игрок+а для пров+ерки на принадл+ежность к м+афии.", 600),
    ],
    "night_doctor": [
        ("Просып+ается Д+октор.", 800),
        ("Ког+о вы спас+ёте +этой н+очью?", 600),
    ],
    "night_maniac": [
        ("Просып+ается Мань+як.", 800),
        ("Вр+емя один+очной ох+оты — в+ыберите цель.", 600),
    ],
    "night_courtesan": [
        ("Просып+ается Куртиз+анка.", 800),
        ("В+ыберите тог+о, кто провед+ёт +эту ночь с в+ами и потер+яет ход.", 600),
    ],
    "morning_wake": [
        ("Наступ+ает +утро.", 850),
        ("Г+ород просып+ается.", 750),
        ("Все открыв+ают глаз+а и узна+ют ит+оги н+очи.", 500),
    ],
    "day_discuss": [
        ("Наступ+ает день.", 750),
        ("Обсуд+ите ночн+ые соб+ытия и в+ыдвиньте подозрева+емых на суд.", 500),
    ],
    "day_vote": [
        ("Вним+ание, дневн+ое голосов+ание!", 850),
        ("В+ыберите игрок+а на выбыв+ание в сво+их телеф+онах.", 500),
    ],
    "game_over": [
        ("Игр+а завершен+а!", 850),
        ("Все м+аски сбр+ошены — смотр+ите ит+оги п+артии на экр+ане.", 500),
    ],
}


def load_model():
    if not MODEL_PATH.exists():
        print(f"Downloading Silero v4 model to {MODEL_PATH}...")
        urllib.request.urlretrieve(MODEL_URL, MODEL_PATH)

    device = torch.device("cpu")
    torch.set_num_threads(4)
    model = torch.package.PackageImporter(str(MODEL_PATH)).load_pickle("tts_models", "model")
    model.to(device)
    return model


def synth_segment(model, text: str, out_wav: Path) -> None:
    audio_tensor = model.apply_tts(
        text=text,
        speaker=SPEAKER,
        sample_rate=SAMPLE_RATE,
        put_accent=True,
        put_yo=True,
    )
    samples = np.clip(audio_tensor.cpu().numpy(), -1.0, 1.0)
    pcm16 = (samples * 32767.0).astype(np.int16)
    wavfile.write(str(out_wav), SAMPLE_RATE, pcm16)


def build_track(model, track_name: str, segments: list[tuple[str, int]], tmp_dir: Path) -> Path:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    final_mp3 = OUT_DIR / f"{track_name}.mp3"

    wav_parts: list[Path] = []
    for idx, (text, pause_ms) in enumerate(segments):
        raw_wav = tmp_dir / f"{track_name}_{idx}_raw.wav"
        seg_wav = tmp_dir / f"{track_name}_{idx}.wav"
        synth_segment(model, text, raw_wav)

        # Slightly slower noir cadence (atempo=0.94) and uniform 44100Hz mono WAV
        subprocess.run(
            [
                "ffmpeg",
                "-y",
                "-i",
                str(raw_wav),
                "-af",
                "atempo=0.94",
                "-ar",
                "44100",
                "-ac",
                "1",
                str(seg_wav),
            ],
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
                    "anullsrc=r=44100:cl=mono",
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
    model = load_model()
    with tempfile.TemporaryDirectory() as tmp:
        tmp_dir = Path(tmp)
        for name, segs in TRACKS.items():
            out = build_track(model, name, segs, tmp_dir)
            size_kb = os.path.getsize(out) / 1024
            print(f"Generated {out.name} ({size_kb:.1f} KB)")


if __name__ == "__main__":
    main()
