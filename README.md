# FreshVision AI

A beginner-friendly Python web application built with **Flask**, **HTML**, **CSS**, and **JavaScript** that lets you upload photos of fruits and vegetables and inspect whether they appear **Fresh** or **Rotten** with a confidence score.

---

## Project Structure

```text
FreshVisionAI/
├── app.py                  # Flask backend server & API routes (/, /analyze, /health)
├── analyzer.py             # Image analysis module (fresh vs. rotten + confidence score)
├── requirements.txt        # Python libraries needed to run the project
├── README.md               # Setup guide & beginner walkthrough
├── .gitignore              # Keeps venv, cache, and temp uploads out of Git
├── templates/
│   └── index.html          # Main web page (home, uploader, results, tips)
├── static/
│   ├── style.css           # Styling, responsive layout & animations
│   ├── js/
│   │   └── main.js         # Drag-and-drop upload, preview, fetch API & UI updates
│   └── images/             # Optional place for custom icons or sample images
├── model/
│   └── README.md           # Guide for plugging in a trained ML model later
└── uploads/
    └── .gitkeep            # Temporary folder used while analyzing uploaded images
```

---

## Quick Start (Windows PowerShell)

1. **Open a terminal inside the project folder:**
   ```powershell
   cd "c:\Users\Salindram Uma\FreshVisionAI"
   ```

2. **Create and activate a virtual environment (recommended):**
   ```powershell
   python -m venv .venv
   .\.venv\Scripts\Activate.ps1
   ```

3. **Install the required packages:**
   ```powershell
   pip install -r requirements.txt
   ```

4. **Start the Flask web server:**
   ```powershell
   python app.py
   ```

5. **Open the app in your browser:**
   Go to `http://127.0.0.1:5000`

> Tip: To enable auto-reload while editing code, run `$env:FLASK_DEBUG="1"; python app.py`.

---

## How the Analysis Works

This starter version uses a **lightweight heuristic computer-vision analyzer** (`analyzer.py`) powered by **Pillow** so you can run and learn the app immediately without downloading large datasets or machine-learning frameworks:

1. Attempts to separate the fruit or vegetable from a plain background by sampling border pixels.
2. Converts pixels from **RGB** to **HSV** (Hue, Saturation, Brightness/Value).
3. Measures four visual indicators:
   - **Color Vibrancy**: fresh produce usually shows richer, cleaner color saturation.
   - **Blemish-Free Surface**: checks for dark spoilage spots, browning/bruising tones, and dull gray patches.
   - **Surface Uniformity**: detects uneven blotchiness between neighboring pixels.
   - **Brightness Balance**: checks whether lighting is clear and well-exposed.
4. Combines these indicators into a **Fresh / Rotten** prediction, a **confidence score**, a short explanation, and a practical tip.

### Important Note
This starter engine is a **computer-vision preview** intended for learning — it is not a trained deep-learning model or a food-safety tool. Always inspect food visually and by smell before eating. When you are ready to level up, see [`model/README.md`](model/README.md) to plug in a trained CNN (TensorFlow/Keras or PyTorch).
