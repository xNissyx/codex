const chartCanvas = document.getElementById("chartCanvas");
const legendEl = document.querySelector(".legend");
const resetButton = document.getElementById("resetButton");
const summaryEl = document.getElementById("stackSummary");

const initialStacks = [
  {
    id: "stack-1",
    name: "青組",
    segments: [
      { id: "segment-1", label: "資料作成", value: 1500, color: "#277DA1" },
      { id: "segment-2", label: "レビュー", value: 720, color: "#F9844A" },
      { id: "segment-3", label: "デプロイ準備", value: 960, color: "#43AA8B" }
    ]
  },
  {
    id: "stack-2",
    name: "赤組",
    segments: [
      { id: "segment-4", label: "仕様確認", value: 1800, color: "#577590" },
      { id: "segment-5", label: "顧客対応", value: 540, color: "#90BE6D" },
      { id: "segment-6", label: "データ入力", value: 660, color: "#F9C74F" }
    ]
  },
  {
    id: "stack-3",
    name: "黄組",
    segments: [
      { id: "segment-7", label: "リサーチ", value: 1320, color: "#4D908E" },
      { id: "segment-8", label: "ドキュメント更新", value: 780, color: "#F72585" },
      { id: "segment-9", label: "テスト実行", value: 1020, color: "#4361EE" }
    ]
  },
  {
    id: "stack-4",
    name: "未割り当て",
    segments: []
  }
];

let stacks = cloneStacks(initialStacks);
let chart;

function cloneStacks(source) {
  return source.map((stack) => ({
    id: stack.id,
    name: stack.name,
    segments: stack.segments.map((segment) => ({ ...segment }))
  }));
}

const numberFormatter = new Intl.NumberFormat("ja-JP");

function formatSeconds(value) {
  const safeValue = Math.max(0, Math.round(value));
  return `${numberFormatter.format(safeValue)} 秒`;
}

function calculateMaxTotal() {
  return stacks.reduce((max, stack) => {
    const total = stack.segments.reduce((sum, segment) => sum + segment.value, 0);
    return Math.max(max, total);
  }, 0);
}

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

function buildDatasets(labels) {
  const datasets = [];

  stacks.forEach((stack, stackIndex) => {
    stack.segments.forEach((segment, segmentIndex) => {
      const data = labels.map(() => 0);
      data[stackIndex] = segment.value;

      datasets.push({
        label: segment.label,
        segmentLabel: segment.label,
        segmentId: segment.id,
        ownerStackId: stack.id,
        data,
        backgroundColor: segment.color,
        borderRadius: 12,
        borderSkipped: false,
        stack: "time",
        order: stackIndex * 100 + (stack.segments.length - segmentIndex)
      });
    });
  });

  return datasets;
}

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

  let targetIndex =
    typeof insertIndex === "number" ? insertIndex : targetStack.segments.length;

  if (fromStackId === toStackId && segmentIndex < targetIndex) {
    targetIndex -= 1;
  }

  targetIndex = Math.max(0, Math.min(targetStack.segments.length, targetIndex));

  targetStack.segments.splice(targetIndex, 0, segment);
}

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
    totalEl.textContent = `合計：${formatSeconds(total)}`;

    item.append(nameEl, totalEl);
    summaryEl.appendChild(item);
  });
}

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

    ctx.save();
    ctx.fillStyle = "rgba(71, 162, 255, 0.12)";
    ctx.fillRect(
      highlightLeft,
      chartArea.top,
      columnWidth,
      chartArea.bottom - chartArea.top
    );

    const stack = stacks[dragState.targetIndex];
    const yScale = scales.y;
    if (stack && yScale && typeof dragState.insertIndex === "number") {
      let cumulative = 0;
      for (let i = 0; i < Math.min(dragState.insertIndex, stack.segments.length); i += 1) {
        const value = stack.segments[i]?.value ?? 0;
        cumulative += Math.max(0, value);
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
      ctx.lineTo(highlightLeft + columnWidth - 6, y);
      ctx.stroke();
    }

    ctx.restore();
  }
};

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
  let value = yScale.getValueForPixel(pixel);

  if (value == null || Number.isNaN(value)) {
    return stack.segments.length;
  }

  value = Math.max(0, value);

  const total = stack.segments.reduce(
    (sum, segment) => sum + Math.max(0, segment.value),
    0
  );

  if (total > 0) {
    value = Math.min(value, total);
  } else {
    value = 0;
  }

  let cumulative = 0;
  for (let i = 0; i < stack.segments.length; i += 1) {
    const segmentValue = Math.max(0, stack.segments[i].value);
    const start = cumulative;
    cumulative += segmentValue;

    if (segmentValue === 0) {
      if (value <= cumulative) {
        return i + 1;
      }
      continue;
    }

    const midpoint = start + segmentValue / 2;
    if (value < midpoint) {
      return i;
    }
    if (value <= cumulative) {
      return i + 1;
    }
  }

  return stack.segments.length;
}

function handlePointerDown(event) {
  if (!chart) {
    return;
  }

  const elements = chart.getElementsAtEventForMode(
    event,
    "nearest",
    { intersect: true },
    true
  );

  if (!elements.length) {
    return;
  }

  const element = elements[0];
  const datasetIndex = element.datasetIndex;
  const dataIndex = element.index;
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
  const rawInsertIndex =
    targetIndex != null ? getTargetInsertIndex(event, targetIndex) : null;
  const insertIndex =
    typeof rawInsertIndex === "number" && Number.isFinite(rawInsertIndex)
      ? rawInsertIndex
      : null;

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

  const targetIndex =
    dragState.targetIndex != null
      ? dragState.targetIndex
      : getTargetStackIndex(event);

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

  const targetInsertIndex =
    typeof presetInsertIndex === "number"
      ? presetInsertIndex
      : getTargetInsertIndex(event, targetIndex);

  const fromStackId = stacks[fromIndex].id;
  const toStackId = stacks[targetIndex].id;

  moveSegment({
    fromStackId,
    toStackId,
    segmentId,
    insertIndex: targetInsertIndex
  });
  syncChart(false);
}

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

function reset() {
  stacks = cloneStacks(initialStacks);
  syncChart();
}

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
            text: "組名"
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
            text: "時間（秒）"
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

initialiseChart();
