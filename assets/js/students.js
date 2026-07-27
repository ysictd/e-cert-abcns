"use strict";

(function () {
  var NAME_ALIASES = ["name", "full name", "fullname", "student name", "student_name", "nama", "nama pelajar"];
  var allRows = [];
  var students = [];
  var headers = [];
  var currentPage = 1;
  var PAGE_SIZE = 50;

  var fileInput = document.getElementById("file-input");
  var dropZone = document.getElementById("drop-zone");
  var fileInfo = document.getElementById("file-info");
  var mappingPanel = document.getElementById("mapping-panel");
  var tablePanel = document.getElementById("table-panel");
  var colNameSel = document.getElementById("col-name");
  var applyBtn = document.getElementById("btn-apply-mapping");
  var saveBtn = document.getElementById("btn-save-students");
  var searchInput = document.getElementById("search-input");
  var tbody = document.getElementById("student-tbody");
  var countBadge = document.getElementById("student-count-badge");
  var errorMsg = document.getElementById("error-count-msg");
  var alertBox = document.getElementById("import-alert");
  var paginInfo = document.getElementById("pagination-info");
  var paginCtrls = document.getElementById("pagination-controls");

  dropZone.addEventListener("click", function () { fileInput.click(); });
  dropZone.addEventListener("dragover", function (e) { e.preventDefault(); dropZone.classList.add("border-primary"); });
  dropZone.addEventListener("dragleave", function () { dropZone.classList.remove("border-primary"); });
  dropZone.addEventListener("drop", function (e) {
    e.preventDefault();
    dropZone.classList.remove("border-primary");
    if (e.dataTransfer.files[0]) handleFile(e.dataTransfer.files[0]);
  });
  fileInput.addEventListener("change", function () {
    if (fileInput.files[0]) handleFile(fileInput.files[0]);
  });

  function handleFile(file) {
    var ext = file.name.split(".").pop().toLowerCase();
    if (["xlsx", "xls", "csv"].indexOf(ext) === -1) {
      showAlert("danger", "Unsupported file type. Please upload .xlsx, .xls, or .csv.");
      return;
    }

    fileInfo.textContent = "Loading: " + file.name + " (" + (file.size / 1024).toFixed(1) + " KB)";
    fileInfo.classList.remove("d-none");

    var reader = new FileReader();
    reader.onload = function (e) {
      try {
        var data = new Uint8Array(e.target.result);
        var workbook = XLSX.read(data, { type: "array" });
        var sheet = workbook.Sheets[workbook.SheetNames[0]];
        var rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "" });

        if (!rows || rows.length < 2) {
          showAlert("warning", "The file appears to be empty or has only a header row.");
          return;
        }

        headers = rows[0].map(function (h) { return String(h).trim(); });
        allRows = rows.slice(1).filter(function (row) {
          return row.some(function (cell) { return String(cell).trim() !== ""; });
        });

        fileInfo.textContent = "Loaded: " + file.name + " — " + allRows.length + " data rows.";
        populateColumnSelectors();
        showAlert("success", "File loaded. Select the name column and click <strong>Apply</strong>.");
      } catch (err) {
        showAlert("danger", "Could not read the file: " + err.message);
      }
    };
    reader.readAsArrayBuffer(file);
  }

  function populateColumnSelectors() {
    colNameSel.innerHTML = "";
    var blank = document.createElement("option");
    blank.value = "";
    blank.textContent = "— select —";
    colNameSel.appendChild(blank);

    headers.forEach(function (header, idx) {
      var opt = document.createElement("option");
      opt.value = idx;
      opt.textContent = header || "(column " + (idx + 1) + ")";
      colNameSel.appendChild(opt);
    });

    var lower = headers.map(function (h) { return h.toLowerCase(); });
    NAME_ALIASES.forEach(function (alias) {
      var idx = lower.indexOf(alias);
      if (idx !== -1 && colNameSel.value === "") {
        colNameSel.value = idx;
      }
    });

    mappingPanel.style.setProperty("display", "block", "important");
  }

  applyBtn.addEventListener("click", function () {
    var nameIdx = parseInt(colNameSel.value, 10);
    if (isNaN(nameIdx)) {
      showAlert("warning", "Please select the column containing the student names.");
      return;
    }

    students = allRows.map(function (row, i) {
      var name = String(row[nameIdx] || "").trim();
      return {
        idx: i + 1,
        name: name,
        valid: name !== ""
      };
    });

    var errors = students.filter(function (s) { return !s.valid; }).length;
    countBadge.textContent = students.length;
    errorMsg.textContent = errors > 0 ? errors + " row(s) have missing names and will be skipped." : "All rows are valid.";
    errorMsg.className = errors > 0 ? "text-warning small mb-0" : "text-success small mb-0";

    saveGlobalState({
      studentCount: students.filter(function (s) { return s.valid; }).length,
      errorCount: errors
    });

    currentPage = 1;
    tablePanel.style.setProperty("display", "block", "important");
    renderTable(students);
    showAlert("success", "Names loaded. Review the table below, then click <strong>Save &amp; Continue</strong>.");
  });

  searchInput.addEventListener("input", function () {
    var q = searchInput.value.toLowerCase();
    var filtered = q ? students.filter(function (student) {
      return student.name.toLowerCase().indexOf(q) !== -1;
    }) : students;
    currentPage = 1;
    renderTable(filtered);
  });

  saveBtn.addEventListener("click", function () {
    var valid = students.filter(function (student) { return student.valid; });
    if (!valid.length) {
      showAlert("danger", "No valid student names to save.");
      return;
    }

    try {
      localStorage.setItem("certgen.students", JSON.stringify(valid));
      saveGlobalState({ studentCount: valid.length });
      showAlert("success", valid.length + " students saved. <a href=\"template.html\" class=\"alert-link\">Continue to Certificate Template &rarr;</a>");
    } catch (e) {
      showAlert("danger", "Could not save students in browser storage.");
    }
  });

  function renderTable(data) {
    var start = (currentPage - 1) * PAGE_SIZE;
    var pageData = data.slice(start, start + PAGE_SIZE);
    tbody.innerHTML = "";

    pageData.forEach(function (student) {
      var tr = document.createElement("tr");
      tr.innerHTML =
        "<td>" + student.idx + "</td>" +
        "<td>" + escapeHtml(student.name || "missing") + "</td>" +
        "<td>" + (student.valid ? "<span class=\"badge bg-success\">OK</span>" : "<span class=\"badge bg-danger\">Skip</span>") + "</td>";
      tbody.appendChild(tr);
    });

    renderPagination(data);
  }

  function renderPagination(data) {
    var total = data.length;
    var pages = Math.ceil(total / PAGE_SIZE) || 1;
    var start = total ? ((currentPage - 1) * PAGE_SIZE + 1) : 0;
    var end = Math.min(currentPage * PAGE_SIZE, total);

    paginInfo.textContent = total ? ("Showing " + start + "–" + end + " of " + total) : "No students to show";
    paginCtrls.innerHTML = "";

    if (pages <= 1) return;

    appendPageButton("‹ Prev", currentPage - 1, currentPage === 1, data);
    var low = Math.max(1, currentPage - 2);
    var high = Math.min(pages, currentPage + 2);
    for (var p = low; p <= high; p++) {
      appendPageButton(String(p), p, false, data, p === currentPage);
    }
    appendPageButton("Next ›", currentPage + 1, currentPage === pages, data);
  }

  function appendPageButton(label, page, disabled, data, active) {
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "btn btn-sm " + (active ? "btn-primary" : "btn-outline-secondary") + (disabled ? " disabled" : "");
    btn.textContent = label;
    btn.addEventListener("click", function () {
      if (disabled) return;
      currentPage = page;
      renderTable(data);
    });
    paginCtrls.appendChild(btn);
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

  function escapeHtml(text) {
    return String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }
})();
