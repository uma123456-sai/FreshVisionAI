# model/ — Future Trained ML Model Folder

This folder is reserved for a trained deep-learning model if you decide to upgrade
FreshVision AI beyond the built-in starter computer-vision analyzer.

## Recommended Next Step (Optional Upgrade)
1. Download a labeled fresh/rotten produce dataset (such as a Kaggle Fruits Fresh and Rotten dataset).
2. Train a lightweight image classifier using **MobileNetV2** (transfer learning) in TensorFlow/Keras or PyTorch.
3. Save the exported model file here (for example: `model/freshvision_model.keras` or `model/freshvision_model.pt`).
4. Implement model loading and inference inside `predict_with_ml_model()` in `analyzer.py`.

Because `app.py` and the frontend only read the JSON dictionary returned by `analyze_image()`,
you do **not** need to rewrite your Flask routes or HTML/CSS/JS when you upgrade!
