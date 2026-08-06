const list = document.querySelector("#news-list");
const updated = document.querySelector("#updated");
const count = document.querySelector("#count");
const errorBox = document.querySelector("#error");
const retryButton = document.querySelector("#retry-button");
const installButton = document.querySelector("#install-button");
const loadMoreButton = document.querySelector("#load-more-button");
const installDialog = document.querySelector("#install-dialog");
const closeInstallDialog = document.querySelector("#close-install-dialog");
const installDialogDone = document.querySelector("#install-dialog-done");
const pullToRefresh = document.querySelector("#pull-to-refresh");
const pullToRefreshText = document.querySelector("#pull-to-refresh-text");
const PAGE_SIZE = 5;
const PULL_THRESHOLD = 72;
let newsItems = [];
let nextOffset = 0;
let hasMore = false;
let loadingMore = false;
let loadingNews = false;
let hiddenAt = 0;
let pullStartY = 0;
let pullStartX = 0;
let pullDistance = 0;
let trackingPull = false;
let installPrompt;

async function loadNews({ showSkeleton = true } = {}) {
  if (loadingNews) return;
  loadingNews = true;
  errorBox.hidden = true;
  loadMoreButton.hidden = true;
  updated.textContent = "Opdaterer nyheder…";
  if (showSkeleton) {
    newsItems = [];
    nextOffset = 0;
    hasMore = false;
    list.innerHTML = '<article class="news-card skeleton"></article><article class="news-card skeleton"></article><article class="news-card skeleton"></article>';
  }

  try {
    const data = await fetchNewsPage(0);
    if (!Array.isArray(data.items) || data.items.length === 0) throw new Error("Ingen nyheder fundet");
    newsItems = data.items;
    nextOffset = data.nextOffset ?? data.items.length;
    hasMore = data.hasMore === true;
    renderLoadedNews();
    const stamp = new Intl.DateTimeFormat("da-DK", { dateStyle: "medium", timeStyle: "short" }).format(new Date(data.updatedAt));
    updated.textContent = `Senest opdateret ${stamp}`;
  } catch (error) {
    console.error(error);
    list.replaceChildren();
    count.textContent = "0 nyheder";
    updated.textContent = "Kunne ikke opdatere";
    loadMoreButton.hidden = true;
    errorBox.hidden = false;
  } finally {
    loadingNews = false;
  }
}

async function fetchNewsPage(offset) {
  const response = await fetch(`/api/news?offset=${offset}&limit=${PAGE_SIZE}`, {
    cache: "no-store",
    headers: { Accept: "application/json" }
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

function renderLoadedNews() {
  renderNews(newsItems);
  count.textContent = `${newsItems.length} ${newsItems.length === 1 ? "nyhed" : "nyheder"}`;
  loadMoreButton.hidden = !hasMore;
  loadMoreButton.disabled = false;
  loadMoreButton.textContent = "Hent 5 nyheder mere";
}

function renderNews(items) {
  list.replaceChildren(...items.map((item) => {
    const article = element("article", "news-card");
    const sourceBlock = element("div", "source-block");
    sourceBlock.append(element("span", "source", item.source));
    sourceBlock.append(element("time", "date", formatDate(item.publishedAt)));
    if (item.danish) sourceBlock.append(element("span", "danish-badge", "Dansk kilde"));
    if (item.olderThan24Hours) sourceBlock.append(element("span", "older-badge", "Tidligere"));
    const isAiSummary = item.summaryType === "ai";
    const summaryBadge = element("span", isAiSummary ? "ai-summary-badge" : "rss-summary-badge", isAiSummary ? "AI-resumé" : "RSS-resumé");
    summaryBadge.title = isAiSummary
      ? "Resuméet er skrevet på dansk af Cloudflare Workers AI ud fra kildens RSS-oplysninger."
      : "Resuméet bygger på mediets almindelige RSS-beskrivelse, fordi AI-resumé ikke var tilgængeligt.";
    sourceBlock.append(summaryBadge);

    const story = element("div", "story");
    story.append(element("h3", "", item.title));
    story.append(element("p", "", item.summary));

    const link = element("a", "article-link", "Læs originalen");
    link.href = item.url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.setAttribute("aria-label", `Læs originalartiklen hos ${item.source}: ${item.title}`);

    article.append(sourceBlock, story, link);
    return article;
  }));
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function formatDate(value) {
  return new Intl.DateTimeFormat("da-DK", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(value));
}

retryButton.addEventListener("click", loadNews);
loadMoreButton.addEventListener("click", async () => {
  if (loadingMore || !hasMore) return;
  loadingMore = true;
  loadMoreButton.disabled = true;
  loadMoreButton.textContent = "Henter nyheder…";

  try {
    const data = await fetchNewsPage(nextOffset);
    const knownUrls = new Set(newsItems.map((item) => item.url));
    const newItems = (data.items || []).filter((item) => !knownUrls.has(item.url));
    newsItems.push(...newItems);
    nextOffset = data.nextOffset ?? nextOffset + (data.items?.length || 0);
    hasMore = data.hasMore === true;
    renderLoadedNews();
  } catch (error) {
    console.error(error);
    loadMoreButton.disabled = false;
    loadMoreButton.textContent = "Prøv at hente flere igen";
  } finally {
    loadingMore = false;
  }
});

function setPullIndicator(distance, text) {
  const visibleDistance = Math.min(80, Math.max(0, distance * 0.55));
  pullToRefresh.style.transform = `translate(-50%, ${visibleDistance - 70}px)`;
  pullToRefresh.classList.toggle("ready", distance >= PULL_THRESHOLD);
  pullToRefreshText.textContent = text;
  pullToRefresh.setAttribute("aria-hidden", distance > 0 ? "false" : "true");
}

function finishPull() {
  trackingPull = false;
  pullDistance = 0;
  pullToRefresh.classList.remove("ready");
  pullToRefresh.style.transform = "";
  pullToRefresh.setAttribute("aria-hidden", "true");
}

document.addEventListener("touchstart", (event) => {
  if (window.scrollY > 0 || event.touches.length !== 1 || loadingNews) return;
  pullStartY = event.touches[0].clientY;
  pullStartX = event.touches[0].clientX;
  pullDistance = 0;
  trackingPull = true;
}, { passive: true });

document.addEventListener("touchmove", (event) => {
  if (!trackingPull || event.touches.length !== 1) return;
  const deltaY = event.touches[0].clientY - pullStartY;
  const deltaX = Math.abs(event.touches[0].clientX - pullStartX);
  if (deltaY <= 0 || deltaX > deltaY) {
    finishPull();
    return;
  }
  event.preventDefault();
  pullDistance = Math.min(120, deltaY * 0.65);
  setPullIndicator(pullDistance, pullDistance >= PULL_THRESHOLD ? "Slip for at opdatere" : "Træk ned for at opdatere");
}, { passive: false });

document.addEventListener("touchend", async () => {
  if (!trackingPull) return;
  const shouldRefresh = pullDistance >= PULL_THRESHOLD;
  if (!shouldRefresh) {
    finishPull();
    return;
  }
  trackingPull = false;
  pullToRefresh.classList.add("refreshing");
  setPullIndicator(PULL_THRESHOLD, "Opdaterer nyheder…");
  await loadNews({ showSkeleton: false });
  pullToRefresh.classList.remove("refreshing");
  finishPull();
}, { passive: true });

document.addEventListener("touchcancel", finishPull, { passive: true });

document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    hiddenAt = Date.now();
    return;
  }
  if (hiddenAt) {
    hiddenAt = 0;
    loadNews({ showSkeleton: false });
  }
});

window.addEventListener("pageshow", (event) => {
  if (event.persisted) loadNews({ showSkeleton: false });
});

window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  installPrompt = event;
  installButton.hidden = false;
});

installButton.addEventListener("click", async () => {
  if (installPrompt) {
    installPrompt.prompt();
    await installPrompt.userChoice;
    installPrompt = undefined;
    installButton.hidden = true;
    return;
  }
  openInstallHelp();
});

window.addEventListener("appinstalled", () => { installButton.hidden = true; });

function isStandalone() {
  return window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
}

function shouldShowManualInstall() {
  const ua = navigator.userAgent;
  const isIos = /iPhone|iPad|iPod/i.test(ua);
  const isSafari = /Safari/i.test(ua) && !/Chrome|CriOS|Chromium|Edg/i.test(ua);
  return !isStandalone() && (isIos || isSafari);
}

function openInstallHelp() {
  if (typeof installDialog.showModal === "function") installDialog.showModal();
  else installDialog.setAttribute("open", "");
}

function closeInstallHelp() {
  if (typeof installDialog.close === "function") installDialog.close();
  else installDialog.removeAttribute("open");
}

closeInstallDialog.addEventListener("click", closeInstallHelp);
installDialogDone.addEventListener("click", closeInstallHelp);
installDialog.addEventListener("click", (event) => {
  if (event.target === installDialog) closeInstallHelp();
});

if (shouldShowManualInstall()) installButton.hidden = false;

if ("serviceWorker" in navigator) {
  window.addEventListener("load", async () => {
    const registration = await navigator.serviceWorker.register("/sw.js");
    registration.update();
  });
}

loadNews();
