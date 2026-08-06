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
const PAGE_SIZE = 5;
let newsItems = [];
let visibleCount = PAGE_SIZE;
let installPrompt;

async function loadNews() {
  errorBox.hidden = true;
  loadMoreButton.hidden = true;
  newsItems = [];
  visibleCount = PAGE_SIZE;
  list.innerHTML = '<article class="news-card skeleton"></article><article class="news-card skeleton"></article><article class="news-card skeleton"></article>';

  try {
    const response = await fetch("/api/news", { headers: { Accept: "application/json" } });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    if (!Array.isArray(data.items) || data.items.length === 0) throw new Error("Ingen nyheder fundet");
    newsItems = data.items;
    renderVisibleNews();
    const stamp = new Intl.DateTimeFormat("da-DK", { dateStyle: "medium", timeStyle: "short" }).format(new Date(data.updatedAt));
    updated.textContent = `Senest opdateret ${stamp}`;
  } catch (error) {
    console.error(error);
    list.replaceChildren();
    count.textContent = "0 nyheder";
    updated.textContent = "Kunne ikke opdatere";
    loadMoreButton.hidden = true;
    errorBox.hidden = false;
  }
}

function renderVisibleNews() {
  const visibleItems = newsItems.slice(0, visibleCount);
  renderNews(visibleItems);

  const remaining = Math.max(0, newsItems.length - visibleItems.length);
  count.textContent = remaining > 0
    ? `${visibleItems.length} af ${newsItems.length} nyheder`
    : `${visibleItems.length} nyheder`;

  loadMoreButton.hidden = remaining === 0;
  if (remaining > 0) {
    const nextAmount = Math.min(PAGE_SIZE, remaining);
    loadMoreButton.textContent = `Vis ${nextAmount} ${nextAmount === 1 ? "nyhed" : "nyheder"} mere`;
  }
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
loadMoreButton.addEventListener("click", () => {
  visibleCount += PAGE_SIZE;
  renderVisibleNews();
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
