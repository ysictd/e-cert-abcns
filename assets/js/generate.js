"use strict";

(function () {
  var BATCH_SIZE = 20;
  var zipBlob = null;

  var btnGenerate = document.getElementById("btn-generate");
  var btnDownload = document.getElementById("btn-download");
  var btnReset = document.getElementById("btn-reset");
  var progressBar = document.getElementById("progress-bar");
  var progressLabel = document.getElementById("progress-label");
  var genAlert = document.getElementById("gen-alert");
  var logBox = document.getElementById("log-box");
  var logPre = document.getElementById("log-pre");

  checkReadiness();

  btnGenerate.addEventListener("click", function () {
    var students = loadStudents().filter(function (student) { return student.valid !== false && student.name; });
    var config = loadConfig() || {
      offsetX: 0,
      offsetY: 20,
      maxWidth: 420,
      nameFontSize: 28,
      nameLineHeight: 34,
      nameColor: "#1a1a1a",
      fontId: "arial",
      autoCenter: true
    };
    var templateB64 = sessionStorage.getItem("certgen.templatePdf");

    if (!students.length) {
      showAlert("danger", "No students loaded. Please go to the <a href=\"students.html\">Students</a> page first.");
      return;
    }
    if (!templateB64) {
      showAlert("danger", "No PDF template found. Please re-upload it on the <a href=\"template.html\">Template</a> page.");
      return;
    }

    btnGenerate.disabled = true;
    btnDownload.classList.add("d-none");
    btnReset.classList.add("d-none");
    logBox.classList.remove("d-none");
    logPre.textContent = "";
    zipBlob = null;
    showAlert("info", "Generating certificates... please keep this tab open.");

    var templateBytes;
    try {
      templateBytes = new Uint8Array(base64ToArrayBuffer(templateB64));
    } catch (err) {
      btnGenerate.disabled = false;
      showAlert("danger", "Could not read the saved PDF template. Please re-upload it on the Template page.");
      return;
    }

    var zip = new JSZip();
    var processed = 0;
    var successCount = 0;
    var errors = 0;
    var total = students.length;
    var usedNames = {};

    setProgress(0, "Starting...");

    // Preload font once for the whole batch
    loadFontBytes(config.fontId || "arial")
      .then(function (fontBytes) {
        return processBatch(0, fontBytes);
      })
      .then(function () {
        if (successCount === 0) {
          throw new Error("No certificates were created. Check the log below for errors.");
        }
        return zip.generateAsync({
          type: "blob",
          compression: "DEFLATE",
          compressionOptions: { level: 3 }
        });
      })
      .then(function (blob) {
        if (!blob || blob.size < 50) {
          throw new Error("The generated ZIP was empty.");
        }
        zipBlob = blob;
        setProgress(100, "Done! " + successCount + " certificates ready" + (errors ? ", " + errors + " failed." : "."));
        showAlert("success", successCount + " certificates generated successfully. Click <strong>Download ZIP</strong>.");
        btnGenerate.disabled = false;
        btnDownload.classList.remove("d-none");
        btnReset.classList.remove("d-none");
        saveGlobalState({ lastGenCount: successCount });
      })
      .catch(function (err) {
        btnGenerate.disabled = false;
        btnReset.classList.remove("d-none");
        setProgress(0, "Error: " + err.message);
        showAlert("danger", "Generation failed: " + err.message);
        log("FATAL: " + err.message);
      });

    function processBatch(startIndex, fontBytes) {
      var endIndex = Math.min(startIndex + BATCH_SIZE, total);
      var jobs = [];

      for (var i = startIndex; i < endIndex; i++) {
        (function (student, index) {
          jobs.push(
            drawCertificate(templateBytes, fontBytes, student.name, config)
              .then(function (pdfBytes) {
                var fileName = uniqueFilename(student.name, index);
                zip.file(fileName, pdfBytes, { binary: true });
                successCount++;
                processed++;
                log("OK " + student.name + " → " + fileName);
              })
              .catch(function (err) {
                errors++;
                processed++;
                log("FAIL " + student.name + " — " + (err && err.message ? err.message : String(err)));
              })
          );
        })(students[i], i);
      }

      return Promise.all(jobs).then(function () {
        setProgress(Math.round((processed / total) * 100), processed + " / " + total + " processed...");
        if (endIndex < total) {
          return new Promise(function (resolve) { setTimeout(resolve, 0); }).then(function () {
            return processBatch(endIndex, fontBytes);
          });
        }
      });
    }

    function uniqueFilename(name, index) {
      var base = "Certificate_" + sanitizeFilename(name);
      var key = base.toLowerCase();
      if (!usedNames[key]) {
        usedNames[key] = 1;
        return base + ".pdf";
      }
      usedNames[key] += 1;
      return base + "_" + (index + 1) + ".pdf";
    }
  });

  btnDownload.addEventListener("click", function () {
    if (!zipBlob || zipBlob.size < 50) {
      showAlert("danger", "Nothing to download. Generate certificates again first.");
      return;
    }
    saveAs(zipBlob, "Education_Fair_Certificates.zip");
  });

  btnReset.addEventListener("click", function () {
    zipBlob = null;
    btnGenerate.disabled = false;
    btnDownload.classList.add("d-none");
    btnReset.classList.add("d-none");
    logPre.textContent = "";
    logBox.classList.add("d-none");
    setProgress(0, "Ready to generate.");
    genAlert.style.display = "none";
  });

  function checkReadiness() {
    var students = loadStudents();
    var config = loadConfig();
    var templateB64 = sessionStorage.getItem("certgen.templatePdf");

    setCheck("students", students.length > 0, students.length > 0 ? students.length + " students ready" : "Not loaded");
    setCheck("template", !!templateB64, templateB64 ? "PDF template loaded" : "Not loaded — re-upload on Template page");
    setCheck("settings", !!config, config ? "Saved" : "Using defaults");
  }

  function setCheck(key, isOk, text) {
    var icon = document.getElementById("icon-" + key);
    var value = document.getElementById("val-" + key);
    if (!icon || !value) return;
    icon.className = isOk ? "bi bi-check-circle-fill text-success" : "bi bi-x-circle-fill text-danger";
    value.textContent = text;
  }

  var fontCache = {};

  function loadFontBytes(fontId) {
    if (fontCache[fontId]) return Promise.resolve(fontCache[fontId]);

    var url = "../assets/fonts/" + fontId + ".ttf";
    return fetch(url)
      .then(function (res) {
        if (!res.ok) throw new Error("Font file not found: " + url);
        return res.arrayBuffer();
      })
      .then(function (bytes) {
        fontCache[fontId] = bytes;
        return bytes;
      })
      .catch(function () {
        // file:// or missing font — use null so we fall back to Helvetica
        log("Note: custom font unavailable, using Helvetica fallback.");
        fontCache[fontId] = null;
        return null;
      });
  }

  function drawCertificate(templateBytes, fontBytes, studentName, config) {
    // Clone template bytes for each certificate
    var copy = new Uint8Array(templateBytes);

    return PDFLib.PDFDocument.load(copy).then(function (pdfDoc) {
      if (typeof fontkit !== "undefined") {
        pdfDoc.registerFontkit(fontkit);
      }

      var page = pdfDoc.getPages()[0];
      if (!page) {
        throw new Error("Template PDF has no pages.");
      }

      var embedPromise;
      if (fontBytes) {
        embedPromise = pdfDoc.embedFont(fontBytes, { subset: true }).catch(function () {
          return pdfDoc.embedFont(PDFLib.StandardFonts.HelveticaBold);
        });
      } else {
        embedPromise = pdfDoc.embedFont(PDFLib.StandardFonts.HelveticaBold);
      }

      return embedPromise.then(function (font) {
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
    var safeName = toWinAnsiSafe(studentName);
    var lines = wrapText(safeName, font, fontSize, maxWidth);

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

  // Helvetica/WinAnsi cannot encode some Unicode chars — strip/replace them safely
  function toWinAnsiSafe(text) {
    return String(text || "")
      .replace(/[“”]/g, '"')
      .replace(/[‘’]/g, "'")
      .replace(/—/g, "-")
      .replace(/–/g, "-")
      .replace(/[^\x20-\x7E\xA0-\xFF]/g, "");
  }

  function setProgress(percent, label) {
    progressBar.style.width = percent + "%";
    progressBar.textContent = percent + "%";
    progressBar.setAttribute("aria-valuenow", percent);
    progressLabel.textContent = label;
  }

  function log(message) {
    logPre.textContent += message + "\n";
    logBox.scrollTop = logBox.scrollHeight;
  }

  function showAlert(type, html) {
    genAlert.style.display = "";
    genAlert.innerHTML = "<div class=\"alert alert-" + type + " fade show mb-0\" role=\"alert\">" + html + "</div>";
  }

  function loadStudents() {
    try { return JSON.parse(localStorage.getItem("certgen.students") || "[]"); } catch (e) { return []; }
  }

  function loadConfig() {
    try { return JSON.parse(localStorage.getItem("certgen.textConfig") || "null"); } catch (e) { return null; }
  }

  function saveGlobalState(partial) {
    var state = {};
    try { state = JSON.parse(localStorage.getItem("certgen.state") || "{}"); } catch (e) {}
    Object.assign(state, partial);
    localStorage.setItem("certgen.state", JSON.stringify(state));
  }

  function sanitizeFilename(name) {
    return String(name).replace(/[^a-zA-Z0-9 _.-]/g, "").replace(/\s+/g, "_").substring(0, 80) || "Unknown";
  }

  function hexToRgb(hex) {
    return {
      r: parseInt(hex.slice(1, 3), 16) / 255 || 0,
      g: parseInt(hex.slice(3, 5), 16) / 255 || 0,
      b: parseInt(hex.slice(5, 7), 16) / 255 || 0
    };
  }

  function base64ToArrayBuffer(base64) {
    var binary = atob(base64);
    var buffer = new ArrayBuffer(binary.length);
    var view = new Uint8Array(buffer);
    for (var i = 0; i < binary.length; i++) {
      view[i] = binary.charCodeAt(i);
    }
    return buffer;
  }
})();
