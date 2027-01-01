"use strict";

const node = (tag, className = "", content = "") => {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (content) element.textContent = content;
  return element;
};

function sourceLink(url, label) {
  const anchor = node("a", "", label);
  if (typeof url === "string" && /^https?:\/\//i.test(url)) {
    anchor.href = url;
    anchor.target = "_blank";
    anchor.rel = "noopener noreferrer";
  }
  return anchor;
}

function localTime(value) {
  if (!value) return "發布時間待核對";
  if (!value.includes("T")) return value;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "時間待核對";
  return new Intl.DateTimeFormat("zh-TW", {
    timeZone: "Asia/Taipei", dateStyle: "medium", timeStyle: "short",
  }).format(date);
}

function probabilityDisplay(event) {
  const wrap = node("div", "card-signal");
  const forecast = event.forecast;
  const source = forecast || event.prior;
  const statusLabels = {
    experimental: "AI 實驗預測・未校準",
    stale: forecast ? "AI 歷史預測・來源待更新" : "來源待更新",
    archived: "已截止・待官方結果",
    settled: "已結算・以下為截止前估計",
    awaiting_schedule: "等待官方發布時間",
    pending: event.prior ? "歷史頻率基準" : "AI 預測待產生",
  };
  wrap.append(node("span", "signal-label", statusLabels[event.forecast_status]));
  if (!source) return wrap;
  const track = node("div", "scenarios");
  track.setAttribute("aria-hidden", "true");
  const legend = node("div", "scenario-legend");
  for (const key of ["up", "flat", "down"]) {
    const probability = source.probabilities[key];
    const segment = node("span", "scenario-" + key);
    segment.style.flexGrow = String(probability);
    track.append(segment);
    const item = node("span", "", event.outcomes[key]);
    item.append(node("b", "", probability + "%"));
    legend.append(item);
  }
  wrap.append(track, legend);
  return wrap;
}

function trendChart(history) {
  const canvas = node("canvas", "spark");
  canvas.width = 500;
  canvas.height = 91;
  const first = history[0];
  const last = history[history.length - 1];
  const start = first.period || first.date;
  const end = last.period || last.date;
  const values = history.map(row => row.value);
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", `官方數列從 ${start} 的 ${first.value}% 至 ${end} 的 ${last.value}%`);
  const pen = canvas.getContext("2d");
  const low = Math.min(...values);
  const range = Math.max(0.01, Math.max(...values) - low);
  pen.beginPath();
  values.forEach((value, i) => {
    const x = 4 + 492 * i / Math.max(1, values.length - 1);
    const y = 78 - (value - low) / range * 64;
    if (i === 0) pen.moveTo(x, y);
    else pen.lineTo(x, y);
  });
  pen.strokeStyle = "#176e66";
  pen.lineWidth = 3;
  pen.stroke();
  return canvas;
}

function renderEvent(event, open) {
  const card = node("details", "event");
  card.open = open;
  card.id = event.id;
  const summary = node("summary");
  const intro = node("span");
  intro.append(
    node("span", "event-meta", `${event.region} · ${localTime(event.date)}`),
    node("span", "event-title", event.title),
  );
  if (event.heat && event.state !== "settled" && event.state !== "awaiting_result") {
    const heat = event.heat;
    const label = heat.score === null ? "熱度待資料" : `熱度 ${heat.score}／100 · 訊號覆蓋 ${heat.coverage}%`;
    intro.append(node("span", "event-meta heat-line", label));
  }
  summary.append(intro, probabilityDisplay(event));
  card.append(summary);

  const detail = node("div", "details-body");
  const top = node("div", "details-top");
  const factors = node("div");
  factors.append(node("h3", "", "影響因子"));
  const list = node("ul", "factors");
  for (const factor of event.forecast?.factors || []) {
    const item = node("li");
    const evidence = event.forecast.evidence.find(item => item.id === factor.evidence_id);
    const signal = factor.impact === "不確定" ? "方向不確定" : `模型判斷 ${factor.impact}${event.outcomes[factor.outcome]}`;
    item.append(node("span", "chip", signal), document.createTextNode(factor.observation));
    if (evidence) item.append(document.createTextNode(" "), sourceLink(evidence.url, evidence.title));
    list.append(item);
  }
  if (!list.children.length) {
    for (const evidence of event.evidence) {
      const item = node("li", "", evidence.value + " ");
      item.append(sourceLink(evidence.url, evidence.title));
      list.append(item);
    }
  }
  factors.append(list);
  if (event.forecast) {
    factors.append(node("p", "muted", "機率未經校準。因子方向為模型判斷，觀測值可反查原始來源。"));
    factors.append(node("p", "muted", `模型 ${event.forecast.model} · 預測於 ${localTime(event.forecast.issued_at)}`));
  }

  const facts = node("div");
  facts.append(node("h3", "", "官方歷史數列"));
  facts.append(node("p", "fact", `前值 ${event.reference} · ${event.reference_period}`));
  if (event.history.length > 1) {
    facts.append(trendChart(event.history));
    const first = event.history[0];
    facts.append(node("p", "muted", `${first.period || first.date} 至 ${event.reference_period}`));
  }
  if (event.prior) {
    const prior = event.prior.probabilities;
    facts.append(node("p", "muted", `歷史基準 · ${event.prior.samples} 組 · 上升 ${prior.up}% / 持平 ${prior.flat}% / 下降 ${prior.down}%`));
  }
  facts.append(node("p", "muted", event.market ? "市場來源已授權" : "市場隱含機率目前無資料"));
  top.append(factors, facts);
  detail.append(top, node("h3", "", "如何判定結果"), node("p", "fact", event.resolution));
  if (event.calendar_url) detail.append(sourceLink(event.calendar_url, event.date_basis || "官方發布日程"));
  if (event.lock_at) detail.append(node("p", "muted", "預測截止 · " + localTime(event.lock_at)));
  if (event.result) {
    const result = event.result;
    const box = node("section", "subsection");
    box.append(node("h3", "", "官方結算結果"),
      node("p", "fact", `${event.outcomes[result.outcome]} · ${result.value}% · 變動 ${result.change} 個百分點`),
      sourceLink(result.url, result.basis),
      node("p", "muted", "官方數值取樣 · " + localTime(result.observed_at)));
    if (result.brier !== undefined) {
      box.append(node("p", "muted", `末筆合格預測的 Brier 分數 ${result.brier}（0–2，越低越好）`));
    }
    detail.append(box);
  }
  if (event.forecast_history.length) detail.append(renderHistory(event));
  if (event.heat && event.state !== "settled" && event.state !== "awaiting_result") {
    detail.append(renderHeat(event.heat));
  }
  card.append(detail);
  return card;
}

function renderHistory(event) {
  const history = node("details", "subsection disclosure");
  history.append(node("summary", "", `預測紀錄（${event.forecast_history.length} 筆）`));
  for (const snapshot of [...event.forecast_history].reverse()) {
    const item = node("details", "history-item disclosure");
    const probabilities = ["up", "flat", "down"].map(
      key => `${event.outcomes[key]} ${snapshot.probabilities[key]}%`
    ).join(" · ");
    item.append(node("summary", "", `${localTime(snapshot.issued_at)} · ${probabilities}`),
      node("p", "muted", `${snapshot.model} · 證據截止 ${localTime(snapshot.evidence_cutoff)} · 前值 ${snapshot.reference}`));
    const refs = node("ul", "refs");
    for (const entry of snapshot.evidence) {
      const factor = snapshot.factors.find(row => row.evidence_id === entry.id);
      const row = node("li", "", entry.value + " · ");
      row.append(sourceLink(entry.url, entry.title));
      if (factor) row.append(document.createTextNode(
        factor.impact === "不確定" ? " · 模型方向不確定" : ` · 模型${factor.impact}${event.outcomes[factor.outcome]}`
      ));
      refs.append(row);
    }
    item.append(refs);
    history.append(item);
  }
  return history;
}

function renderHeat(heat) {
  const detail = node("details", "subsection disclosure");
  detail.append(node("summary", "", "熱度怎麼算"));
  detail.append(node("p", "muted", `訊號覆蓋 ${heat.coverage}% · ${localTime(heat.measured_at)}。熱度衡量關注與發布臨近，與機率分開計算。`));
  const list = node("ul", "refs");
  for (const factor of heat.factors) {
    const item = node("li");
    const value = factor.value === null ? "資料不足" : `${factor.value}／100`;
    item.append(sourceLink(factor.source_url, factor.label),
      document.createTextNode(`（權重 ${factor.weight}%） · ${value} · ${factor.detail}`));
    list.append(item);
  }
  detail.append(list);
  return detail;
}

function setup(data) {
  document.querySelector("#snapshot-time").textContent = "資料快照 · " + localTime(data.generated_at);
  const events = document.querySelector("#event-list");
  const minimumHeat = document.querySelector("#event-heat");
  const order = document.querySelector("#event-order");
  let region = "全部";
  function show() {
    const selected = data.events.filter(event => (
      (region === "全部" || event.region === region) &&
      (minimumHeat.value === "" || (event.heat?.score ?? -1) >= Number(minimumHeat.value))
    ));
    const byDate = (a, b) => (a.lock_at || "9999").localeCompare(b.lock_at || "9999");
    selected.sort(order.value === "heat" ? (a, b) =>
      (b.heat?.score ?? -1) - (a.heat?.score ?? -1) ||
      (b.heat?.coverage ?? 0) - (a.heat?.coverage ?? 0) || byDate(a, b) : byDate);
    events.replaceChildren(...selected.map((event, i) => renderEvent(event, i === 0)));
    if (!selected.length) events.append(node("p", "muted", "沒有符合目前篩選的事件"));
  }

  const filters = [...document.querySelectorAll("[data-region]")];
  filters.forEach(button => button.addEventListener("click", () => {
    filters.forEach(item => item.setAttribute("aria-pressed", String(item === button)));
    region = button.dataset.region;
    show();
  }));
  minimumHeat.addEventListener("change", show);
  order.addEventListener("change", show);
  show();
  const archive = document.querySelector("#archive-list");
  if (data.archive?.length) {
    archive.append(...data.archive.map(event => renderEvent(event, false)));
  } else {
    archive.append(node("p", "muted", "目前沒有已截止事件。官方結果可核對後會在此顯示。"));
  }

  const updates = document.querySelector("#update-list");
  for (const item of data.updates) {
    const row = node("li");
    row.append(sourceLink(item.url, item.title), node("div", "muted", item.source +
      (item.published_at ? " · " + localTime(item.published_at) : "")));
    updates.append(row);
  }
  if (data.next_fomc) {
    document.querySelector("#fomc").textContent = "FOMC 下一次會議末日（美東日曆） · " + data.next_fomc;
  }
  if (data.news_leads.length) {
    const leads = document.querySelector("#lead-list");
    document.querySelector("#leads").hidden = false;
    for (const item of data.news_leads) {
      const row = node("li");
      row.append(sourceLink(item.url, item.domain || "新聞來源"),
        node("div", "muted", localTime(item.gdelt_observed_at)));
      leads.append(row);
    }
  }

  const sources = document.querySelector("#source-list");
  for (const item of data.sources) {
    const row = node("li");
    const status = item.state === "ok" ? `已讀取 ${item.rows} 筆` :
      item.last_success ? "本次失敗，保留上次成功資料" : "尚未取得可用資料";
    row.append(sourceLink(item.url, item.name), document.createTextNode(" · "), sourceLink(item.license, "授權"),
      node("span", "muted", status + (item.error ? " · " + item.error : "")));
    sources.append(row);
  }
}

if (window.RADAR_DATA) {
  setup(window.RADAR_DATA);
} else {
  document.querySelector("#snapshot-time").textContent = "無法讀取資料快照";
}
