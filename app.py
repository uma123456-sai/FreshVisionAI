"""
app.py — Flask Backend for FreshVision AI
=========================================

This file starts the web server, serves the HTML home page, and provides an
API endpoint (`/analyze`) that receives uploaded fruit/vegetable images and
returns a Fresh or Rotten prediction with a confidence score.

Run locally with:
    python app.py

Then open in your browser:
    http://127.0.0.1:5000
"""

from __future__ import annotations

import os
import uuid
from pathlib import Path

from flask import Flask, jsonify, render_template, request
from werkzeug.exceptions import RequestEntityTooLarge
from werkzeug.utils import secure_filename

from analyzer import ENGINE_NAME, analyze_image

# ---------------------------------------------------------------------------
# Basic Configuration
# ---------------------------------------------------------------------------
BASE_DIR = Path(__file__).resolve().parent
UPLOAD_FOLDER = BASE_DIR / "uploads"
UPLOAD_FOLDER.mkdir(parents=True, exist_ok=True)

ALLOWED_EXTENSIONS = {"png", "jpg", "jpeg", "webp", "bmp"}
MAX_UPLOAD_MB = 10
KEEP_UPLOADS = False  # Set to True if you want to keep uploaded images in uploads/

app = Flask(__name__)
app.config["UPLOAD_FOLDER"] = str(UPLOAD_FOLDER)
app.config["MAX_CONTENT_LENGTH"] = MAX_UPLOAD_MB * 1024 * 1024


def is_allowed_file(filename: str) -> bool:
    """Return True if the uploaded filename has a supported image extension."""
    return "." in filename and filename.rsplit(".", 1)[1].lower() in ALLOWED_EXTENSIONS


# ---------------------------------------------------------------------------
# Routes
# ---------------------------------------------------------------------------
@app.route("/")
def home():
    """Render the FreshVision AI home page."""
    return render_template(
        "index.html",
        engine_name=ENGINE_NAME,
        max_upload_mb=MAX_UPLOAD_MB,
    )


@app.route("/health")
def health():
    """Simple health-check endpoint to verify the server is running."""
    return jsonify(
        {
            "status": "ok",
            "app": "FreshVision AI",
            "engine": ENGINE_NAME,
        }
    )


@app.route("/analyze", methods=["POST"])
def analyze():
    """
    Accept an uploaded image file via multipart/form-data (field name: 'image'),
    run freshness analysis, and return the prediction as JSON.
    """
    if "image" not in request.files:
        return jsonify({"error": "No image file was provided."}), 400

    file = request.files["image"]
    if not file or file.filename == "":
        return jsonify({"error": "Please select an image before analyzing."}), 400

    original_name = secure_filename(file.filename)
    if not original_name or not is_allowed_file(original_name):
        allowed = ", ".join(sorted(ext.upper() for ext in ALLOWED_EXTENSIONS))
        return (
            jsonify(
                {
                    "error": f"Unsupported file format. Please upload one of: {allowed}."
                }
            ),
            400,
        )

    # Save with a unique prefix so simultaneous uploads never overwrite each other
    unique_name = f"{uuid.uuid4().hex}_{original_name}"
    saved_path = UPLOAD_FOLDER / unique_name

    try:
        file.save(saved_path)
        result = analyze_image(str(saved_path))
        result["filename"] = file.filename
        return jsonify(result), 200
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400
    except Exception:
        app.logger.exception("Unexpected error while analyzing image.")
        return (
            jsonify(
                {
                    "error": "Something went wrong while analyzing this image. Please try another photo."
                }
            ),
            500,
        )
    finally:
        # Clean up temporary uploads by default to save disk space
        if not KEEP_UPLOADS and saved_path.exists():
            try:
                saved_path.unlink()
            except OSError:
                pass


# ---------------------------------------------------------------------------
# Error Handlers
# ---------------------------------------------------------------------------
@app.errorhandler(RequestEntityTooLarge)
def handle_file_too_large(_error):
    """Return a clean JSON error when a file exceeds the upload size limit."""
    return (
        jsonify(
            {
                "error": f"Image is too large. Please upload a file smaller than {MAX_UPLOAD_MB} MB."
            }
        ),
        413,
    )


# ---------------------------------------------------------------------------
# Entry Point
# ---------------------------------------------------------------------------
if __name__ == "__main__":
    port = int(os.environ.get("PORT", 5000))
    # Set FLASK_DEBUG=1 in your terminal if you want auto-reload while developing.
    debug_mode = os.environ.get("FLASK_DEBUG", "0") == "1"
    app.run(host="127.0.0.1", port=port, debug=debug_mode)
