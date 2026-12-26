(() => {
  "use strict";

  const STORAGE_KEY = "diemdanh_tabs9_v1";

  const STATUS_LABELS = {
    present: "Có mặt",
    excused: "Vắng có phép",
    unexcused: "Vắng không phép",
    late: "Đi trễ",
    unmarked: "Chưa điểm danh"
  };

  const FILTER_LABELS = {
    all: "Tất cả học sinh",
    absent_all: "Học sinh vắng (có phép & không phép)",
    excused: "Học sinh vắng có phép",
    unexcused: "Học sinh vắng không phép",
    late: "Học sinh đi trễ",
    present: "Học sinh có mặt",
    unmarked: "Học sinh chưa điểm danh"
  };

  function todayISO() {
    const d = new Date();
    const tzOffset = d.getTimezoneOffset() * 60000;
    return new Date(d.getTime() - tzOffset).toISOString().slice(0, 10);
  }

  function formatDateVN(iso) {
    if (!iso) return "";
    const [y, m, d] = iso.split("-");
    return `${d}/${m}/${y}`;
  }

  function uid(prefix = "id") {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.classes) && parsed.classes.length > 0) {
          return parsed;
        }
      }
    } catch (e) {
      console.warn("Could not load state:", e);
    }

    const defaultClassId = uid("cls");
    return {
      currentClassId: defaultClassId,
      currentDate: todayISO(),
      classes: [
        {
          id: defaultClassId,
          name: "Lớp 10A1",
          students: [],
          records: {} // records[date][studentId] = { status, note }
        }
      ]
    };
  }

  let state = loadState();
  if (!state.currentDate) state.currentDate = todayISO();

  let activeFilter = "all";
  let searchQuery = "";
  let pendingFileStudents = [];
  let activeImportTab = "paste";

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      showToast("Không thể lưu dữ liệu vào bộ nhớ trình duyệt.");
    }
  }

  function getCurrentClass() {
    let cls = state.classes.find((c) => c.id === state.currentClassId);
    if (!cls) {
      cls = state.classes[0];
      state.currentClassId = cls.id;
    }
    if (!cls.records) cls.records = {};
    if (!cls.students) cls.students = [];
    return cls;
  }

  function getDayRecord(cls, date) {
    if (!cls.records[date]) cls.records[date] = {};
    return cls.records[date];
  }

  function getStudentStatus(cls, date, studentId) {
    const day = getDayRecord(cls, date);
    return day[studentId]?.status || "unmarked";
  }

  function getStudentNote(cls, date, studentId) {
    const day = getDayRecord(cls, date);
    return day[studentId]?.note || "";
  }

  function setStudentStatus(studentId, status) {
    const cls = getCurrentClass();
    const day = getDayRecord(cls, state.currentDate);
    const current = day[studentId]?.status || "unmarked";
    const nextStatus = current === status ? "unmarked" : status;
    day[studentId] = {
      status: nextStatus,
      note: day[studentId]?.note || ""
    };
    saveState();
    renderAll();
  }

  function setStudentNote(studentId, note) {
    const cls = getCurrentClass();
    const day = getDayRecord(cls, state.currentDate);
    day[studentId] = {
      status: day[studentId]?.status || "unmarked",
      note
    };
    saveState();
    renderLiveSummary();
  }

  // DOM References
  const elClassSelect = document.getElementById("classSelect");
  const elDateInput = document.getElementById("dateInput");
  const elCurrentSessionLabel = document.getElementById("currentSessionLabel");
  const elStudentList = document.getElementById("studentListContainer");
  const elFilterBanner = document.getElementById("filterInfoBanner");
  const elSearchInput = document.getElementById("searchInput");
  const elLiveSummary = document.getElementById("liveSummaryBox");
  const elToast = document.getElementById("toast");

  let toastTimer = null;
  function showToast(msg) {
    elToast.textContent = msg;
    elToast.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => elToast.classList.add("hidden"), 2600);
  }

  function computeCounts(cls, date) {
    const counts = {
      total: cls.students.length,
      present: 0,
      excused: 0,
      unexcused: 0,
      late: 0,
      unmarked: 0,
      absent_all: 0
    };
    for (const s of cls.students) {
      const st = getStudentStatus(cls, date, s.id);
      counts[st] = (counts[st] || 0) + 1;
    }
    counts.absent_all = counts.excused + counts.unexcused;
    return counts;
  }

  function matchesFilter(status, filter) {
    if (filter === "all") return true;
    if (filter === "absent_all") return status === "excused" || status === "unexcused";
    return status === filter;
  }

  function renderClassOptions() {
    elClassSelect.innerHTML = "";
    for (const cls of state.classes) {
      const opt = document.createElement("option");
      opt.value = cls.id;
      opt.textContent = `${cls.name} (${cls.students.length} HS)`;
      if (cls.id === state.currentClassId) opt.selected = true;
      elClassSelect.appendChild(opt);
    }
    elDateInput.value = state.currentDate;
    const cls = getCurrentClass();
    elCurrentSessionLabel.textContent = `${cls.name} • ${formatDateVN(state.currentDate)}`;
  }

  function renderStatsAndBadges(counts) {
    document.getElementById("statTotal").textContent = counts.total;
    document.getElementById("statPresent").textContent = counts.present;
    document.getElementById("statExcused").textContent = counts.excused;
    document.getElementById("statUnexcused").textContent = counts.unexcused;
    document.getElementById("statLate").textContent = counts.late;
    document.getElementById("statUnmarked").textContent = counts.unmarked;

    document.getElementById("badgeAll").textContent = counts.total;
    document.getElementById("badgeAbsentAll").textContent = counts.absent_all;
    document.getElementById("badgeExcused").textContent = counts.excused;
    document.getElementById("badgeUnexcused").textContent = counts.unexcused;
    document.getElementById("badgeLate").textContent = counts.late;
    document.getElementById("badgePresent").textContent = counts.present;
    document.getElementById("badgeUnmarked").textContent = counts.unmarked;

    document.querySelectorAll(".filter-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.filter === activeFilter);
    });
  }

  function buildReportText(cls, date) {
    const counts = computeCounts(cls, date);
    const excused = [];
    const unexcused = [];
    const late = [];

    cls.students.forEach((s, idx) => {
      const st = getStudentStatus(cls, date, s.id);
      const note = getStudentNote(cls, date, s.id).trim();
      const label = `${idx + 1}. ${s.name}${s.code ? ` (${s.code})` : ""}${note ? ` - ${note}` : ""}`;
      if (st === "excused") excused.push(label);
      else if (st === "unexcused") unexcused.push(label);
      else if (st === "late") late.push(label);
    });

    const lines = [
      `ĐIỂM DANH ${cls.name.toUpperCase()} - NGÀY ${formatDateVN(date)}`,
      `Sĩ số: ${counts.total} | Có mặt: ${counts.present} | Vắng: ${counts.absent_all} (CP: ${counts.excused}, KP: ${counts.unexcused}) | Đi trễ: ${counts.late}`
    ];

    if (excused.length > 0) {
      lines.push("", `Vắng có phép (${excused.length}):`, ...excused);
    }
    if (unexcused.length > 0) {
      lines.push("", `Vắng không phép (${unexcused.length}):`, ...unexcused);
    }
    if (late.length > 0) {
      lines.push("", `Đi trễ (${late.length}):`, ...late);
    }
    if (excused.length === 0 && unexcused.length === 0 && late.length === 0) {
      lines.push("", "Chưa ghi nhận học sinh vắng hoặc đi trễ.");
    }
    return lines.join("\n");
  }

  function renderLiveSummary() {
    const cls = getCurrentClass();
    elLiveSummary.textContent = buildReportText(cls, state.currentDate);
  }

  function renderStudentList() {
    const cls = getCurrentClass();
    const q = searchQuery.trim().toLowerCase();

    const filtered = cls.students
      .map((student, index) => ({
        student,
        index,
        status: getStudentStatus(cls, state.currentDate, student.id),
        note: getStudentNote(cls, state.currentDate, student.id)
      }))
      .filter((item) => {
        if (!matchesFilter(item.status, activeFilter)) return false;
        if (!q) return true;
        return (
          item.student.name.toLowerCase().includes(q) ||
          (item.student.code || "").toLowerCase().includes(q)
        );
      });

    if (activeFilter !== "all") {
      elFilterBanner.classList.remove("hidden");
      elFilterBanner.innerHTML = `
        <span>Đang lọc: <strong>${FILTER_LABELS[activeFilter]}</strong> (${filtered.length} học sinh)</span>
        <button class="btn btn-ghost btn-sm" id="btnClearFilterBanner">Hiện tất cả</button>
      `;
      document.getElementById("btnClearFilterBanner").onclick = () => {
        activeFilter = "all";
        renderAll();
      };
    } else {
      elFilterBanner.classList.add("hidden");
      elFilterBanner.innerHTML = "";
    }

    elStudentList.innerHTML = "";

    if (cls.students.length === 0) {
      elStudentList.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon">📝</div>
          <h3>Chưa có danh sách học sinh trong ${escapeHtml(cls.name)}</h3>
          <p>Nhấn nút <strong>"Nhập danh sách"</strong> ở góc trên để dán danh sách hoặc mở file CSV / Excel (.xlsx).</p>
          <button class="btn btn-primary" id="btnEmptyImport">📥 Nhập danh sách ngay</button>
        </div>
      `;
      document.getElementById("btnEmptyImport").onclick = openImportModal;
      return;
    }

    if (filtered.length === 0) {
      elStudentList.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon">🔍</div>
          <h3>Không có học sinh nào khớp bộ lọc</h3>
          <p>Thử chọn nút lọc khác hoặc xóa từ khóa tìm kiếm.</p>
        </div>
      `;
      return;
    }

    const frag = document.createDocumentFragment();
    for (const item of filtered) {
      const { student, index, status, note } = item;
      const row = document.createElement("div");
      row.className = `student-row status-${status}`;

      row.innerHTML = `
        <div class="student-info">
          <div class="student-index">${index + 1}</div>
          <div class="student-meta">
            <div class="student-name">${escapeHtml(student.name)}</div>
            ${student.code ? `<div class="student-code">Mã: ${escapeHtml(student.code)}</div>` : ""}
          </div>
        </div>
        <div class="student-actions-area">
          <div class="status-pills">
            <button class="status-pill ${status === "present" ? "active" : ""}" data-status="present">✓ Có mặt</button>
            <button class="status-pill ${status === "excused" ? "active" : ""}" data-status="excused">Vắng có phép</button>
            <button class="status-pill ${status === "unexcused" ? "active" : ""}" data-status="unexcused">Vắng K.phép</button>
            <button class="status-pill ${status === "late" ? "active" : ""}" data-status="late">⏰ Đi trễ</button>
          </div>
          <div class="note-row">
            <input type="text" class="note-input" placeholder="Ghi chú lý do (nếu có)..." value="${escapeAttr(note)}" />
            <button class="btn-delete-student" title="Xóa học sinh khỏi lớp" aria-label="Xóa học sinh">🗑️</button>
          </div>
        </div>
      `;

      row.querySelectorAll(".status-pill").forEach((pill) => {
        pill.addEventListener("click", () => {
          setStudentStatus(student.id, pill.dataset.status);
        });
      });

      const noteInput = row.querySelector(".note-input");
      noteInput.addEventListener("change", (e) => {
        setStudentNote(student.id, e.target.value);
      });

      row.querySelector(".btn-delete-student").addEventListener("click", () => {
        if (!confirm(`Xóa học sinh "${student.name}" khỏi ${cls.name}?`)) return;
        cls.students = cls.students.filter((s) => s.id !== student.id);
        saveState();
        renderAll();
        showToast(`Đã xóa ${student.name}`);
      });

      frag.appendChild(row);
    }

    elStudentList.appendChild(frag);
  }

  function renderAll() {
    const cls = getCurrentClass();
    const counts = computeCounts(cls, state.currentDate);
    renderClassOptions();
    renderStatsAndBadges(counts);
    renderStudentList();
    renderLiveSummary();
  }

  function escapeHtml(str) {
    return String(str)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
  }

  function escapeAttr(str) {
    return escapeHtml(str).replaceAll("'", "&#39;");
  }

  // --- Parsing pasted text, CSV/TSV, and XLSX ---
  function isHeaderLine(cols) {
    const joined = cols.join(" ").toLowerCase();
    return (
      /\b(họ\s*(và\s*)?tên|ho\s*ten|tên học sinh|full\s*name|name)\b/i.test(joined) ||
      (/^(stt|no\.?|#)$/i.test((cols[0] || "").trim()) && cols.length >= 2 && /tên|name/i.test(cols[1] || ""))
    );
  }

  function parseRowsToStudents(rows) {
    if (!rows || rows.length === 0) return [];
    let startIdx = 0;
    let nameCol = -1;
    let codeCol = -1;

    const firstRow = rows[0].map((c) => String(c || "").trim());
    if (isHeaderLine(firstRow)) {
      startIdx = 1;
      firstRow.forEach((cell, idx) => {
        const lower = cell.toLowerCase();
        if (nameCol === -1 && /(họ\s*(và\s*)?tên|ho\s*ten|tên\s*hs|học\s*sinh|name)/i.test(lower)) {
          nameCol = idx;
        } else if (codeCol === -1 && /(mã|code|sbd|id)/i.test(lower)) {
          codeCol = idx;
        }
      });
    }

    const students = [];
    for (let i = startIdx; i < rows.length; i++) {
      const rawCols = rows[i].map((c) => String(c || "").trim()).filter((c, idx, arr) => c !== "" || idx < arr.length);
      if (rawCols.every((c) => c === "")) continue;

      let name = "";
      let code = "";

      if (nameCol !== -1) {
        name = (rows[i][nameCol] || "").toString().trim();
        if (codeCol !== -1) code = (rows[i][codeCol] || "").toString().trim();
      } else {
        const nonEmpty = rawCols.filter(Boolean);
        if (nonEmpty.length === 1) {
          // Strip leading "1. ", "1) ", "1 - "
          name = nonEmpty[0].replace(/^\s*\d+\s*[\.\)\-:]\s+/, "").trim();
        } else if (nonEmpty.length === 2) {
          if (/^\d+$/.test(nonEmpty[0])) {
            name = nonEmpty[1];
          } else {
            code = nonEmpty[0];
            name = nonEmpty[1];
          }
        } else if (nonEmpty.length >= 3) {
          if (/^\d+$/.test(nonEmpty[0])) {
            // [STT, CodeOrName, NameOrOther]
            if (nonEmpty[1].length <= 12 && !nonEmpty[1].includes(" ")) {
              code = nonEmpty[1];
              name = nonEmpty[2];
            } else {
              name = nonEmpty[1];
            }
          } else {
            code = nonEmpty[0];
            name = nonEmpty[1];
          }
        }
      }

      if (name) {
        students.push({ id: uid("hs"), name, code });
      }
    }
    return students;
  }

  function parseCsvText(text) {
    const clean = text.replace(/^\uFEFF/, "");
    const lines = clean.split(/\r?\n/).filter((l) => l.trim() !== "");
    if (lines.length === 0) return [];

    // Detect delimiter: tab, semicolon, or comma
    const sample = lines[0];
    let delim = ",";
    if (sample.includes("\t")) delim = "\t";
    else if (sample.includes(";") && !sample.includes(",")) delim = ";";

    const rows = lines.map((line) => {
      const cells = [];
      let cur = "";
      let inQuotes = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') {
          if (inQuotes && line[i + 1] === '"') {
            cur += '"';
            i++;
          } else {
            inQuotes = !inQuotes;
          }
        } else if (ch === delim && !inQuotes) {
          cells.push(cur.trim());
          cur = "";
        } else {
          cur += ch;
        }
      }
      cells.push(cur.trim());
      return cells;
    });

    return parseRowsToStudents(rows);
  }

  // Minimal offline .xlsx (ZIP + XML) reader using browser DecompressionStream
  async function readZipEntries(arrayBuffer) {
    const bytes = new Uint8Array(arrayBuffer);
    const view = new DataView(arrayBuffer);
    const entries = {};

    // Locate End of Central Directory (0x06054b50)
    let eocdOffset = -1;
    for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
      if (view.getUint32(i, true) === 0x06054b50) {
        eocdOffset = i;
        break;
      }
    }
    if (eocdOffset === -1) throw new Error("Không phải file .xlsx hợp lệ.");

    const cdOffset = view.getUint32(eocdOffset + 16, true);
    const cdCount = view.getUint16(eocdOffset + 10, true);
    const decoder = new TextDecoder("utf-8");

    let offset = cdOffset;
    for (let idx = 0; idx < cdCount; idx++) {
      if (view.getUint32(offset, true) !== 0x02014b50) break;
      const compressionMethod = view.getUint16(offset + 10, true);
      const compressedSize = view.getUint32(offset + 20, true);
      const nameLen = view.getUint16(offset + 28, true);
      const extraLen = view.getUint16(offset + 30, true);
      const commentLen = view.getUint16(offset + 32, true);
      const localHeaderOffset = view.getUint32(offset + 42, true);

      const fileName = decoder.decode(bytes.slice(offset + 46, offset + 46 + nameLen));
      offset += 46 + nameLen + extraLen + commentLen;

      if (
        fileName === "xl/sharedStrings.xml" ||
        /^xl\/worksheets\/sheet\d+\.xml$/i.test(fileName)
      ) {
        const lhNameLen = view.getUint16(localHeaderOffset + 26, true);
        const lhExtraLen = view.getUint16(localHeaderOffset + 28, true);
        const dataStart = localHeaderOffset + 30 + lhNameLen + lhExtraLen;
        const compressedData = bytes.slice(dataStart, dataStart + compressedSize);

        let rawBytes;
        if (compressionMethod === 0) {
          rawBytes = compressedData;
        } else if (compressionMethod === 8) {
          if (typeof DecompressionStream === "undefined") {
            throw new Error("Trình duyệt chưa hỗ trợ giải nén .xlsx, hãy lưu sang .csv.");
          }
          const ds = new DecompressionStream("deflate-raw");
          const stream = new Blob([compressedData]).stream().pipeThrough(ds);
          const buf = await new Response(stream).arrayBuffer();
          rawBytes = new Uint8Array(buf);
        } else {
          continue;
        }
        entries[fileName] = decoder.decode(rawBytes);
      }
    }
    return entries;
  }

  function colRefToIndex(ref) {
    const match = /^([A-Z]+)/i.exec(ref || "");
    if (!match) return 0;
    const letters = match[1].toUpperCase();
    let col = 0;
    for (let i = 0; i < letters.length; i++) {
      col = col * 26 + (letters.charCodeAt(i) - 64);
    }
    return col - 1;
  }

  async function parseXlsxFile(file) {
    const buf = await file.arrayBuffer();
    const entries = await readZipEntries(buf);
    const parser = new DOMParser();

    const sharedStrings = [];
    if (entries["xl/sharedStrings.xml"]) {
      const ssDoc = parser.parseFromString(entries["xl/sharedStrings.xml"], "application/xml");
      const siNodes = ssDoc.getElementsByTagName("si");
      for (const si of siNodes) {
        const tNodes = si.getElementsByTagName("t");
        let text = "";
        for (const t of tNodes) text += t.textContent || "";
        sharedStrings.push(text);
      }
    }

    const sheetKey = Object.keys(entries)
      .filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(k))
      .sort()[0];
    if (!sheetKey) throw new Error("Không tìm thấy trang tính trong file .xlsx.");

    const sheetDoc = parser.parseFromString(entries[sheetKey], "application/xml");
    const rowNodes = sheetDoc.getElementsByTagName("row");
    const rows = [];

    for (const rNode of rowNodes) {
      const rowArr = [];
      const cells = rNode.getElementsByTagName("c");
      for (const cNode of cells) {
        const ref = cNode.getAttribute("r") || "";
        const colIdx = ref ? colRefToIndex(ref) : rowArr.length;
        const type = cNode.getAttribute("t");
        let val = "";
        if (type === "s") {
          const v = cNode.getElementsByTagName("v")[0];
          const idx = parseInt(v?.textContent || "0", 10);
          val = sharedStrings[idx] ?? "";
        } else if (type === "inlineStr") {
          const t = cNode.getElementsByTagName("t")[0];
          val = t?.textContent || "";
        } else {
          const v = cNode.getElementsByTagName("v")[0];
          val = v?.textContent || "";
        }
        rowArr[colIdx] = val;
      }
      rows.push(rowArr);
    }
    return parseRowsToStudents(rows);
  }

  // --- Modals & Events ---
  function openModal(id) {
    document.getElementById(id).classList.remove("hidden");
  }

  function closeModal(id) {
    document.getElementById(id).classList.add("hidden");
  }

  function openImportModal() {
    pendingFileStudents = [];
    document.getElementById("fileInput").value = "";
    document.getElementById("filePreviewInfo").classList.add("hidden");
    openModal("importModal");
  }

  document.querySelectorAll("[data-close-modal]").forEach((btn) => {
    btn.addEventListener("click", () => closeModal(btn.dataset.closeModal));
  });

  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      activeImportTab = btn.dataset.tab;
      document.querySelectorAll(".tab-btn").forEach((b) => b.classList.toggle("active", b === btn));
      document.getElementById("tabPaste").classList.toggle("active", activeImportTab === "paste");
      document.getElementById("tabFile").classList.toggle("active", activeImportTab === "file");
    });
  });

  document.getElementById("btnImport").addEventListener("click", openImportModal);

  document.getElementById("btnLoadSample").addEventListener("click", () => {
    document.getElementById("pasteTextarea").value = [
      "HS01, Nguyễn Văn An",
      "HS02, Trần Thị Bình",
      "HS03, Lê Hoàng Cường",
      "HS04, Phạm Minh Dũng",
      "HS05, Võ Ngọc Hân",
      "HS06, Đặng Quốc Khánh",
      "HS07, Bùi Thanh Lan",
      "HS08, Hoàng Gia Minh",
      "HS09, Đỗ Thu Thảo",
      "HS10, Ngô Tuấn Vũ"
    ].join("\n");
  });

  document.getElementById("fileInput").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    const preview = document.getElementById("filePreviewInfo");
    if (!file) return;

    try {
      let parsed = [];
      if (file.name.toLowerCase().endsWith(".xlsx")) {
        parsed = await parseXlsxFile(file);
      } else {
        const text = await file.text();
        parsed = parseCsvText(text);
      }
      pendingFileStudents = parsed;
      preview.classList.remove("hidden");
      preview.innerHTML = `Đã đọc file <strong>${escapeHtml(file.name)}</strong>: tìm thấy <strong>${parsed.length}</strong> học sinh.` +
        (parsed.length > 0 ? `<br/>Ví dụ: ${parsed.slice(0, 3).map((s) => escapeHtml(s.name)).join(", ")}...` : "");
    } catch (err) {
      pendingFileStudents = [];
      preview.classList.remove("hidden");
      preview.textContent = `Lỗi đọc file: ${err.message || err}`;
    }
  });

  document.getElementById("btnConfirmImport").addEventListener("click", () => {
    const mode = document.querySelector('input[name="importMode"]:checked')?.value || "append";
    let imported = [];
    if (activeImportTab === "paste") {
      const text = document.getElementById("pasteTextarea").value;
      imported = parseCsvText(text);
    } else {
      imported = pendingFileStudents;
    }

    if (imported.length === 0) {
      showToast("Chưa có học sinh hợp lệ để nhập.");
      return;
    }

    const cls = getCurrentClass();
    if (mode === "replace") {
      cls.students = imported;
    } else {
      cls.students = [...cls.students, ...imported];
    }
    saveState();
    closeModal("importModal");
    document.getElementById("pasteTextarea").value = "";
    renderAll();
    showToast(`Đã nhập ${imported.length} học sinh vào ${cls.name}`);
  });

  // Single student modal
  document.getElementById("btnAddOneStudent").addEventListener("click", () => {
    document.getElementById("studentCodeInput").value = "";
    document.getElementById("studentNameInput").value = "";
    openModal("studentModal");
    document.getElementById("studentNameInput").focus();
  });

  document.getElementById("btnSaveSingleStudent").addEventListener("click", () => {
    const name = document.getElementById("studentNameInput").value.trim();
    const code = document.getElementById("studentCodeInput").value.trim();
    if (!name) {
      showToast("Vui lòng nhập họ tên học sinh.");
      return;
    }
    const cls = getCurrentClass();
    cls.students.push({ id: uid("hs"), name, code });
    saveState();
    closeModal("studentModal");
    renderAll();
    showToast(`Đã thêm ${name}`);
  });

  // Class & Date controls
  elClassSelect.addEventListener("change", (e) => {
    state.currentClassId = e.target.value;
    saveState();
    renderAll();
  });

  elDateInput.addEventListener("change", (e) => {
    if (!e.target.value) return;
    state.currentDate = e.target.value;
    saveState();
    renderAll();
  });

  document.getElementById("btnAddClass").addEventListener("click", () => {
    const name = prompt("Nhập tên lớp mới (ví dụ: Lớp 10A2):");
    if (!name || !name.trim()) return;
    const newCls = { id: uid("cls"), name: name.trim(), students: [], records: {} };
    state.classes.push(newCls);
    state.currentClassId = newCls.id;
    saveState();
    renderAll();
    showToast(`Đã tạo ${newCls.name}`);
  });

  document.getElementById("btnRenameClass").addEventListener("click", () => {
    const cls = getCurrentClass();
    const name = prompt("Đổi tên lớp:", cls.name);
    if (!name || !name.trim()) return;
    cls.name = name.trim();
    saveState();
    renderAll();
  });

  // Filter buttons
  document.querySelectorAll(".filter-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      activeFilter = btn.dataset.filter;
      renderAll();
    });
  });

  elSearchInput.addEventListener("input", (e) => {
    searchQuery = e.target.value;
    renderStudentList();
  });

  // Quick mark & reset
  document.getElementById("btnMarkAllPresent").addEventListener("click", () => {
    const cls = getCurrentClass();
    if (cls.students.length === 0) return;
    const day = getDayRecord(cls, state.currentDate);
    for (const s of cls.students) {
      day[s.id] = { status: "present", note: day[s.id]?.note || "" };
    }
    saveState();
    renderAll();
    showToast("Đã đánh dấu tất cả Có mặt.");
  });

  document.getElementById("btnResetDay").addEventListener("click", () => {
    const cls = getCurrentClass();
    if (!confirm(`Đặt lại toàn bộ trạng thái điểm danh ngày ${formatDateVN(state.currentDate)}?`)) return;
    cls.records[state.currentDate] = {};
    saveState();
    renderAll();
    showToast("Đã xóa trạng thái điểm danh ngày này.");
  });

  document.getElementById("btnClearRoster").addEventListener("click", () => {
    const cls = getCurrentClass();
    if (cls.students.length === 0) return;
    if (!confirm(`Xóa toàn bộ ${cls.students.length} học sinh của ${cls.name}?`)) return;
    cls.students = [];
    saveState();
    renderAll();
    showToast(`Đã xóa danh sách ${cls.name}`);
  });

  // Copy & Export CSV
  document.getElementById("btnCopyReport").addEventListener("click", async () => {
    const cls = getCurrentClass();
    const text = buildReportText(cls, state.currentDate);
    try {
      await navigator.clipboard.writeText(text);
      showToast("Đã sao chép báo cáo Vắng & Đi trễ!");
    } catch {
      prompt("Sao chép nội dung bên dưới:", text);
    }
  });

  document.getElementById("btnExportCsv").addEventListener("click", () => {
    const cls = getCurrentClass();
    if (cls.students.length === 0) {
      showToast("Danh sách trống, chưa có dữ liệu để xuất.");
      return;
    }
    const header = ["STT", "Mã HS", "Họ và tên", "Trạng thái", "Ghi chú"];
    const rows = [header];
    cls.students.forEach((s, idx) => {
      const st = getStudentStatus(cls, state.currentDate, s.id);
      const note = getStudentNote(cls, state.currentDate, s.id);
      rows.push([idx + 1, s.code || "", s.name, STATUS_LABELS[st], note]);
    });

    const csv = "\uFEFF" + rows
      .map((r) => r.map((v) => `"${String(v).replaceAll('"', '""')}"`).join(","))
      .join("\r\n");

    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `diemdanh_${cls.name.replace(/\s+/g, "_")}_${state.currentDate}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast("Đã tải xuống file CSV!");
  });

  // Register Service Worker for offline PWA install on Tab S9
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./sw.js").catch(() => {});
    });
  }

  renderAll();
})();
