"use strict";

(function () {
  var pdfBytes = null;

  var pdfInput = document.getElementById("pdf-input");
  var pdfDropZone = document.getElementById("pdf-drop-zone");
  var pdfFileInfo = document.getElementById("pdf-file-info");
  var btnPreview = document.getElementById("btn-preview");
  var btnSave = document.getElementById("btn-save-template");
  var previewFrame = document.getElementById("preview-frame");
  var previewPlaceholder = document.getElementById("preview-placeholder");
  var alertBox = document.getElementById("template-alert");
  var previewLabel = document.getElementById("preview-student-name");

  wireColorSync("name-color-picker", "name-color");
  restoreSettings();

  // Live preview: debounce so we don't regenerate on every keystroke
  var livePreviewTimer = null;
  function scheduleLivePreview() {
    if (!pdfBytes) return;
    clearTimeout(livePreviewTimer);
    livePreviewTimer = setTimeout(function () {
      generatePreviewCertificate()
        .then(function (url) {
          previewPlaceholder.classList.add("d-none");
          previewFrame.classList.remove("d-none");
          if (previewFrame.src && previewFrame.src.startsWith("blob:")) {
            URL.revokeObjectURL(previewFrame.src);
          }
          previewFrame.src = url;
        })
        .catch(function () {});
    }, 400);
  }

  var liveInputIds = ["offset-x", "offset-y", "name-max-width", "name-font-size", "name-line-height", "name-color", "name-font"];
  liveInputIds.forEach(function (id) {
    var el = document.getElementById(id);
    if (el) {
      el.addEventListener("input", scheduleLivePreview);
      el.addEventListener("change", scheduleLivePreview);
    }
  });
  document.getElementById("name-color-picker").addEventListener("input", scheduleLivePreview);

  pdfDropZone.addEventListener("click", function () { pdfInput.click(); });
  pdfDropZone.addEventListener("dragover", function (e) { e.preventDefault(); pdfDropZone.classList.add("border-primary"); });
  pdfDropZone.addEventListener("dragleave", function () { pdfDropZone.classList.remove("border-primary"); });
  pdfDropZone.addEventListener("drop", function (e) {
    e.preventDefault();
    pdfDropZone.classList.remove("border-primary");
    if (e.dataTransfer.files[0]) handlePdfFile(e.dataTransfer.files[0]);
  });
  pdfInput.addEventListener("change", function () {
    if (pdfInput.files[0]) handlePdfFile(pdfInput.files[0]);
  });

  btnPreview.addEventListener("click", function () {
    generatePreviewCertificate()
      .then(function (url) {
        previewPlaceholder.classList.add("d-none");
        previewFrame.classList.remove("d-none");
        previewFrame.src = url;
      })
      .catch(function (err) {
        showAlert("danger", "Preview failed: " + err.message);
      });
  });

  btnSave.addEventListener("click", function () {
    var config = readConfig();
    localStorage.setItem("certgen.textConfig", JSON.stringify(config));
    saveGlobalState({ templateReady: true });
    showAlert("success", "Settings saved. <a href=\"generate.html\" class=\"alert-link\">Continue to Generate &rarr;</a>");
  });

  function handlePdfFile(file) {
    if (!file.name.toLowerCase().endsWith(".pdf")) {
      showAlert("danger", "Please upload a PDF file.");
      return;
    }

    var reader = new FileReader();
    reader.onload = function (e) {
      pdfBytes = e.target.result;
      pdfFileInfo.textContent = "Loaded: " + file.name + " (" + (file.size / 1024).toFixed(1) + " KB)";
      pdfFileInfo.classList.remove("d-none");
      saveGlobalState({ templateReady: true });
      sessionStorage.setItem("certgen.templatePdf", arrayBufferToBase64(pdfBytes));
      showAlert("success", "Template PDF loaded. The preview updates automatically as you adjust settings.");
      scheduleLivePreview();
    };
    reader.readAsArrayBuffer(file);
  }

  function generatePreviewCertificate() {
    if (!pdfBytes) {
      return Promise.reject(new Error("No PDF template loaded. Please upload your certificate PDF first."));
    }

    var students = [];
    try { students = JSON.parse(localStorage.getItem("certgen.students") || "[]"); } catch (e) {}
    var student = students[0] || { name: "SAMPLE STUDENT NAME" };
    previewLabel.textContent = "Preview for: " + student.name;

    return drawCertificate(pdfBytes, student.name, readConfig()).then(function (bytes) {
      var blob = new Blob([bytes], { type: "application/pdf" });
      return URL.createObjectURL(blob);
    });
  }

  var fontCache = {};

  function loadFont(pdfDoc, fontId) {
    if (fontCache[fontId]) {
      return pdfDoc.embedFont(fontCache[fontId], { subset: true }).catch(function () {
        return Promise.resolve(pdfDoc.embedStandardFont(PDFLib.StandardFonts.Helvetica));
      });
    }

    var url = "../assets/fonts/" + fontId + ".ttf";
    return fetch(url)
      .then(function (res) {
        if (!res.ok) throw new Error("Font file not found: " + url);
        return res.arrayBuffer();
      })
      .then(function (bytes) {
        fontCache[fontId] = bytes;
        return pdfDoc.embedFont(bytes, { subset: true });
      })
      .catch(function () {
        return Promise.resolve(pdfDoc.embedStandardFont(PDFLib.StandardFonts.Helvetica));
      });
  }

  function drawCertificate(templateArrayBuffer, studentName, config) {
    return PDFLib.PDFDocument.load(templateArrayBuffer).then(function (pdfDoc) {
      pdfDoc.registerFontkit(fontkit);
      var page = pdfDoc.getPages()[0];

      return loadFont(pdfDoc, config.fontId || "arial").then(function (font) {
        drawCenteredName(page, font, studentName, config);
        return pdfDoc.save();
      });
    });
  }

  function wrapText(text, font, fontSize, maxWidth) {
    var words = String(text || "").trim().split(/\s+/).filter(Boolean);
    if (!words.length) return [""];

    var lines = [];
    var current = "";

    words.forEach(function (word) {
      var test = current ? current + " " + word : word;
      if (font.widthOfTextAtSize(test, fontSize) > maxWidth && current) {
        lines.push(current);
        current = word;
      } else {
        current = test;
      }
    });

    if (current) lines.push(current);
    return lines;
  }

  function drawCenteredName(page, font, studentName, config) {
    var size = page.getSize();
    var fontSize = config.nameFontSize || 28;
    var lineHeight = config.nameLineHeight || 34;
    var maxWidth = Math.min(config.maxWidth || 420, size.width - 40);
    var offsetX = config.offsetX || 0;
    var offsetY = (config.offsetY !== undefined && config.offsetY !== null) ? config.offsetY : 20;
    var color = hexToRgb(config.nameColor || "#1a1a1a");
    var lines = wrapText(studentName, font, fontSize, maxWidth);

    var blockHeight = lines.length === 1
      ? fontSize
      : ((lines.length - 1) * lineHeight) + fontSize;

    var centerX = (size.width / 2) + offsetX;
    var startY = (size.height / 2) + (blockHeight / 2) - fontSize + offsetY;

    lines.forEach(function (line, index) {
      var textWidth = font.widthOfTextAtSize(line, fontSize);
      page.drawText(line, {
        x: centerX - (textWidth / 2),
        y: startY - (index * lineHeight),
        size: fontSize,
        font: font,
        color: PDFLib.rgb(color.r, color.g, color.b)
      });
    });
  }

  function readConfig() {
    var offsetXEl = document.getElementById("offset-x");
    var offsetYEl = document.getElementById("offset-y");
    return {
      offsetX: offsetXEl ? (parseFloat(offsetXEl.value) || 0) : 0,
      offsetY: offsetYEl && offsetYEl.value !== "" ? parseFloat(offsetYEl.value) : 20,
      maxWidth: parseFloat(document.getElementById("name-max-width").value) || 420,
      nameFontSize: parseFloat(document.getElementById("name-font-size").value) || 28,
      nameLineHeight: parseFloat(document.getElementById("name-line-height").value) || 34,
      nameColor: document.getElementById("name-color").value || "#1a1a1a",
      fontId: document.getElementById("name-font").value || "arial",
      autoCenter: true
    };
  }

  function restoreSettings() {
    var config = null;
    try { config = JSON.parse(localStorage.getItem("certgen.textConfig") || "null"); } catch (e) {}
    if (!config) return;
    setValue("offset-x", config.offsetX !== undefined ? config.offsetX : 0);
    setValue("offset-y", config.offsetY !== undefined ? config.offsetY : 20);
    setValue("name-max-width", config.maxWidth);
    setValue("name-font-size", config.nameFontSize);
    setValue("name-line-height", config.nameLineHeight);
    setValue("name-color", config.nameColor);
    if (config.fontId) setValue("name-font", config.fontId);
    document.getElementById("name-color-picker").value = config.nameColor || "#1a1a1a";
  }

  function wireColorSync(pickerId, inputId) {
    var picker = document.getElementById(pickerId);
    var input = document.getElementById(inputId);
    picker.addEventListener("input", function () { input.value = picker.value; });
    input.addEventListener("input", function () {
      if (/^#[0-9a-fA-F]{6}$/.test(input.value)) {
        picker.value = input.value;
      }
    });
  }

  function setValue(id, value) {
    var el = document.getElementById(id);
    if (el && value !== undefined && value !== null) el.value = value;
  }

  function showAlert(type, html) {
    alertBox.style.display = "";
    alertBox.innerHTML = "<div class=\"alert alert-" + type + " alert-dismissible fade show mb-0\" role=\"alert\">" +
      html + "<button type=\"button\" class=\"btn-close\" data-bs-dismiss=\"alert\"></button></div>";
  }

  function saveGlobalState(partial) {
    var state = {};
    try { state = JSON.parse(localStorage.getItem("certgen.state") || "{}"); } catch (e) {}
    Object.assign(state, partial);
    localStorage.setItem("certgen.state", JSON.stringify(state));
  }

  function hexToRgb(hex) {
    return {
      r: parseInt(hex.slice(1, 3), 16) / 255 || 0,
      g: parseInt(hex.slice(3, 5), 16) / 255 || 0,
      b: parseInt(hex.slice(5, 7), 16) / 255 || 0
    };
  }

  function arrayBufferToBase64(buffer) {
    var bytes = new Uint8Array(buffer);
    var binary = "";
    for (var i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
    return btoa(binary);
  }
})();
