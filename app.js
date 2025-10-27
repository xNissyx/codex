const chartCanvas = document.getElementById("chartCanvas");
const legendEl = document.querySelector(".legend");
const resetButton = document.getElementById("resetButton");
const summaryEl = document.getElementById("stackSummary");
const uploadInput = document.getElementById("uploadInput");
const downloadButton = document.getElementById("downloadButton");

let initialStacks = [
  {
    id: "stack-1",
    name: "\u9752\u7d44",
    segments: [
      { id: "segment-1", label: "\u8cc7\u6599\u4f5c\u6210", value: 1500, color: "#277DA1" },
      { id: "segment-2", label: "\u30ec\u30d3\u30e5\u30fc", value: 720, color: "#F9844A" },
      { id: "segment-3", label: "\u30c7\u30d7\u30ed\u30a4\u6e96\u5099", value: 960, color: "#43AA8B" }
    ]
  },
  {
    id: "stack-2",
    name: "\u8d64\u7d44",
    segments: [
      { id: "segment-4", label: "\u4ed5\u69d8\u78ba\u8a8d", value: 1800, color: "#577590" },
      { id: "segment-5", label: "\u9867\u5ba2\u5bfe\u5fdc", value: 540, color: "#90BE6D" },
      { id: "segment-6", label: "\u30c7\u30fc\u30bf\u5165\u529b", value: 660, color: "#F9C74F" }
    ]
  },
  {
    id: "stack-3",
    name: "\u9ec4\u7d44",
    segments: [
      { id: "segment-7", label: "\u30ea\u30b5\u30fc\u30c1", value: 1320, color: "#4D908E" },
      { id: "segment-8", label: "\u30c9\u30ad\u30e5\u30e1\u30f3\u30c8\u66f4\u65b0", value: 780, color: "#F72585" },
      { id: "segment-9", label: "\u30c6\u30b9\u30c8\u5b9f\u884c", value: 1020, color: "#4361EE" }
    ]
  },
  {
    id: "stack-4",
    name: "\u672a\u5272\u308a\u5f53\u3066",
    segments: []
  }
];

const colorPalette = [
  "#277DA1",
  "#577590",
  "#4D908E",
  "#43AA8B",
  "#90BE6D",
  "#F9C74F",
  "#F9844A",
  "#F8961E",
  "#F3722C",
  "#F94144",
  "#9D4EDD",
  "#4895EF"
];

const labelColorMap = new Map();
let paletteIndex = 0;

let idSeed = Date.now();

// グローバルな連番から一意なIDを生成する
function uniqueId(prefix) {
  idSeed += 1;
  return `${prefix}-${idSeed.toString(36)}`;
}

// ラベルと色の対応をリセットする
function resetColorAssignments() {
  labelColorMap.clear();
  paletteIndex = 0;
}

// 要素名に対応する色を取得（未割り当てなら新規割り当て）
function assignColorForElement(name) {
  const key =
    (name ?? "").toString().trim() || "\u672a\u5206\u985e";

  if (!labelColorMap.has(key)) {
    const color = colorPalette[paletteIndex % colorPalette.length];
    labelColorMap.set(key, color);
    paletteIndex += 1;
  }

  return labelColorMap.get(key);
}

// 既存のスタックデータから色の割り当てを学習する
function primeColorAssignments(stacksSource) {
  stacksSource.forEach((stack) => {
    stack.segments.forEach((segment) => {
      const key =
        (segment.elementName ?? segment.label ?? "").toString().trim() ||
        "\u672a\u5206\u985e";
      if (segment.color) {
        if (!labelColorMap.has(key)) {
          labelColorMap.set(key, segment.color);
        }
      } else {
        segment.color = assignColorForElement(key);
      }
    });
  });
}

let stacks = cloneStacks(initialStacks);
let chart;

primeColorAssignments(initialStacks);

// スタックの配列をディープコピーする
function cloneStacks(source) {
  return source.map((stack) => ({
    id: stack.id,
    name: stack.name,
    segments: stack.segments.map((segment) => ({ ...segment }))
  }));
}

const numberFormatter = new Intl.NumberFormat("ja-JP");

// 秒数を表示用の文字列に変換する
function formatSeconds(value) {
  const safeValue = Math.max(0, Math.round(value));
  return `${numberFormatter.format(safeValue)} \u79d2`;
}

// スタックの合計時間の最大値を計算する
function calculateMaxTotal() {
  return stacks.reduce((max, stack) => {
    const total = stack.segments.reduce((sum, segment) => sum + segment.value, 0);
    return Math.max(max, total);
  }, 0);
}

// グラフの目盛り幅を最大値から算出する
function computeTickStep(maxValue, targetTickCount = 6) {
  if (maxValue <= 0) {
    return 1;
  }
  const rawStep = maxValue / targetTickCount;
  const magnitude = 10 ** Math.floor(Math.log10(rawStep));
  const normalized = rawStep / magnitude;

  let stepFactor;
  if (normalized <= 1) {
    stepFactor = 1;
  } else if (normalized <= 2) {
    stepFactor = 2;
  } else if (normalized <= 5) {
    stepFactor = 5;
  } else {
    stepFactor = 10;
  }

  return stepFactor * magnitude;
}

// Excelセルの値を扱いやすい文字列へ正規化する
function normaliseCellValue(value) {
  if (value == null) {
    return "";
  }

  if (typeof value === "string") {
    return value.trim();
  }

  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      return "";
    }
    return value.toString();
  }

  return String(value).trim();
}

// 見出し文字列を比較用に整形する
function normaliseHeader(value) {
  return normaliseCellValue(value).replace(/\s+/g, "").toLowerCase();
}

// 数値として扱えるデータのみを抽出する
function coerceToNumber(value) {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null;
  }

  const text = normaliseCellValue(value).replace(/[^\d.+-]/g, "");
  if (!text) {
    return null;
  }

  const parsed = Number(text);
  return Number.isFinite(parsed) ? parsed : null;
}

// 候補の名前に一致する列インデックスを探す
function findColumnIndex(headers, candidates) {
  const normalisedCandidates = candidates.map((candidate) =>
    normaliseHeader(candidate)
  );

  return headers.findIndex((header) => {
    const normalisedHeader = normaliseHeader(header);
    return normalisedCandidates.includes(normalisedHeader);
  });
}

// Excelの行データを内部のスタック構造に変換する
function buildStacksFromRows(rows) {
  if (!Array.isArray(rows) || rows.length < 2) {
    return [];
  }

  const headers = rows[0].map((cell) => normaliseCellValue(cell));
  const processIndex = findColumnIndex(headers, ["\u5de5\u7a0b", "\u5de5\u7a0b\u540d", "\u30d7\u30ed\u30bb\u30b9"]);
  const positionIndex = findColumnIndex(headers, ["\u4f5c\u696d\u4f4d\u7f6e", "\u4f4d\u7f6e", "\u30ed\u30b1\u30fc\u30b7\u30e7\u30f3"]);
  const taskIndex = findColumnIndex(headers, ["\u8981\u7d20\u4f5c\u696d", "\u4f5c\u696d\u540d", "\u8981\u7d20"]);
  const timeIndex = findColumnIndex(headers, ["\u6642\u9593", "\u79d2", "\u6240\u8981\u6642\u9593"]);

  if (taskIndex === -1 || timeIndex === -1) {
    return [];
  }

  const stackMap = new Map();

  for (let i = 1; i < rows.length; i += 1) {
    const row = rows[i];
    if (!row) {
      continue;
    }

    const taskName = normaliseCellValue(row[taskIndex]);
    if (!taskName) {
      continue;
    }

    const timeValue = coerceToNumber(row[timeIndex]);
    if (timeValue == null) {
      continue;
    }

    const processName =
      processIndex !== -1 ? normaliseCellValue(row[processIndex]) : "";
    const positionName =
      positionIndex !== -1 ? normaliseCellValue(row[positionIndex]) : "";

    const stackName = processName || "\u672a\u5206\u985e";
    const segmentLabel = positionName
      ? `${taskName}\uFF08${positionName}\uFF09`
      : taskName;

    const segment = {
      id: uniqueId("segment"),
      label: segmentLabel,
      elementName: taskName,
      position: positionName,
      value: timeValue,
      color: assignColorForElement(taskName)
    };

    if (!stackMap.has(stackName)) {
      const newStack = {
        id: uniqueId("stack"),
        name: stackName,
        segments: []
      };
      stackMap.set(stackName, newStack);
    }

    const targetStack = stackMap.get(stackName);
    targetStack.segments.push(segment);
  }

  return Array.from(stackMap.values());
}

// Chart.jsに渡すデータセットを組み立てる
function buildDatasets(labels) {
  const datasets = [];

  stacks.forEach((stack, stackIndex) => {
    stack.segments.forEach((segment, segmentIndex) => {
      const datasetData = labels.map(() => 0);
      datasetData[stackIndex] = segment.value;

      const baseLabel = segment.elementName ?? segment.label;
      const backgroundColor = segment.color ?? assignColorForElement(baseLabel);
      segment.color = backgroundColor;

      const datasetOrder =
        stackIndex * 100 + (stack.segments.length - segmentIndex);

      datasets.push({
        label: segment.label,
        segmentLabel: segment.label,
        segmentId: segment.id,
        ownerStackId: stack.id,
        data: datasetData,
        backgroundColor,
        borderRadius: 12,
        borderSkipped: false,
        stack: "time",
        order: datasetOrder
      });
    });
  });

  return datasets;
}

// セグメントを指定されたスタックへ移動する
function moveSegment({ fromStackId, toStackId, segmentId, insertIndex }) {
  if (!fromStackId || !toStackId) {
    return;
  }

  const fromIndex = stacks.findIndex((stack) => stack.id === fromStackId);
  const toIndex = stacks.findIndex((stack) => stack.id === toStackId);

  if (fromIndex === -1 || toIndex === -1) {
    return;
  }

  const fromStack = stacks[fromIndex];
  const segmentIndex = fromStack.segments.findIndex(
    (segment) => segment.id === segmentId
  );

  if (segmentIndex === -1) {
    return;
  }

  const [segment] = fromStack.segments.splice(segmentIndex, 1);
  const targetStack = stacks[toIndex];

  // 挿入位置が指定されていなければ末尾に追加する
  let desiredIndex =
    typeof insertIndex === "number" ? insertIndex : targetStack.segments.length;

  // 同じスタック内で下方向へ移動する場合は、抜き取り後の位置を補正する
  const movedWithinSameStack = fromStackId === toStackId;
  const removedBeforeInsert = segmentIndex < desiredIndex;
  if (movedWithinSameStack && removedBeforeInsert) {
    desiredIndex -= 1;
  }

  const clampedIndex = Math.max(
    0,
    Math.min(targetStack.segments.length, desiredIndex)
  );

  targetStack.segments.splice(clampedIndex, 0, segment);
}

// 凡例要素を最新の状態に描画する
function renderLegend() {
  const legendEntries = new Map();
  stacks.forEach((stack) => {
    stack.segments.forEach((segment) => {
      if (!legendEntries.has(segment.label)) {
        legendEntries.set(segment.label, segment.color);
      }
    });
  });

  legendEl.innerHTML = "";

  legendEntries.forEach((color, label) => {
    const item = document.createElement("span");
    item.className = "legend__item";

    const swatch = document.createElement("span");
    swatch.className = "legend__swatch";
    swatch.style.background = color;

    const text = document.createElement("span");
    text.textContent = label;

    item.append(swatch, text);
    legendEl.appendChild(item);
  });
}

// スタックごとの合計時間をカード状に表示する
function renderSummaries() {
  summaryEl.innerHTML = "";
  stacks.forEach((stack) => {
    const total = stack.segments.reduce((sum, segment) => sum + segment.value, 0);
    const item = document.createElement("article");
    item.className = "stack-summary__item";

    const nameEl = document.createElement("span");
    nameEl.className = "stack-summary__name";
    nameEl.textContent = stack.name;

    const totalEl = document.createElement("span");
    totalEl.className = "stack-summary__total";
    totalEl.textContent = `\u5408\u8a08\u6642\u9593: ${formatSeconds(total)}`;

    item.append(nameEl, totalEl);
    summaryEl.appendChild(item);
  });
}

// ドラッグ中の状態を保持するための作業用オブジェクト
const dragState = {
  active: false,
  datasetIndex: null,
  fromIndex: null,
  segmentId: null,
  pointerId: null,
  targetIndex: null,
  insertIndex: null
};

const dragHighlightPlugin = {
  id: "dragHighlight",
  afterDraw(chartInstance) {
    if (!dragState.active || dragState.targetIndex == null) {
      return;
    }

    const { ctx, chartArea, scales } = chartInstance;
    const labelsCount = chartInstance.data.labels.length;

    if (!labelsCount) {
      return;
    }

    const columnWidth = chartArea.width / labelsCount;
    const highlightLeft = chartArea.left + columnWidth * dragState.targetIndex;
    const highlightWidth = columnWidth;

    ctx.save();
    ctx.fillStyle = "rgba(71, 162, 255, 0.12)";
    ctx.fillRect(
      highlightLeft,
      chartArea.top,
      highlightWidth,
      chartArea.bottom - chartArea.top
    );

    const stack = stacks[dragState.targetIndex];
    const yScale = scales.y;
    if (stack && yScale && typeof dragState.insertIndex === "number") {
      // 挿入予定位置の累積値を計算し、水平ガイドラインを描画する
      let cumulative = 0;
      const loopCount = Math.min(
        dragState.insertIndex,
        stack.segments.length
      );
      for (let i = 0; i < loopCount; i += 1) {
        const previousSegment = stack.segments[i];
        const previousValue = previousSegment?.value ?? 0;
        cumulative += Math.max(0, previousValue);
      }

      let y = yScale.getPixelForValue(cumulative);
      if (!Number.isFinite(y)) {
        y = chartArea.bottom;
      }
      y = Math.max(chartArea.top + 2, Math.min(chartArea.bottom - 2, y));

      ctx.strokeStyle = "rgba(26, 115, 232, 0.9)";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(highlightLeft + 6, y);
      ctx.lineTo(highlightLeft + highlightWidth - 6, y);
      ctx.stroke();
    }

    ctx.restore();
  }
};

// 棒グラフ内にラベルと時間を描画するカスタムプラグイン
const segmentLabelsPlugin = {
  id: "segmentLabels",
  afterDatasetsDraw(chartInstance) {
    const { ctx } = chartInstance;
    ctx.save();

    const metas = chartInstance.getSortedVisibleDatasetMetas();
    metas.forEach((meta) => {
      const dataset = chartInstance.data.datasets[meta.index];
      meta.data.forEach((element, index) => {
        const value = dataset.data[index];
        if (!value) {
          return;
        }

        const { x, y, base } = element.getProps(["x", "y", "base"], true);
        const height = base - y;

        ctx.textAlign = "center";
        ctx.fillStyle = "rgba(255, 255, 255, 0.94)";

        if (height < 28) {
          ctx.font = "600 11px 'Noto Sans JP', sans-serif";
          ctx.textBaseline = "middle";
          ctx.fillText(formatSeconds(value), x, y + height / 2);
          return;
        }

        ctx.font = "700 12px 'Noto Sans JP', sans-serif";
        ctx.textBaseline = "middle";
        ctx.fillText(dataset.segmentLabel, x, y + height / 2 - 10);

        ctx.font = "500 11px 'Noto Sans JP', sans-serif";
        ctx.fillText(formatSeconds(value), x, y + height / 2 + 10);
      });
    });

    ctx.restore();
  }
};

function getTargetStackIndex(event) {
  if (!chart) {
    return null;
  }

  // X座標からスタック列のインデックスを逆算する
  const xScale = chart.scales.x;
  if (!xScale) {
    return null;
  }

  const pixel = event.offsetX;
  let value = xScale.getValueForPixel(pixel);

  if (value == null || Number.isNaN(value)) {
    return null;
  }

  if (typeof value === "string") {
    value = chart.data.labels.indexOf(value);
  }

  const index = Math.round(value);
  if (index < 0 || index >= stacks.length) {
    return null;
  }

  return index;
}

// Y座標からスタック内の挿入位置（インデックス）を推定する
function getTargetInsertIndex(event, stackIndex) {
  if (!chart || stackIndex == null || stackIndex < 0 || stackIndex >= stacks.length) {
    return null;
  }

  const stack = stacks[stackIndex];
  const yScale = chart.scales.y;

  if (!stack || !yScale) {
    return stack?.segments.length ?? 0;
  }

  const pixel = event.offsetY;
  let targetValue = yScale.getValueForPixel(pixel);

  if (targetValue == null || Number.isNaN(targetValue)) {
    return stack.segments.length;
  }

  targetValue = Math.max(0, targetValue);

  const totalValue = stack.segments.reduce((sum, segment) => {
    const safeValue = Math.max(0, segment.value);
    return sum + safeValue;
  }, 0);

  if (totalValue > 0) {
    targetValue = Math.min(targetValue, totalValue);
  } else {
    targetValue = 0;
  }

  let cumulative = 0;
  for (let i = 0; i < stack.segments.length; i += 1) {
    const segmentValue = Math.max(0, stack.segments[i].value);
    const start = cumulative;
    cumulative += segmentValue;

    if (segmentValue === 0) {
      if (targetValue <= cumulative) {
        return i + 1;
      }
      continue;
    }

    const midpoint = start + segmentValue / 2;
    if (targetValue < midpoint) {
      return i;
    }
    if (targetValue <= cumulative) {
      return i + 1;
    }
  }

  return stack.segments.length;
}

function handlePointerDown(event) {
  if (!chart) {
    return;
  }

  // クリック位置から最寄りのバー要素を取得する
  const elements = chart.getElementsAtEventForMode(
    event,
    "nearest",
    { intersect: true },
    true
  );

  if (!elements.length) {
    return;
  }

  const nearestElement = elements[0];
  const datasetIndex = nearestElement.datasetIndex;
  const dataIndex = nearestElement.index;
  const dataset = chart.data.datasets[datasetIndex];

  if (!dataset || !dataset.data || dataset.data[dataIndex] <= 0) {
    return;
  }

  const originStack = stacks[dataIndex];
  if (!originStack) {
    return;
  }

  const originSegmentIndex = originStack.segments.findIndex(
    (segment) => segment.id === dataset.segmentId
  );

  if (originSegmentIndex === -1) {
    return;
  }

  // 現在のカーソル位置から暫定的な挿入位置を計算する
  const initialInsertIndex = getTargetInsertIndex(event, dataIndex);

  dragState.active = true;
  dragState.datasetIndex = datasetIndex;
  dragState.fromIndex = dataIndex;
  dragState.segmentId = dataset.segmentId;
  dragState.pointerId = event.pointerId;
  dragState.targetIndex = dataIndex;
  dragState.insertIndex =
    typeof initialInsertIndex === "number"
      ? initialInsertIndex
      : originSegmentIndex + 1;

  chartCanvas.setPointerCapture(event.pointerId);
  chartCanvas.classList.add("is-dragging");

  chart.update("none");
}

function handlePointerMove(event) {
  if (!dragState.active) {
    return;
  }

  const targetIndex = getTargetStackIndex(event);
  const calculatedInsertIndex =
    targetIndex != null ? getTargetInsertIndex(event, targetIndex) : null;
  const insertIndex =
    typeof calculatedInsertIndex === "number" && Number.isFinite(calculatedInsertIndex)
      ? calculatedInsertIndex
      : null;

  // 挿入先の列または位置に変化があれば描画を更新する
  if (
    targetIndex !== dragState.targetIndex ||
    insertIndex !== dragState.insertIndex
  ) {
    dragState.targetIndex = targetIndex;
    dragState.insertIndex = insertIndex;
    chart.update("none");
  }
}

function handlePointerUp(event) {
  if (!dragState.active) {
    return;
  }

  const fallbackTargetIndex = getTargetStackIndex(event);
  const targetIndex =
    dragState.targetIndex != null ? dragState.targetIndex : fallbackTargetIndex;

  const { fromIndex, segmentId, pointerId } = dragState;
  const presetInsertIndex = dragState.insertIndex;
  dragState.active = false;
  dragState.datasetIndex = null;
  dragState.targetIndex = null;
  dragState.segmentId = null;
  dragState.pointerId = null;
  dragState.fromIndex = null;
  dragState.insertIndex = null;

  try {
    chartCanvas.releasePointerCapture(pointerId);
  } catch (error) {
    // ignore release errors
  }

  chartCanvas.classList.remove("is-dragging");

  if (
    targetIndex == null ||
    targetIndex < 0 ||
    targetIndex >= stacks.length ||
    fromIndex == null
  ) {
    chart.update();
    return;
  }

  const fallbackInsertIndex = getTargetInsertIndex(event, targetIndex);
  const targetInsertIndex =
    typeof presetInsertIndex === "number"
      ? presetInsertIndex
      : fallbackInsertIndex;

  const fromStackId = stacks[fromIndex].id;
  const toStackId = stacks[targetIndex].id;

  // 計算した位置へセグメントを移動させ、再描画する
  moveSegment({
    fromStackId,
    toStackId,
    segmentId,
    insertIndex: targetInsertIndex
  });
  syncChart(false);
}

// ポインタ操作が中断された場合の後始末
function handlePointerCancel(event) {
  if (!dragState.active) {
    return;
  }

  try {
    chartCanvas.releasePointerCapture(event.pointerId);
  } catch (error) {
    // ignore release errors
  }

  dragState.active = false;
  dragState.datasetIndex = null;
  dragState.targetIndex = null;
  dragState.segmentId = null;
  dragState.pointerId = null;
  dragState.fromIndex = null;
  dragState.insertIndex = null;
  chartCanvas.classList.remove("is-dragging");
  chart.update();
}

// 内部データとChart.jsの表示を同期させる
function syncChart(animate = true) {
  const labels = stacks.map((stack) => stack.name);
  const datasets = buildDatasets(labels);
  const maxTotal = calculateMaxTotal();
  const stepSize = computeTickStep(maxTotal);

  chart.data.labels = labels;
  chart.data.datasets = datasets;

  const yScale = chart.options.scales.y;
  yScale.suggestedMax = maxTotal ? maxTotal * 1.1 : undefined;
  yScale.ticks.stepSize = stepSize;
  yScale.ticks.callback = (value) => formatSeconds(value);

  chart.update(animate ? undefined : "none");
  renderSummaries();
  renderLegend();
}

// 初期状態に戻す（色割り当ても初期化）
function reset() {
  resetColorAssignments();
  primeColorAssignments(initialStacks);
  stacks = cloneStacks(initialStacks);
  syncChart();
}

async function handleFileUpload(event) {
  const file = event.target.files?.[0];

  if (!file) {
    return;
  }

  if (typeof XLSX === "undefined") {
    console.error("XLSX library is not available.");
    event.target.value = "";
    return;
  }

  try {
    // ファイルを読み込み、最初のワークシートを取得する
    const fileBuffer = await file.arrayBuffer();
    const workbook = XLSX.read(fileBuffer, { type: "array" });
    if (!workbook.SheetNames.length) {
      console.warn("Uploaded workbook does not contain any sheets.");
      return;
    }

    const firstSheetName = workbook.SheetNames[0];
    const activeSheet = workbook.Sheets[firstSheetName];
    const rows = XLSX.utils.sheet_to_json(activeSheet, { header: 1, defval: "" });

    resetColorAssignments();
    const parsedStacks = buildStacksFromRows(rows);

    if (!parsedStacks.length) {
      console.warn("No valid task rows were found in the uploaded sheet.");
      return;
    }

    // 読み込んだデータを初期状態として保持し、表示を更新する
    primeColorAssignments(parsedStacks);
    initialStacks = cloneStacks(parsedStacks);
    stacks = cloneStacks(parsedStacks);
    syncChart();
  } catch (error) {
    console.error("Failed to import Excel file.", error);
  } finally {
    event.target.value = "";
  }
}

function handleDownload() {
  if (typeof XLSX === "undefined") {
    console.error("XLSX library is not available.");
    return;
  }

  const headerRow = [
    "\u5de5\u7a0b",
    "\u4f5c\u696d\u4f4d\u7f6e",
    "\u8981\u7d20\u4f5c\u696d",
    "\u6642\u9593"
  ];
  const worksheetRows = [headerRow];

  stacks.forEach((stack) => {
    const processName = stack.name ?? "";
    stack.segments.forEach((segment) => {
      worksheetRows.push([
        processName,
        segment.position ?? "",
        segment.elementName ?? segment.label ?? "",
        Number.isFinite(segment.value) ? segment.value : 0
      ]);
    });
  });

  const worksheet = XLSX.utils.aoa_to_sheet(worksheetRows);
  // ダウンロード用のワークブックを生成して書き出す
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, "Stacks");

  const workbookBuffer = XLSX.write(workbook, { bookType: "xlsx", type: "array" });
  const blob = new Blob([workbookBuffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
  });

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  const timestamp = new Date().toISOString().slice(0, 10);
  link.download = `stack-data-${timestamp}.xlsx`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1000);
}

// Chart.jsのインスタンスを初期化する
function initialiseChart() {
  const labels = stacks.map((stack) => stack.name);
  const datasets = buildDatasets(labels);
  const maxTotal = calculateMaxTotal();
  const stepSize = computeTickStep(maxTotal);

  chart = new Chart(chartCanvas, {
    type: "bar",
    data: {
      labels,
      datasets
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: {
        mode: "nearest",
        intersect: true
      },
      plugins: {
        legend: {
          display: false
        },
        tooltip: {
          callbacks: {
            title(tooltipItems) {
              if (!tooltipItems.length) {
                return "";
              }
              const index = tooltipItems[0].dataIndex;
              return stacks[index]?.name ?? "";
            },
            label(context) {
              const dataset = chart.data.datasets[context.datasetIndex];
              const value = context.raw;
              return `${dataset.segmentLabel}: ${formatSeconds(value)}`;
            }
          }
        }
      },
      scales: {
        x: {
          stacked: true,
          title: {
            display: true,
            text: "\u7d44\u540d"
          },
          grid: {
            display: false
          }
        },
        y: {
          stacked: true,
          beginAtZero: true,
          title: {
            display: true,
            text: "\u6642\u9593\uFF08\u79D2\uFF09"
          },
          ticks: {
            stepSize,
            callback: (value) => formatSeconds(value)
          }
        }
      },
      datasets: {
        bar: {
          borderWidth: 0
        }
      }
    },
    plugins: [dragHighlightPlugin, segmentLabelsPlugin]
  });

  renderSummaries();
  renderLegend();
}

chartCanvas.addEventListener("pointerdown", handlePointerDown);
chartCanvas.addEventListener("pointermove", handlePointerMove);
chartCanvas.addEventListener("pointerup", handlePointerUp);
chartCanvas.addEventListener("pointerleave", handlePointerCancel);
chartCanvas.addEventListener("pointercancel", handlePointerCancel);

resetButton.addEventListener("click", reset);

if (uploadInput) {
  uploadInput.addEventListener("change", handleFileUpload);
}

if (downloadButton) {
  downloadButton.addEventListener("click", handleDownload);
}

initialiseChart();





