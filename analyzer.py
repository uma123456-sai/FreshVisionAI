"""
analyzer.py — Image Analysis Engine for FreshVision AI
======================================================

This beginner-friendly module inspects an uploaded fruit or vegetable image
and estimates whether it looks FRESH or ROTTEN, along with a confidence score
and human-readable visual indicators.

How this starter version works:
- It uses lightweight computer vision (Pillow only — no giant ML downloads).
- It separates the produce from a plain background by sampling border pixels.
- It converts pixels from RGB to HSV (Hue, Saturation, Value/Brightness).
- It measures key visual freshness clues:
    1. Color vibrancy (fresh produce is usually more saturated and vivid)
    2. Dark/spoilage spots (localized dark muddy patches relative to the fruit)
    3. Browning/bruising (dull brown-amber pixels with low-to-medium brightness)
    4. Dull gray/mold-like patches (desaturated mid-tone blemishes)
    5. Surface uniformity (smooth natural shading vs. patchy blotches)

Transparency note:
This starter analyzer is a heuristic computer-vision preview, NOT a trained
deep-learning model. Once you train a real CNN model (for example with
TensorFlow/Keras or PyTorch on a fresh/rotten dataset), save it in `model/`
and plug it into `predict_with_ml_model()` below — `app.py` and the frontend
will continue working without any changes.
"""

from __future__ import annotations

import colorsys
import math
from pathlib import Path
from typing import Any

from PIL import Image, ImageOps, UnidentifiedImageError

ENGINE_NAME = "Heuristic Computer Vision (Starter)"
WORKING_SIZE = 160  # Resize image for fast, consistent analysis

# Future upgrade slot: point this to your trained model file inside model/
MODEL_DIR = Path(__file__).resolve().parent / "model"


def _clamp(value: float, low: float = 0.0, high: float = 100.0) -> float:
    """Keep a number safely inside [low, high]."""
    return max(low, min(high, value))


def _color_distance(c1: tuple[int, int, int], c2: tuple[int, int, int]) -> float:
    """Euclidean distance between two RGB colors."""
    return math.sqrt(
        (c1[0] - c2[0]) ** 2 + (c1[1] - c2[1]) ** 2 + (c1[2] - c2[2]) ** 2
    )


def _estimate_background_rgb(
    pixels: list[tuple[int, int, int, int]], width: int, height: int
) -> tuple[tuple[int, int, int], bool]:
    """
    Estimate the background color by looking at pixels along the image border.
    Returns (estimated_rgb, has_uniform_background).
    """
    border: list[tuple[int, int, int]] = []
    step_x = max(1, width // 20)
    step_y = max(1, height // 20)

    for x in range(0, width, step_x):
        for y in (0, height - 1):
            r, g, b, a = pixels[y * width + x]
            if a > 30:
                border.append((r, g, b))

    for y in range(0, height, step_y):
        for x in (0, width - 1):
            r, g, b, a = pixels[y * width + x]
            if a > 30:
                border.append((r, g, b))

    if len(border) < 8:
        return (255, 255, 255), False

    # Use median per channel so a single fruit edge touching the border doesn't skew it
    rs = sorted(c[0] for c in border)
    gs = sorted(c[1] for c in border)
    bs = sorted(c[2] for c in border)
    mid = len(border) // 2
    bg_rgb = (rs[mid], gs[mid], bs[mid])

    # Check whether the border is reasonably uniform (studio photo / solid table)
    close_count = sum(1 for c in border if _color_distance(c, bg_rgb) < 42)
    is_uniform = (close_count / len(border)) >= 0.60
    return bg_rgb, is_uniform


def _extract_foreground_pixels(
    image: Image.Image,
) -> tuple[list[tuple[int, int, int]], int, int, list[list[float]]]:
    """
    Return foreground RGB pixels (attempting to ignore transparent or solid
    backgrounds) along with a 2D brightness grid for surface-texture analysis.
    """
    rgba = image.convert("RGBA")
    width, height = rgba.size
    raw_pixels = list(
        rgba.get_flattened_data()
        if hasattr(rgba, "get_flattened_data")
        else rgba.getdata()
    )
    bg_rgb, has_uniform_bg = _estimate_background_rgb(raw_pixels, width, height)

    foreground: list[tuple[int, int, int]] = []
    # Keep a mask of foreground brightness values for local contrast checks
    value_grid: list[list[float]] = [[-1.0 for _ in range(width)] for _ in range(height)]

    for y in range(height):
        row_offset = y * width
        for x in range(width):
            r, g, b, a = raw_pixels[row_offset + x]
            if a < 128:
                continue  # Ignore transparent background pixels

            # Skip solid background pixels when the border looks uniform
            if has_uniform_bg and _color_distance((r, g, b), bg_rgb) < 34:
                continue

            foreground.append((r, g, b))
            value_grid[y][x] = max(r, g, b) / 255.0

    # Fallback: if masking removed too much (e.g., tightly cropped white fruit on white bg),
    # analyze the central 70% box of non-transparent pixels instead.
    total_pixels = width * height
    if len(foreground) < total_pixels * 0.08:
        foreground = []
        value_grid = [[-1.0 for _ in range(width)] for _ in range(height)]
        x_min, x_max = int(width * 0.15), int(width * 0.85)
        y_min, y_max = int(height * 0.15), int(height * 0.85)
        for y in range(y_min, y_max):
            for x in range(x_min, x_max):
                r, g, b, a = raw_pixels[y * width + x]
                if a >= 128:
                    foreground.append((r, g, b))
                    value_grid[y][x] = max(r, g, b) / 255.0

    return foreground, width, height, value_grid


def _confidence_label(confidence: float) -> str:
    """Convert a numeric confidence percentage into a friendly label."""
    if confidence >= 82:
        return "High confidence"
    if confidence >= 65:
        return "Moderate confidence"
    return "Low confidence — check closely"


def _build_explanation(
    status: str,
    dark_spot_pct: float,
    browning_pct: float,
    gray_mold_pct: float,
    avg_sat_pct: float,
    uniformity_score: float,
) -> tuple[str, str]:
    """Generate a clear, beginner-friendly explanation and practical tip."""
    reasons: list[str] = []

    if status == "fresh":
        if avg_sat_pct >= 45:
            reasons.append("vibrant natural color")
        if dark_spot_pct < 6:
            reasons.append("very few dark spots")
        if browning_pct < 12:
            reasons.append("minimal browning or bruising")
        if uniformity_score >= 65:
            reasons.append("even surface appearance")

        if reasons:
            summary = (
                "The image shows strong freshness signs, including "
                + ", ".join(reasons[:-1])
                + (" and " + reasons[-1] if len(reasons) > 1 else reasons[0])
                + "."
            )
        else:
            summary = (
                "Overall color and surface indicators lean fresh, with limited "
                "signs of decay."
            )
        tip = (
            "Store in a cool, dry place or refrigerator compartment suited to this "
            "produce. Always check texture and smell before eating."
        )
    else:
        if dark_spot_pct >= 9:
            reasons.append(f"noticeable dark/spoilage patches ({dark_spot_pct:.1f}%)")
        if browning_pct >= 16:
            reasons.append(f"elevated browning tones ({browning_pct:.1f}%)")
        if gray_mold_pct >= 10:
            reasons.append(f"dull gray/cloudy patches ({gray_mold_pct:.1f}%)")
        if avg_sat_pct < 32:
            reasons.append("dull, faded color vibrancy")
        if uniformity_score < 50:
            reasons.append("uneven, blotchy surface texture")

        if reasons:
            summary = (
                "The image shows potential spoilage cues such as "
                + ", ".join(reasons[:-1])
                + (" and " + reasons[-1] if len(reasons) > 1 else reasons[0])
                + "."
            )
        else:
            summary = (
                "Color dullness and surface irregularity suggest this produce may "
                "be overripe or starting to spoil."
            )
        tip = (
            "Inspect closely for soft spots, leakage, foul odor, or fuzzy mold. "
            "Avoid eating spoiled produce and separate it from fresh items."
        )

    return summary, tip


def predict_with_ml_model(image_path: str) -> dict[str, Any] | None:
    """
    Placeholder hook for a future trained ML model (TensorFlow/Keras or PyTorch).
    When you place a trained model in `model/` and implement loading here,
    return a dictionary matching the response schema from `analyze_image()`.
    Returning `None` tells `analyze_image()` to use the built-in CV starter engine.
    """
    return None


def analyze_image(image_path: str) -> dict[str, Any]:
    """
    Analyze a fruit or vegetable image file and return a structured dictionary
    with prediction label, confidence score, visual metrics, and explanation.

    Raises:
        ValueError: If the file cannot be opened as a valid image.
    """
    # 1. Use a real ML model if one has been wired up in the future
    ml_result = predict_with_ml_model(image_path)
    if ml_result is not None:
        return ml_result

    # 2. Load and validate the uploaded image using Pillow
    try:
        with Image.open(image_path) as img:
            img = ImageOps.exif_transpose(img)  # Respect phone camera orientation
            orig_width, orig_height = img.size
            working = img.copy()
            working.thumbnail((WORKING_SIZE, WORKING_SIZE), Image.Resampling.LANCZOS)
    except (UnidentifiedImageError, OSError) as exc:
        raise ValueError("The uploaded file is not a valid or readable image.") from exc

    # 3. Extract foreground produce pixels (ignoring simple backgrounds)
    foreground, width, height, value_grid = _extract_foreground_pixels(working)
    if not foreground:
        raise ValueError("Could not detect enough visible image content to analyze.")

    # 4. Convert RGB pixels to HSV and gather visual statistics
    hsv_pixels = [
        colorsys.rgb_to_hsv(r / 255.0, g / 255.0, b / 255.0) for r, g, b in foreground
    ]
    total = len(hsv_pixels)

    values = sorted(v for _, _, v in hsv_pixels)
    median_v = values[total // 2]
    avg_s = sum(s for _, s, _ in hsv_pixels) / total
    avg_v = sum(v for _, _, v in hsv_pixels) / total

    # Counters for visual spoilage indicators
    dark_spots = 0
    browning_pixels = 0
    gray_mold_pixels = 0
    vibrant_pixels = 0

    for h, s, v in hsv_pixels:
        hue_deg = h * 360.0

        # Naturally vibrant produce pixels (vivid red, orange, yellow, green, purple)
        if s >= 0.42 and v >= 0.28:
            vibrant_pixels += 1

        # Dark / necrotic spoilage spots:
        # Must be very dark overall AND not a strongly saturated dark purple/blue/green
        # (so fresh eggplant, grapes, and blueberries are less likely to be misflagged).
        is_dark_spot = (
            (v < 0.16 and s < 0.55)
            or (v < 0.24 and median_v > 0.45 and (median_v - v) > 0.28 and s < 0.60)
        )
        if is_dark_spot:
            dark_spots += 1

        # Browning / bruising tones:
        # Dull orange-amber-brown hue band with moderate-to-low brightness and saturation.
        is_brown_tone = (
            10.0 <= hue_deg <= 48.0
            and 0.14 <= v <= 0.56
            and 0.18 <= s <= 0.68
            and (v < 0.42 or s < 0.50)
        )
        if is_brown_tone:
            browning_pixels += 1

        # Dull gray / cloudy mold-like patches (skip bright crisp specular highlights)
        is_gray_mold = (
            s < 0.14
            and 0.30 <= v <= 0.78
            and (avg_s > 0.22)  # Only flag gray contrast when overall produce has color
        )
        if is_gray_mold:
            gray_mold_pixels += 1

    dark_spot_pct = (dark_spots / total) * 100.0
    browning_pct = (browning_pixels / total) * 100.0
    gray_mold_pct = (gray_mold_pixels / total) * 100.0
    avg_sat_pct = avg_s * 100.0
    avg_val_pct = avg_v * 100.0
    vibrant_pct = (vibrant_pixels / total) * 100.0

    # 5. Surface uniformity: measure abrupt brightness jumps between neighboring pixels
    # (localized spots and bruising create higher blotchiness than smooth skin).
    patch_diffs: list[float] = []
    for y in range(1, height - 1, 2):
        for x in range(1, width - 1, 2):
            center = value_grid[y][x]
            if center < 0:
                continue
            neighbors = (
                value_grid[y - 1][x],
                value_grid[y + 1][x],
                value_grid[y][x - 1],
                value_grid[y][x + 1],
            )
            valid = [n for n in neighbors if n >= 0]
            if valid:
                local_avg = sum(valid) / len(valid)
                patch_diffs.append(abs(center - local_avg))

    mean_local_diff = (sum(patch_diffs) / len(patch_diffs)) if patch_diffs else 0.0
    # Typical smooth produce has mean_local_diff around 0.015–0.045; blotchy/spotted > 0.06
    uniformity_score = _clamp(100.0 - max(0.0, mean_local_diff - 0.015) * 1050.0, 10.0, 99.0)

    # 6. Compute interpretable 0–100 sub-scores for the UI breakdown bars
    color_vibrancy_score = _clamp((avg_sat_pct * 0.95) + (vibrant_pct * 0.35), 8.0, 99.0)

    # Combine dark spots, browning, and gray mold into a blemish penalty
    blemish_penalty = (dark_spot_pct * 2.8) + (browning_pct * 1.4) + (gray_mold_pct * 2.0)
    blemish_free_score = _clamp(100.0 - blemish_penalty, 5.0, 99.0)

    # Ideal average brightness for clearly lit produce sits roughly around 45%–82%
    if 45.0 <= avg_val_pct <= 82.0:
        brightness_score = 92.0 - abs(avg_val_pct - 64.0) * 0.45
    elif avg_val_pct < 45.0:
        brightness_score = _clamp(92.0 - (45.0 - avg_val_pct) * 1.9, 15.0, 92.0)
    else:
        brightness_score = _clamp(92.0 - (avg_val_pct - 82.0) * 1.2, 40.0, 92.0)

    # 7. Weighted freshness score (0 = looks heavily spoiled, 100 = looks very fresh)
    freshness_score = _clamp(
        (blemish_free_score * 0.44)
        + (color_vibrancy_score * 0.24)
        + (uniformity_score * 0.16)
        + (brightness_score * 0.16),
        2.0,
        98.0,
    )

    # Extra penalty when clear spoilage clusters appear together
    if dark_spot_pct >= 14.0 or (dark_spot_pct >= 8.0 and browning_pct >= 20.0):
        freshness_score = min(freshness_score, 44.0)

    # 8. Decide verdict & confidence score
    threshold = 54.0
    if freshness_score >= threshold:
        status = "fresh"
        label = "Fresh"
        # Map distance above threshold into an intuitive confidence percentage (55%–97%)
        margin = (freshness_score - threshold) / (100.0 - threshold)
        confidence = _clamp(55.0 + margin * 42.0, 52.0, 97.0)
    else:
        status = "rotten"
        label = "Rotten"
        margin = (threshold - freshness_score) / threshold
        confidence = _clamp(55.0 + margin * 42.0, 52.0, 97.0)

    summary, tip = _build_explanation(
        status=status,
        dark_spot_pct=dark_spot_pct,
        browning_pct=browning_pct,
        gray_mold_pct=gray_mold_pct,
        avg_sat_pct=avg_sat_pct,
        uniformity_score=uniformity_score,
    )

    return {
        "status": status,
        "label": label,
        "confidence": round(confidence, 1),
        "confidence_level": _confidence_label(confidence),
        "freshness_score": round(freshness_score, 1),
        "summary": summary,
        "tip": tip,
        "metrics": {
            "color_vibrancy": round(color_vibrancy_score),
            "blemish_free": round(blemish_free_score),
            "surface_uniformity": round(uniformity_score),
            "brightness_balance": round(brightness_score),
        },
        "details": {
            "dark_spot_percent": round(dark_spot_pct, 1),
            "browning_percent": round(browning_pct, 1),
            "gray_mold_percent": round(gray_mold_pct, 1),
            "avg_saturation_percent": round(avg_sat_pct, 1),
            "image_size": f"{orig_width} x {orig_height}",
        },
        "engine": ENGINE_NAME,
    }
