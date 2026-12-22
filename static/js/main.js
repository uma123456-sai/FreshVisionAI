/**
 * main.js — Frontend interactivity for FreshVision AI
 *
 * Handles:
 *  1. Drag-and-drop & click-to-browse image selection
 *  2. Client-side validation (file type & size)
 *  3. Instant image preview & scanning animation
 *  4. Running the image analysis locally in the browser
 *  5. Animating the Fresh / Rotten verdict, confidence ring, and breakdown bars
 *  6. Keeping a lightweight session list of recent scans
 */

(() => {
  "use strict";

  const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp", "image/bmp"];
  const ALLOWED_EXTS = [".jpg", ".jpeg", ".png", ".webp", ".bmp"];
  const MAX_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB
  const GAUGE_CIRCUMFERENCE = 2 * Math.PI * 42; // r = 42 -> ~263.89
  const MAX_HISTORY_ITEMS = 6;

  // DOM References
  const dropZone = document.getElementById("dropZone");
  const imageInput = document.getElementById("imageInput");
  const dropPrompt = document.getElementById("dropPrompt");
  const previewContainer = document.getElementById("previewContainer");
  const previewImage = document.getElementById("previewImage");
  const scanOverlay = document.getElementById("scanOverlay");
  const fileNameEl = document.getElementById("fileName");
  const fileSizeEl = document.getElementById("fileSize");

  const errorBanner = document.getElementById("errorBanner");
  const errorText = document.getElementById("errorText");

  const analyzeBtn = document.getElementById("analyzeBtn");
  const analyzeBtnIcon = document.getElementById("analyzeBtnIcon");
  const analyzeSpinner = document.getElementById("analyzeSpinner");
  const analyzeBtnText = document.getElementById("analyzeBtnText");
  const clearBtn = document.getElementById("clearBtn");
  const analyzeAnotherBtn = document.getElementById("analyzeAnotherBtn");

  const resultEmpty = document.getElementById("resultEmpty");
  const resultLoading = document.getElementById("resultLoading");
  const resultContent = document.getElementById("resultContent");

  const verdictCard = document.getElementById("verdictCard");
  const verdictIcon = document.getElementById("verdictIcon");
  const verdictLabel = document.getElementById("verdictLabel");
  const confidenceLevelText = document.getElementById("confidenceLevelText");
  const gaugeProgress = document.getElementById("gaugeProgress");
  const confidenceValue = document.getElementById("confidenceValue");

  const resultSummary = document.getElementById("resultSummary");
  const resultTip = document.getElementById("resultTip");

  const metricElements = {
    color_vibrancy: {
      val: document.getElementById("metricVibrancyVal"),
      bar: document.getElementById("metricVibrancyBar"),
    },
    blemish_free: {
      val: document.getElementById("metricBlemishVal"),
      bar: document.getElementById("metricBlemishBar"),
    },
    surface_uniformity: {
      val: document.getElementById("metricUniformityVal"),
      bar: document.getElementById("metricUniformityBar"),
    },
    brightness_balance: {
      val: document.getElementById("metricBrightnessVal"),
      bar: document.getElementById("metricBrightnessBar"),
    },
  };

  const detailDarkSpots = document.getElementById("detailDarkSpots");
  const detailBrowning = document.getElementById("detailBrowning");
  const detailGrayMold = document.getElementById("detailGrayMold");
  const detailSaturation = document.getElementById("detailSaturation");
  const detailFreshnessScore = document.getElementById("detailFreshnessScore");
  const detailImageSize = document.getElementById("detailImageSize");
  const detailEngine = document.getElementById("detailEngine");

  const historySection = document.getElementById("historySection");
  const historyList = document.getElementById("historyList");
  const clearHistoryBtn = document.getElementById("clearHistoryBtn");

  // App state
  let selectedFile = null;
  let previewDataUrl = "";
  let isAnalyzing = false;
  const recentScans = [];

  // -------------------------------------------------------------------------
  // Helpers
  // -------------------------------------------------------------------------
  function formatBytes(bytes) {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  function showError(message) {
    errorText.textContent = message;
    errorBanner.classList.remove("hidden");
  }

  function clearError() {
    errorText.textContent = "";
    errorBanner.classList.add("hidden");
  }

  function isValidImageFile(file) {
    if (!file) return { ok: false, message: "Please select an image file." };
    const lowerName = file.name.toLowerCase();
    const hasValidExt = ALLOWED_EXTS.some((ext) => lowerName.endsWith(ext));
    const hasValidMime = ALLOWED_TYPES.includes(file.type);

    if (!hasValidMime && !hasValidExt) {
      return {
        ok: false,
        message: "Unsupported file format. Please choose a JPG, PNG, WEBP, or BMP image.",
      };
    }

    if (file.size > MAX_SIZE_BYTES) {
      return {
        ok: false,
        message: "Image is too large. Please select a file smaller than 10 MB.",
      };
    }

    return { ok: true };
  }

  function setLoadingState(loading) {
    isAnalyzing = loading;
    analyzeBtn.disabled = loading || !selectedFile;
    clearBtn.disabled = loading;

    if (loading) {
      analyzeBtnIcon.classList.add("hidden");
      analyzeSpinner.classList.remove("hidden");
      analyzeBtnText.textContent = "Analyzing...";
      scanOverlay.classList.remove("hidden");
      resultEmpty.classList.add("hidden");
      resultContent.classList.add("hidden");
      resultLoading.classList.remove("hidden");
    } else {
      analyzeBtnIcon.classList.remove("hidden");
      analyzeSpinner.classList.add("hidden");
      analyzeBtnText.textContent = "Analyze Image";
      scanOverlay.classList.add("hidden");
      resultLoading.classList.add("hidden");
    }
  }

  function handleFileSelection(file) {
    clearError();
    const check = isValidImageFile(file);
    if (!check.ok) {
      showError(check.message);
      return;
    }

    selectedFile = file;
    fileNameEl.textContent = file.name;
    fileSizeEl.textContent = formatBytes(file.size);

    const reader = new FileReader();
    reader.onload = (event) => {
      previewDataUrl = event.target.result;
      previewImage.src = previewDataUrl;
      dropPrompt.classList.add("hidden");
      previewContainer.classList.remove("hidden");
      clearBtn.classList.remove("hidden");
      analyzeBtn.disabled = false;
    };
    reader.readAsDataURL(file);
  }

  function resetUploader() {
    selectedFile = null;
    previewDataUrl = "";
    imageInput.value = "";
    previewImage.src = "";
    dropPrompt.classList.remove("hidden");
    previewContainer.classList.add("hidden");
    clearBtn.classList.add("hidden");
    analyzeBtn.disabled = true;
    clearError();

    resultContent.classList.add("hidden");
    resultLoading.classList.add("hidden");
    resultEmpty.classList.remove("hidden");
  }

  function animateNumber(element, target, suffix = "%", duration = 650) {
    const startTime = performance.now();
    const tick = (now) => {
      const progress = Math.min((now - startTime) / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3); // easeOutCubic
      const current = target * eased;
      element.textContent = `${current.toFixed(1)}${suffix}`;
      if (progress < 1) {
        requestAnimationFrame(tick);
      } else {
        element.textContent = `${target.toFixed(1)}${suffix}`;
      }
    };
    requestAnimationFrame(tick);
  }

  function setMetricBar(key, value) {
    const entry = metricElements[key];
    if (!entry) return;
    const clamped = Math.max(0, Math.min(100, Number(value) || 0));
    entry.val.textContent = `${Math.round(clamped)}%`;
    entry.bar.classList.remove("tone-medium", "tone-low");

    if (clamped < 48) {
      entry.bar.classList.add("tone-low");
    } else if (clamped < 70) {
      entry.bar.classList.add("tone-medium");
    }

    // Trigger CSS width transition on next frame
    entry.bar.style.width = "0%";
    requestAnimationFrame(() => {
      entry.bar.style.width = `${clamped}%`;
    });
  }

  function renderResult(data) {
    const isFresh = data.status === "fresh";
    verdictCard.classList.toggle("verdict-rotten", !isFresh);
    verdictIcon.textContent = isFresh ? "✓" : "!";
    verdictLabel.textContent = data.label || (isFresh ? "Fresh" : "Rotten");
    confidenceLevelText.textContent = data.confidence_level || "";

    const confidence = Math.max(0, Math.min(100, Number(data.confidence) || 0));
    const offset = GAUGE_CIRCUMFERENCE * (1 - confidence / 100);

    // Reset ring then animate smoothly
    gaugeProgress.style.strokeDasharray = `${GAUGE_CIRCUMFERENCE}`;
    gaugeProgress.style.strokeDashoffset = `${GAUGE_CIRCUMFERENCE}`;
    requestAnimationFrame(() => {
      gaugeProgress.style.strokeDashoffset = `${offset}`;
    });
    animateNumber(confidenceValue, confidence, "%");

    resultSummary.textContent = data.summary || "";
    resultTip.textContent = data.tip || "";

    // Breakdown bars
    const metrics = data.metrics || {};
    setMetricBar("color_vibrancy", metrics.color_vibrancy);
    setMetricBar("blemish_free", metrics.blemish_free);
    setMetricBar("surface_uniformity", metrics.surface_uniformity);
    setMetricBar("brightness_balance", metrics.brightness_balance);

    // Technical details
    const details = data.details || {};
    detailDarkSpots.textContent = `${details.dark_spot_percent ?? 0}%`;
    detailBrowning.textContent = `${details.browning_percent ?? 0}%`;
    detailGrayMold.textContent = `${details.gray_mold_percent ?? 0}%`;
    detailSaturation.textContent = `${details.avg_saturation_percent ?? 0}%`;
    detailFreshnessScore.textContent = `${data.freshness_score ?? 0} / 100`;
    detailImageSize.textContent = details.image_size || "—";
    detailEngine.textContent = data.engine || "Browser Computer Vision";

    resultEmpty.classList.add("hidden");
    resultContent.classList.remove("hidden");

    // Add to session history strip
    addToHistory({
      thumb: previewDataUrl,
      name: data.filename || selectedFile?.name || "image",
      label: data.label,
      status: data.status,
      confidence: confidence.toFixed(1),
    });
  }

  function addToHistory(item) {
    recentScans.unshift(item);
    if (recentScans.length > MAX_HISTORY_ITEMS) {
      recentScans.pop();
    }
    renderHistory();
  }

  function renderHistory() {
    if (recentScans.length === 0) {
      historySection.classList.add("hidden");
      historyList.innerHTML = "";
      return;
    }

    historyList.innerHTML = "";
    recentScans.forEach((scan) => {
      const card = document.createElement("div");
      card.className = "history-item";

      const img = document.createElement("img");
      img.className = "history-thumb";
      img.src = scan.thumb;
      img.alt = scan.name;

      const meta = document.createElement("div");
      meta.className = "history-meta";

      const name = document.createElement("span");
      name.className = "history-name";
      name.textContent = scan.name;
      name.title = scan.name;

      const badge = document.createElement("span");
      badge.className = `history-badge ${scan.status}`;
      badge.textContent = `${scan.label} · ${scan.confidence}%`;

      meta.appendChild(name);
      meta.appendChild(badge);
      card.appendChild(img);
      card.appendChild(meta);
      historyList.appendChild(card);
    });

    historySection.classList.remove("hidden");
  }

  function rgbToHsv(r, g, b) {
    r /= 255;
    g /= 255;
    b /= 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const delta = max - min;
    let h = 0;

    if (delta !== 0) {
      if (max === r) h = 60 * (((g - b) / delta) % 6);
      else if (max === g) h = 60 * ((b - r) / delta + 2);
      else h = 60 * ((r - g) / delta + 4);
    }

    if (h < 0) h += 360;
    return [h, max === 0 ? 0 : delta / max, max];
  }

  function clamp(value, low, high) {
    return Math.max(low, Math.min(high, value));
  }

  async function analyzeInBrowser(file) {
    const bitmap = await createImageBitmap(file);
    const originalWidth = bitmap.width;
    const originalHeight = bitmap.height;
    const canvas = document.createElement("canvas");
    const size = 160;
    canvas.width = size;
    canvas.height = size;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    context.drawImage(bitmap, 0, 0, size, size);
    const { data, width, height } = context.getImageData(0, 0, size, size);
    bitmap.close();

    const samples = [];
    const grid = Array.from({ length: height }, () => Array(width).fill(-1));
    let cornerRgb = [0, 0, 0];
    let cornerCount = 0;

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (y > 0 && y < height - 1 && x > 0 && x < width - 1) continue;
        const i = (y * width + x) * 4;
        if (data[i + 3] > 30) {
          cornerRgb[0] += data[i];
          cornerRgb[1] += data[i + 1];
          cornerRgb[2] += data[i + 2];
          cornerCount++;
        }
      }
    }
    if (cornerCount) {
      cornerRgb = cornerRgb.map((channel) => channel / cornerCount);
    }

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = (y * width + x) * 4;
        if (data[i + 3] < 128) continue;
        const distance = Math.sqrt(
          (data[i] - cornerRgb[0]) ** 2 +
          (data[i + 1] - cornerRgb[1]) ** 2 +
          (data[i + 2] - cornerRgb[2]) ** 2
        );
        if (distance < 34) continue;

        const hsv = rgbToHsv(data[i], data[i + 1], data[i + 2]);
        samples.push(hsv);
        grid[y][x] = hsv[2];
      }
    }

    if (samples.length < size * size * 0.08) {
      samples.length = 0;
      for (let y = 24; y < 136; y++) {
        for (let x = 24; x < 136; x++) {
          const i = (y * width + x) * 4;
          if (data[i + 3] >= 128) samples.push(rgbToHsv(data[i], data[i + 1], data[i + 2]));
        }
      }
    }
    if (!samples.length) throw new Error("Could not detect enough visible image content to analyze.");

    let darkSpots = 0;
    let browning = 0;
    let grayMold = 0;
    let vibrant = 0;
    let saturationSum = 0;
    let brightnessSum = 0;

    samples.forEach(([h, s, v]) => {
      saturationSum += s;
      brightnessSum += v;
      if (s >= 0.42 && v >= 0.28) vibrant++;
      if ((v < 0.16 && s < 0.55) || (v < 0.24 && s < 0.60)) darkSpots++;
      if (h >= 10 && h <= 48 && v >= 0.14 && v <= 0.56 && s >= 0.18 && s <= 0.68) browning++;
      if (s < 0.14 && v >= 0.30 && v <= 0.78) grayMold++;
    });

    const total = samples.length;
    const darkSpotPct = darkSpots / total * 100;
    const browningPct = browning / total * 100;
    const grayMoldPct = grayMold / total * 100;
    const avgSatPct = saturationSum / total * 100;
    const avgValPct = brightnessSum / total * 100;
    const vibrantPct = vibrant / total * 100;

    let patchDiffs = [];
    for (let y = 1; y < height - 1; y += 2) {
      for (let x = 1; x < width - 1; x += 2) {
        const center = grid[y][x];
        if (center < 0) continue;
        const neighbors = [grid[y - 1][x], grid[y + 1][x], grid[y][x - 1], grid[y][x + 1]]
          .filter((value) => value >= 0);
        if (neighbors.length) {
          patchDiffs.push(Math.abs(center - neighbors.reduce((sum, value) => sum + value, 0) / neighbors.length));
        }
    }
    }
    const meanDiff = patchDiffs.length ? patchDiffs.reduce((sum, value) => sum + value, 0) / patchDiffs.length : 0;
    const uniformityScore = clamp(100 - Math.max(0, meanDiff - 0.015) * 1050, 10, 99);
    const colorVibrancyScore = clamp(avgSatPct * 0.95 + vibrantPct * 0.35, 8, 99);
    const blemishPenalty = darkSpotPct * 2.8 + browningPct * 1.4 + grayMoldPct * 2;
    const blemishFreeScore = clamp(100 - blemishPenalty, 5, 99);
    let brightnessScore;
    if (avgValPct >= 45 && avgValPct <= 82) brightnessScore = 92 - Math.abs(avgValPct - 64) * 0.45;
    else if (avgValPct < 45) brightnessScore = clamp(92 - (45 - avgValPct) * 1.9, 15, 92);
    else brightnessScore = clamp(92 - (avgValPct - 82) * 1.2, 40, 92);

    let freshnessScore = clamp(
      blemishFreeScore * 0.44 + colorVibrancyScore * 0.24 +
      uniformityScore * 0.16 + brightnessScore * 0.16,
      2,
      98
    );
    if (darkSpotPct >= 14 || (darkSpotPct >= 8 && browningPct >= 20)) {
      freshnessScore = Math.min(freshnessScore, 44);
    }

    const status = freshnessScore >= 54 ? "fresh" : "rotten";
    const margin = status === "fresh"
      ? (freshnessScore - 54) / 46
      : (54 - freshnessScore) / 54;
    const confidence = clamp(55 + margin * 42, 52, 97);
    const confidenceLevel = confidence >= 82
      ? "High confidence"
      : confidence >= 65
        ? "Moderate confidence"
        : "Low confidence — check closely";
    const summary = status === "fresh"
      ? "The image shows strong freshness signs, including natural color, limited spotting, and even surface appearance."
      : "The image shows potential spoilage cues such as noticeable spots, browning, dull color, or uneven surface texture.";
    const tip = status === "fresh"
      ? "Store in a cool, dry place or refrigerator compartment suited to this produce. Always check texture and smell before eating."
      : "Inspect closely for soft spots, leakage, foul odor, or fuzzy mold. Avoid eating spoiled produce and separate it from fresh items.";

    return {
      status,
      label: status === "fresh" ? "Fresh" : "Rotten",
      confidence: Number(confidence.toFixed(1)),
      confidence_level: confidenceLevel,
      freshness_score: Number(freshnessScore.toFixed(1)),
      summary,
      tip,
      metrics: {
        color_vibrancy: Math.round(colorVibrancyScore),
        blemish_free: Math.round(blemishFreeScore),
        surface_uniformity: Math.round(uniformityScore),
        brightness_balance: Math.round(brightnessScore),
      },
      details: {
        dark_spot_percent: Number(darkSpotPct.toFixed(1)),
        browning_percent: Number(browningPct.toFixed(1)),
        gray_mold_percent: Number(grayMoldPct.toFixed(1)),
        avg_saturation_percent: Number(avgSatPct.toFixed(1)),
        image_size: `${originalWidth} x ${originalHeight}`,
      },
      engine: "Browser Computer Vision",
      filename: file.name,
    };
  }

  // -------------------------------------------------------------------------
  // Event Handlers
  // -------------------------------------------------------------------------
  dropZone.addEventListener("click", () => {
    if (!isAnalyzing) imageInput.click();
  });

  dropZone.addEventListener("keydown", (event) => {
    if ((event.key === "Enter" || event.key === " ") && !isAnalyzing) {
      event.preventDefault();
      imageInput.click();
    }
  });

  imageInput.addEventListener("change", (event) => {
    const file = event.target.files?.[0];
    if (file) handleFileSelection(file);
  });

  ["dragenter", "dragover"].forEach((eventName) => {
    dropZone.addEventListener(eventName, (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (!isAnalyzing) dropZone.classList.add("drag-over");
    });
  });

  ["dragleave", "drop"].forEach((eventName) => {
    dropZone.addEventListener(eventName, (event) => {
      event.preventDefault();
      event.stopPropagation();
      dropZone.classList.remove("drag-over");
    });
  });

  dropZone.addEventListener("drop", (event) => {
    if (isAnalyzing) return;
    const file = event.dataTransfer?.files?.[0];
    if (file) handleFileSelection(file);
  });

  clearBtn.addEventListener("click", () => {
    if (!isAnalyzing) resetUploader();
  });

  analyzeAnotherBtn.addEventListener("click", () => {
    resetUploader();
    imageInput.click();
  });

  clearHistoryBtn.addEventListener("click", () => {
    recentScans.length = 0;
    renderHistory();
  });

  analyzeBtn.addEventListener("click", async () => {
    if (!selectedFile || isAnalyzing) return;
    clearError();
    setLoadingState(true);

    try {
      const payload = await analyzeInBrowser(selectedFile);
      renderResult(payload);
    } catch (error) {
      resultEmpty.classList.remove("hidden");
      showError(error.message || "Could not analyze this image. Please try another photo.");
    } finally {
      setLoadingState(false);
    }
  });
})();
