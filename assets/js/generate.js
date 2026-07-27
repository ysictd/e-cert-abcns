"use strict";

(function () {
  var BATCH_SIZE = 30;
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
    var students = loadStudents().filter(function (student) { return student.valid !== false; });
    var config = loadConfig();
    var templateB64 = sessionStorage.getItem("certgen.templatePdf");

    if (!students.length) {
      showAlert("danger", "No students loaded. Please go to the <a href=\"students.html\">Students</a> page first.");
      return;
    }
    if (!templateB64) {
      showAlert("danger", "No PDF template found. Please re-upload it on the <a href=\"template.html\">Template</a> page.");
      return;
    }
    if (!config) {
      showAlert("danger", "Text placement settings are missing. Please save them on the <a href=\"template.html\">Template</a> page.");
      return;
    }

    btnGenerate.disabled = true;
    btnDownload.classList.add("d-none");
    btnReset.classList.add("d-none");
    logBox.classList.remove("d-none");
    logPre.textContent = "";
    showAlert("info", "Generating certificates... please keep this tab open.");

    var templateBuffer = base64ToArrayBuffer(templateB64);
    var zip = new JSZip();
    var done = 0;
    var errors = 0;
    var total = students.length;

    setProgress(0, "Starting...");

    function processBatch(startIndex) {
      var endIndex = Math.min(startIndex + BATCH_SIZE, total);
      var jobs = [];

      for (var i = startIndex; i < endIndex; i++) {
        (function (student) {
          jobs.push(
            drawCertificate(templateBuffer.slice(0), student.name, config)
              .then(function (pdfBytes) {
                zip.file("Certificate_" + sanitizeFilename(student.name) + ".pdf", pdfBytes);
                done++;
                log("OK " + student.name);
              })
              .catch(function (err) {
                done++;
                errors++;
                log("FAIL " + student.name + " - " + err.message);
              })
          );
        })(students[i]);
      }

      return Promise.all(jobs).then(function () {
        setProgress(Math.round((done / total) * 100), done + " / " + total + " processed...");
        if (endIndex < total) {
          return new Promise(function (resolve) { setTimeout(resolve, 0); }).then(function () {
            return processBatch(endIndex);
          });
        }
      });
    }

    processBatch(0)
      .then(function () {
        return zip.generateAsync({ type: "blob", compression: "DEFLATE", compressionOptions: { level: 3 } });
      })
      .then(function (blob) {
        zipBlob = blob;
        setProgress(100, "Done! " + done + " certificates generated" + (errors ? ", " + errors + " errors." : "."));
        showAlert("success", done + " certificates generated successfully. Click <strong>Download ZIP</strong>.");
        btnGenerate.disabled = false;
        btnDownload.classList.remove("d-none");
        btnReset.classList.remove("d-none");
        saveGlobalState({ lastGenCount: done });
      })
      .catch(function (err) {
        btnGenerate.disabled = false;
        setProgress(0, "Error: " + err.message);
        showAlert("danger", "Generation failed: " + err.message);
      });
  });

  btnDownload.addEventListener("click", function () {
    if (zipBlob) saveAs(zipBlob, "Education_Fair_Certificates.zip");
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
    setCheck("template", !!templateB64, templateB64 ? "PDF template loaded" : "Not loaded");
    setCheck("settings", !!config, config ? "Saved" : "Not saved");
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
    return fetch(url).then(function (res) {
      if (!res.ok) throw new Error("Font file not found: " + url);
      return res.arrayBuffer();
    }).then(function (bytes) {
      fontCache[fontId] = bytes;
      return bytes;
    });
  }

  function drawCertificate(templateArrayBuffer, studentName, config) {
    return loadFontBytes(config.fontId || "arial").then(function (fontBytes) {
      return PDFLib.PDFDocument.load(templateArrayBuffer).then(function (pdfDoc) {
        pdfDoc.registerFontkit(fontkit);
        var page = pdfDoc.getPages()[0];
        var color = hexToRgb(config.nameColor || "#1a1a1a");

        return pdfDoc.embedFont(fontBytes, { subset: true }).then(function (font) {
          page.drawText(studentName, {
            x: getDrawX(config),
            y: config.nameY,
            size: config.nameFontSize,
            lineHeight: config.nameLineHeight,
            maxWidth: config.maxWidth,
            wordBreaks: [" "],
            font: font,
            color: PDFLib.rgb(color.r, color.g, color.b)
          });

          return pdfDoc.save();
        });
      });
    });
  }

  function getDrawX(config) {
    if (config.align === "left") return config.nameX;
    if (config.align === "right") return config.nameX - config.maxWidth;
    return config.nameX - (config.maxWidth / 2);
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
