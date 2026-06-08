const zipInput = document.getElementById("zipInput");
const browseBtn = document.getElementById("browseBtn");
const dropZone = document.getElementById("dropZone");
const tableBody = document.getElementById("tableBody");
const searchInput = document.getElementById("searchInput");
const sortSelect = document.getElementById("sortSelect");
const csvBtn = document.getElementById("csvBtn");
const excelBtn = document.getElementById("excelBtn");
const copyAllBtn = document.getElementById("copyAllBtn");
const prevPage = document.getElementById("prevPage");
const nextPage = document.getElementById("nextPage");
const pageInfo = document.getElementById("pageInfo");
const themeBtn = document.getElementById("themeBtn");
const loadingOverlay = document.getElementById("loadingOverlay");

let followers = [];
let following = [];
let mutual = [];
let fans = [];
let notFollowBack = [];
let currentTab = "not";
let currentPage = 1;
const rowsPerPage = 20;

browseBtn.onclick = () => zipInput.click();

dropZone.addEventListener("dragover", (e) => {
  e.preventDefault();
});

dropZone.addEventListener("drop", (e) => {
  e.preventDefault();
  const file = e.dataTransfer.files[0];
  if (file) processZip(file);
});

zipInput.addEventListener("change", (e) => {
  const file = e.target.files[0];
  if (file) processZip(file);
});

themeBtn.onclick = () => {
  document.body.classList.toggle("dark");
  localStorage.setItem(
    "theme",
    document.body.classList.contains("dark") ? "dark" : "light"
  );
};

if (localStorage.getItem("theme") === "dark") {
  document.body.classList.add("dark");
}

document.querySelectorAll(".tab").forEach((tab) => {
  tab.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach((x) => x.classList.remove("active"));
    tab.classList.add("active");
    currentTab = tab.dataset.tab;
    currentPage = 1;
    renderTable();
  });
});

searchInput.addEventListener("input", () => {
  currentPage = 1;
  renderTable();
});

sortSelect.addEventListener("change", () => {
  currentPage = 1;
  renderTable();
});

prevPage.onclick = () => {
  if (currentPage > 1) {
    currentPage--;
    renderTable();
  }
};

nextPage.onclick = () => {
  const totalPages = Math.max(1, Math.ceil(getCurrentData().length / rowsPerPage));
  if (currentPage < totalPages) {
    currentPage++;
    renderTable();
  }
};

function normalizeUsername(value) {
  return String(value || "")
    .trim()
    .replace(/^@/, "")
    .replace(/^https?:\/\/(www\.)?instagram\.com\/_u\//i, "")
    .replace(/^https?:\/\/(www\.)?instagram\.com\//i, "")
    .replace(/[?#].*$/, "")
    .replace(/\/+$/, "")
    .trim();
}

function isValidUsername(value) {
  return /^[A-Za-z0-9._]+$/.test(String(value || "").trim());
}

function uniqueUsernames(items) {
  const seen = new Set();
  const result = [];

  for (const item of items) {
    const username = normalizeUsername(item);
    const key = username.toLowerCase();

    if (!username || !isValidUsername(username) || seen.has(key)) continue;

    seen.add(key);
    result.push(username);
  }

  return result;
}

function isDateText(text) {
  const value = String(text || "").trim();
  return /^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec|Mei|Agu|Okt|Des)\s+\d{1,2},\s+\d{4}\s+\d{1,2}:\d{2}\s+(am|pm)$/i.test(value);
}

function parseFollowersHtml(html) {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const result = [];

  const anchors = [...doc.querySelectorAll("a[href*='instagram.com']")]
    .map((a) => normalizeUsername(a.getAttribute("href") || a.textContent || ""))
    .filter((x) => x && isValidUsername(x));

  result.push(...anchors);

  const h2s = [...doc.querySelectorAll("h2")]
    .map((el) => normalizeUsername(el.textContent))
    .filter((x) => x && isValidUsername(x));

  result.push(...h2s);

  const lines = (doc.body.innerText || "")
    .split("\n")
    .map((x) => x.trim())
    .filter(Boolean);

  for (let i = 0; i < lines.length - 1; i++) {
    const username = normalizeUsername(lines[i]);
    if (username && isValidUsername(username) && isDateText(lines[i + 1])) {
      result.push(username);
    }
  }

  return uniqueUsernames(result);
}

function parseFollowingHtml(html) {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const result = [];

  const hrefMatches = [...doc.querySelectorAll("a[href*='instagram.com/_u/'], a[href*='instagram.com/']")]
    .map((a) => normalizeUsername(a.getAttribute("href") || ""))
    .filter((x) => x && isValidUsername(x));

  result.push(...hrefMatches);

  const h2s = [...doc.querySelectorAll("h2")]
    .map((el) => normalizeUsername(el.textContent))
    .filter((x) => x && isValidUsername(x));

  result.push(...h2s);

  return uniqueUsernames(result);
}

function parseFollowersJson(jsonText) {
  let data;
  try {
    data = JSON.parse(jsonText);
  } catch {
    return [];
  }

  if (!Array.isArray(data)) return [];

  const result = [];

  for (const item of data) {
    const entries = Array.isArray(item?.string_list_data) ? item.string_list_data : [];
    for (const entry of entries) {
      result.push(entry?.value || entry?.href || "");
    }
  }

  return uniqueUsernames(result);
}

function parseFollowingJson(jsonText) {
  let data;
  try {
    data = JSON.parse(jsonText);
  } catch {
    return [];
  }

  const list = Array.isArray(data?.relationships_following)
    ? data.relationships_following
    : Array.isArray(data)
    ? data
    : [];

  const result = [];

  for (const item of list) {
    if (item?.title) result.push(item.title);

    const entries = Array.isArray(item?.string_list_data) ? item.string_list_data : [];
    for (const entry of entries) {
      result.push(entry?.value || entry?.href || "");
    }
  }

  return uniqueUsernames(result);
}

async function processZip(file) {
  if (!file) return;

  loadingOverlay.style.display = "flex";

  try {
    const zip = await JSZip.loadAsync(file);
    const files = Object.keys(zip.files);

    const followerFiles = files.filter(
      (f) => /followers_\d+\.(html|json)$/i.test(f)
    );

    const followingFiles = files.filter((f) => {
      if (!/\.(html|json)$/i.test(f)) return false;
      const name = f.toLowerCase();
      return /(^|\/)following([_-]|\.|$)/i.test(name);
    });

    followers = [];
    following = [];
    mutual = [];
    fans = [];
    notFollowBack = [];
    currentPage = 1;

    for (const fileName of followerFiles) {
      const content = await zip.files[fileName].async("string");
      const parsed = /\.json$/i.test(fileName)
        ? parseFollowersJson(content)
        : parseFollowersHtml(content);

      followers.push(...parsed);
    }

    for (const fileName of followingFiles) {
      const content = await zip.files[fileName].async("string");
      const parsed = /\.json$/i.test(fileName)
        ? parseFollowingJson(content)
        : parseFollowingHtml(content);

      following.push(...parsed);
    }

    analyze();
    renderStats();
    renderTable();
  } catch (err) {
    console.error(err);
    alert("Gagal membaca ZIP Instagram");
  } finally {
    loadingOverlay.style.display = "none";
  }
}

function analyze() {
  followers = uniqueUsernames(followers);
  following = uniqueUsernames(following);

  const followerMap = new Map(followers.map((username) => [username.toLowerCase(), username]));
  const followingMap = new Map(following.map((username) => [username.toLowerCase(), username]));

  mutual = [];
  fans = [];
  notFollowBack = [];

  for (const [key, username] of followerMap) {
    if (followingMap.has(key)) {
      mutual.push(username);
    } else {
      fans.push(username);
    }
  }

  for (const [key, username] of followingMap) {
    if (!followerMap.has(key)) {
      notFollowBack.push(username);
    }
  }
}

function renderStats() {
  document.getElementById("followersCount").textContent = followers.length;
  document.getElementById("followingCount").textContent = following.length;
  document.getElementById("mutualCount").textContent = mutual.length;
  document.getElementById("fansCount").textContent = fans.length;
  document.getElementById("notFollowBackCount").textContent = notFollowBack.length;
}

function getCurrentData() {
  let data = [];

  if (currentTab === "not") data = [...notFollowBack];
  if (currentTab === "fans") data = [...fans];
  if (currentTab === "mutual") data = [...mutual];

  const keyword = searchInput.value.toLowerCase().trim();
  data = data.filter((x) => x.toLowerCase().includes(keyword));
  data.sort((a, b) => a.localeCompare(b));

  if (sortSelect.value === "za") data.reverse();

  return data;
}

function renderTable() {
  const data = getCurrentData();
  const totalPages = Math.max(1, Math.ceil(data.length / rowsPerPage));

  if (currentPage > totalPages) currentPage = totalPages;

  const start = (currentPage - 1) * rowsPerPage;
  const pageData = data.slice(start, start + rowsPerPage);

  pageInfo.textContent = `Page ${currentPage} of ${totalPages}`;

  if (pageData.length === 0) {
    tableBody.innerHTML = `
      <tr>
        <td colspan="4" style="text-align:center;">No data found</td>
      </tr>
    `;
    return;
  }

  tableBody.innerHTML = pageData
    .map(
      (user, index) => `
        <tr>
          <td>${start + index + 1}</td>
          <td>@${user}</td>
          <td><span class="status ${getStatusClass()}">${getStatusText()}</span></td>
          <td>
            <div class="action-buttons">
              <button onclick="copyUsername('${user}')">Copy</button>
              <a href="https://www.instagram.com/${user}" target="_blank" rel="noopener noreferrer">Open</a>
            </div>
          </td>
        </tr>
      `
    )
    .join("");
}

function getStatusClass() {
  if (currentTab === "not") return "status-not";
  if (currentTab === "fans") return "status-fans";
  return "status-mutual";
}

function getStatusText() {
  if (currentTab === "not") return "Sok Ngartis";
  if (currentTab === "fans") return "Fans Gw";
  return "Kita Teman";
}

function copyUsername(user) {
  navigator.clipboard.writeText(user);
  showToast(`${user} copied`);
}

window.copyUsername = copyUsername;

copyAllBtn.onclick = () => {
  const text = getCurrentData().join("\n");
  navigator.clipboard.writeText(text);
  showToast("All usernames copied");
};

csvBtn.onclick = () => {
  const rows = getCurrentData();
  const csv = "Username\n" + rows.join("\n");
  const blob = new Blob([csv], { type: "text/csv" });
  downloadFile(blob, `${currentTab}.csv`);
};

excelBtn.onclick = () => {
  const data = getCurrentData().map((x) => ({ Username: x }));
  const ws = XLSX.utils.json_to_sheet(data);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Data");
  XLSX.writeFile(wb, `${currentTab}.xlsx`);
};

function downloadFile(blob, filename) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
}

function showToast(text) {
  const toast = document.getElementById("toast");
  toast.textContent = text;
  toast.classList.add("show");

  setTimeout(() => {
    toast.classList.remove("show");
  }, 2000);
}
