const list = document.querySelector("#news-list");
const updated = document.querySelector("#updated");
const count = document.querySelector("#count");
const errorBox = document.querySelector("#error");
const retryButton = document.querySelector("#retry-button");
const installButton = document.querySelector("#install-button");
let installPrompt;

async function loadNews() {
  errorBox.hidden = true;
  list.innerHTML = '<article class="news-card skeleton"></article><article class="news-card skeleton"></article><article class="news-card skeleton"></article>';

  try {
    const response = await fetch("/api/news", { headers: { Accept: "application/json" } });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    if (!Array.isArray(data.items) || data.items.length === 0) throw new Error("Ingen nyheder fundet");
    renderNews(data.items);
    const stamp = new Intl.DateTimeFormat("da-DK", { dateStyle: "medium", timeStyle: "short" }).format(new Date(data.updatedAt));
    updated.textContent = `Senest opdateret ${stamp}`;
    count.textContent = `${data.items.length} nyheder`;
  } catch (error) {
    console.error(error);
    list.replaceChildren();
    count.textContent = "0 nyheder";
    updated.textContent = "Kunne ikke opdatere";
    errorBox.hidden = false;
  }
}

function renderNews(items) {
  list.replaceChildren(...items.map((item) => {
    const article = element("article", "news-card");
    const sourceBlock = element("div", "source-block");
    sourceBlock.append(element("span", "source", item.source));
    sourceBlock.append(element("time", "date", formatDate(item.publishedAt)));
    if (item.danish) sourceBlock.append(element("span", "danish-badge", "Dansk kilde"));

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

window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  installPrompt = event;
  installButton.hidden = false;
});

installButton.addEventListener("click", async () => {
  if (!installPrompt) return;
  installPrompt.prompt();
  await installPrompt.userChoice;
  installPrompt = undefined;
  installButton.hidden = true;
});

window.addEventListener("appinstalled", () => { installButton.hidden = true; });

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => navigator.serviceWorker.register("/sw.js"));
}

loadNews();
