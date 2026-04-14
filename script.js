const API_ROOT = "https://api.frankfurter.dev/v2";
const BASE_CURRENCY = "USD";
const QUOTE_CURRENCY = "KRW";
const PROVIDER = "ECB";
const CACHE_KEY = "usd-krw-dashboard-cache-v1";
const REFRESH_INTERVAL_MS = 60 * 60 * 1000;

const elements = {
  refreshButton: document.querySelector("#refreshButton"),
  chartSummary: document.querySelector("#chartSummary"),
  chart: document.querySelector("#rateChart"),
  latestRate: document.querySelector("#latestRate"),
  latestMeta: document.querySelector("#latestMeta"),
  lastUpdated: document.querySelector("#lastUpdated"),
  refreshMeta: document.querySelector("#refreshMeta"),
  averageRate: document.querySelector("#averageRate"),
  averagePeriod: document.querySelector("#averagePeriod"),
  differenceText: document.querySelector("#differenceText"),
  statusMessage: document.querySelector("#statusMessage"),
};

const numberFormatter = new Intl.NumberFormat("ko-KR", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const shortDateFormatter = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul",
  month: "numeric",
  day: "numeric",
});

const dateFormatter = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul",
  year: "numeric",
  month: "long",
  day: "numeric",
});

const dateTimeFormatter = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul",
  year: "numeric",
  month: "long",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

let refreshTimer = null;

function isoDateToUtc(dateString) {
  return new Date(`${dateString}T00:00:00Z`);
}

function toIsoDate(date) {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function shiftDate(dateString, { years = 0, days = 0 } = {}) {
  const date = isoDateToUtc(dateString);
  date.setUTCFullYear(date.getUTCFullYear() + years);
  date.setUTCDate(date.getUTCDate() + days);
  return toIsoDate(date);
}

function formatRate(rate) {
  return `${numberFormatter.format(rate)} KRW`;
}

function formatDate(dateString) {
  return dateFormatter.format(isoDateToUtc(dateString));
}

function formatShortDate(dateString) {
  return shortDateFormatter.format(isoDateToUtc(dateString));
}

function formatDateTime(timestamp) {
  return dateTimeFormatter.format(new Date(timestamp));
}

function setStatus(message, tone = "neutral") {
  elements.statusMessage.textContent = message;
  if (tone === "neutral") {
    elements.statusMessage.removeAttribute("data-tone");
    return;
  }

  elements.statusMessage.dataset.tone = tone;
}

function getCache() {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (error) {
    console.error("캐시를 읽지 못했습니다.", error);
    return null;
  }
}

function setCache(payload) {
  localStorage.setItem(CACHE_KEY, JSON.stringify(payload));
}

function isRefreshAllowed(timestamp) {
  if (!timestamp) {
    return true;
  }

  return Date.now() - timestamp >= REFRESH_INTERVAL_MS;
}

function updateRefreshMeta(timestamp) {
  if (!timestamp) {
    elements.lastUpdated.textContent = "-";
    elements.refreshMeta.textContent = "첫 조회 후 1시간 단위로 다시 갱신할 수 있습니다.";
    elements.refreshButton.textContent = "갱신";
    elements.refreshButton.dataset.cooldown = "false";
    return;
  }

  elements.lastUpdated.textContent = formatDateTime(timestamp);

  if (isRefreshAllowed(timestamp)) {
    elements.refreshMeta.textContent = "지금 갱신할 수 있습니다.";
    elements.refreshButton.textContent = "갱신";
    elements.refreshButton.dataset.cooldown = "false";
    return;
  }

  const remainingMs = REFRESH_INTERVAL_MS - (Date.now() - timestamp);
  const remainingMinutes = Math.max(1, Math.ceil(remainingMs / 60000));
  elements.refreshMeta.textContent = `${remainingMinutes}분 후 다시 갱신할 수 있습니다.`;
  elements.refreshButton.textContent = "갱신 대기";
  elements.refreshButton.dataset.cooldown = "true";
}

async function fetchJson(url) {
  const response = await fetch(url, {
    headers: {
      Accept: "application/json",
    },
  });

  if (!response.ok) {
    throw new Error(`환율 데이터를 불러오지 못했습니다. (${response.status})`);
  }

  return response.json();
}

function buildApiUrl(path, params = {}) {
  const url = new URL(`${API_ROOT}${path}`);
  Object.entries(params).forEach(([key, value]) => {
    if (value) {
      url.searchParams.set(key, value);
    }
  });
  return url.toString();
}

function summarizeDifference(latestRate, averageRate) {
  const difference = latestRate - averageRate;
  const absolute = Math.abs(difference);
  const relation = difference >= 0 ? "높습니다" : "낮습니다";
  return `최신 환율은 3년 평균보다 <strong>${numberFormatter.format(
    absolute,
  )} KRW</strong> ${relation}.`;
}

function computeAverage(items) {
  if (!items.length) {
    return 0;
  }

  const total = items.reduce((sum, item) => sum + item.rate, 0);
  return total / items.length;
}

function renderDashboard(payload) {
  const { latest, threeYearAverage, history, fetchedAt } = payload;
  const recentPoints = history.slice(-7);
  const averageStart = history[0]?.date ?? latest.date;
  const latestRate = latest.rate;

  elements.latestRate.textContent = formatRate(latestRate);
  elements.latestMeta.textContent = `환율 기준일 ${formatDate(latest.date)}`;
  elements.averageRate.textContent = formatRate(threeYearAverage);
  elements.averagePeriod.textContent = `${formatDate(averageStart)}부터 ${formatDate(
    latest.date,
  )}까지 집계`;
  elements.differenceText.innerHTML = summarizeDifference(latestRate, threeYearAverage);
  elements.chartSummary.textContent = `최신 기준일 ${formatDate(
    latest.date,
  )} · 최근 7개 발표 데이터를 표시합니다.`;

  updateRefreshMeta(fetchedAt);
  renderChart(recentPoints, threeYearAverage);
}

function renderEmptyChart(message) {
  const svg = elements.chart;
  svg.innerHTML = "";

  const text = document.createElementNS("http://www.w3.org/2000/svg", "text");
  text.setAttribute("x", "50%");
  text.setAttribute("y", "50%");
  text.setAttribute("text-anchor", "middle");
  text.setAttribute("class", "chart-empty");
  text.textContent = message;

  svg.appendChild(text);
}

function renderChart(points, averageRate) {
  const svg = elements.chart;
  svg.innerHTML = "";

  if (!points.length) {
    renderEmptyChart("표시할 환율 데이터가 없습니다.");
    return;
  }

  const width = 720;
  const height = 360;
  const padding = {
    top: 30,
    right: 26,
    bottom: 52,
    left: 56,
  };
  const plotWidth = width - padding.left - padding.right;
  const plotHeight = height - padding.top - padding.bottom;

  const values = points.map((point) => point.rate);
  values.push(averageRate);

  const minimum = Math.min(...values);
  const maximum = Math.max(...values);
  const spread = maximum - minimum || 1;
  const yMin = minimum - spread * 0.18;
  const yMax = maximum + spread * 0.18;

  const xFor = (index) =>
    padding.left + (plotWidth * index) / Math.max(points.length - 1, 1);
  const yFor = (value) =>
    padding.top + ((yMax - value) / (yMax - yMin)) * plotHeight;

  const defs = document.createElementNS("http://www.w3.org/2000/svg", "defs");
  const gradient = document.createElementNS("http://www.w3.org/2000/svg", "linearGradient");
  gradient.setAttribute("id", "trendFill");
  gradient.setAttribute("x1", "0");
  gradient.setAttribute("y1", "0");
  gradient.setAttribute("x2", "0");
  gradient.setAttribute("y2", "1");

  const stopTop = document.createElementNS("http://www.w3.org/2000/svg", "stop");
  stopTop.setAttribute("offset", "0%");
  stopTop.setAttribute("stop-color", "#00534e");
  stopTop.setAttribute("stop-opacity", "0.28");

  const stopBottom = document.createElementNS("http://www.w3.org/2000/svg", "stop");
  stopBottom.setAttribute("offset", "100%");
  stopBottom.setAttribute("stop-color", "#00534e");
  stopBottom.setAttribute("stop-opacity", "0.02");

  gradient.appendChild(stopTop);
  gradient.appendChild(stopBottom);
  defs.appendChild(gradient);
  svg.appendChild(defs);

  for (let step = 0; step < 5; step += 1) {
    const value = yMin + ((yMax - yMin) * step) / 4;
    const y = yFor(value);

    const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
    line.setAttribute("x1", String(padding.left));
    line.setAttribute("x2", String(width - padding.right));
    line.setAttribute("y1", String(y));
    line.setAttribute("y2", String(y));
    line.setAttribute("class", "chart-grid-line");
    svg.appendChild(line);

    const label = document.createElementNS("http://www.w3.org/2000/svg", "text");
    label.setAttribute("x", String(padding.left - 10));
    label.setAttribute("y", String(y + 4));
    label.setAttribute("text-anchor", "end");
    label.setAttribute("class", "chart-axis-label");
    label.textContent = numberFormatter.format(value);
    svg.appendChild(label);
  }

  const averageY = yFor(averageRate);
  const averageLine = document.createElementNS("http://www.w3.org/2000/svg", "line");
  averageLine.setAttribute("x1", String(padding.left));
  averageLine.setAttribute("x2", String(width - padding.right));
  averageLine.setAttribute("y1", String(averageY));
  averageLine.setAttribute("y2", String(averageY));
  averageLine.setAttribute("class", "chart-average-line");
  svg.appendChild(averageLine);

  const averageLabel = document.createElementNS("http://www.w3.org/2000/svg", "text");
  averageLabel.setAttribute("x", String(width - padding.right));
  averageLabel.setAttribute("y", String(averageY - 8));
  averageLabel.setAttribute("text-anchor", "end");
  averageLabel.setAttribute("class", "chart-average-label");
  averageLabel.textContent = `3년 평균 ${numberFormatter.format(averageRate)}`;
  svg.appendChild(averageLabel);

  const linePath = points
    .map((point, index) => `${index === 0 ? "M" : "L"} ${xFor(index)} ${yFor(point.rate)}`)
    .join(" ");

  const areaPath = [
    `M ${xFor(0)} ${height - padding.bottom}`,
    ...points.map((point, index) => `L ${xFor(index)} ${yFor(point.rate)}`),
    `L ${xFor(points.length - 1)} ${height - padding.bottom}`,
    "Z",
  ].join(" ");

  const area = document.createElementNS("http://www.w3.org/2000/svg", "path");
  area.setAttribute("d", areaPath);
  area.setAttribute("class", "chart-area");
  svg.appendChild(area);

  const line = document.createElementNS("http://www.w3.org/2000/svg", "path");
  line.setAttribute("d", linePath);
  line.setAttribute("class", "chart-line");
  svg.appendChild(line);

  points.forEach((point, index) => {
    const x = xFor(index);
    const y = yFor(point.rate);

    const circle = document.createElementNS("http://www.w3.org/2000/svg", "circle");
    circle.setAttribute("cx", String(x));
    circle.setAttribute("cy", String(y));
    circle.setAttribute("r", "6");
    circle.setAttribute("class", "chart-point");
    svg.appendChild(circle);

    const label = document.createElementNS("http://www.w3.org/2000/svg", "text");
    label.setAttribute("x", String(x));
    label.setAttribute("y", String(height - 18));
    label.setAttribute("text-anchor", "middle");
    label.setAttribute("class", "chart-axis-label");
    label.textContent = formatShortDate(point.date);
    svg.appendChild(label);

    if (index === points.length - 1) {
      const valueLabel = document.createElementNS("http://www.w3.org/2000/svg", "text");
      valueLabel.setAttribute("x", String(x));
      valueLabel.setAttribute("y", String(y - 14));
      valueLabel.setAttribute("text-anchor", "middle");
      valueLabel.setAttribute("class", "chart-point-label");
      valueLabel.textContent = numberFormatter.format(point.rate);
      svg.appendChild(valueLabel);
    }
  });
}

async function requestDashboardData() {
  const latest = await fetchJson(
    buildApiUrl(`/rate/${BASE_CURRENCY}/${QUOTE_CURRENCY}`, {
      providers: PROVIDER,
    }),
  );

  const averageStartDate = shiftDate(latest.date, { years: -3, days: 1 });
  const history = await fetchJson(
    buildApiUrl("/rates", {
      from: averageStartDate,
      base: BASE_CURRENCY,
      quotes: QUOTE_CURRENCY,
      providers: PROVIDER,
    }),
  );

  const threeYearAverage = computeAverage(history);

  return {
    latest,
    history,
    threeYearAverage,
    fetchedAt: Date.now(),
  };
}

async function refreshDashboard({ manual = false, ignoreCooldown = false } = {}) {
  const cached = getCache();
  const refreshAllowed = !cached || isRefreshAllowed(cached.fetchedAt);

  if (!ignoreCooldown && !refreshAllowed) {
    updateRefreshMeta(cached.fetchedAt);
    setStatus(
      `최근 1시간 이내에 이미 갱신했습니다. 마지막 갱신 시각은 ${formatDateTime(
        cached.fetchedAt,
      )}입니다.`,
    );
    return cached;
  }

  elements.refreshButton.disabled = true;
  setStatus(manual ? "환율 데이터를 다시 가져오는 중입니다." : "최신 환율 데이터를 불러오는 중입니다.");

  try {
    const data = await requestDashboardData();
    setCache(data);
    renderDashboard(data);
    setStatus(
      `최신 환율 데이터를 반영했습니다. 환율 기준일은 ${formatDate(data.latest.date)}입니다.`,
      "success",
    );
    return data;
  } catch (error) {
    console.error(error);
    if (cached) {
      renderDashboard(cached);
      setStatus(
        `데이터 갱신에 실패하여 저장된 값을 표시합니다. ${error.message}`,
        "error",
      );
      return cached;
    }

    renderEmptyChart("환율 데이터를 불러오지 못했습니다.");
    setStatus(error.message, "error");
    throw error;
  } finally {
    elements.refreshButton.disabled = false;
    updateRefreshMeta((getCache() || cached)?.fetchedAt);
  }
}

function startRefreshClock() {
  if (refreshTimer) {
    clearInterval(refreshTimer);
  }

  refreshTimer = window.setInterval(() => {
    const cached = getCache();
    updateRefreshMeta(cached?.fetchedAt);
  }, 30000);
}

async function initialize() {
  const cached = getCache();

  if (cached) {
    renderDashboard(cached);
    setStatus(
      `저장된 환율 데이터를 먼저 표시했습니다. 마지막 갱신 시각은 ${formatDateTime(
        cached.fetchedAt,
      )}입니다.`,
    );
  } else {
    renderEmptyChart("환율 데이터를 준비하는 중입니다.");
    updateRefreshMeta(null);
  }

  const shouldRefresh = !cached || isRefreshAllowed(cached.fetchedAt);
  await refreshDashboard({ ignoreCooldown: shouldRefresh });
  startRefreshClock();
}

elements.refreshButton.addEventListener("click", async () => {
  await refreshDashboard({ manual: true });
});

initialize().catch((error) => {
  console.error("초기화 실패", error);
});
