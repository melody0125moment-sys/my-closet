// ===== ここにデプロイしたGASのウェブアプリURLを貼り付ける =====
const GAS_API_URL = 'https://script.google.com/macros/s/AKfycbwUM5CXdDpCQimo4F19RitGEB-mzN0LKdbSLxT6lbF40sG_ew61wmK6392JXNnUwakvRQ/exec';
// ==============================================================

const PAGE_SIZE = 30;

let allItems = [];
let allCoords = [];
let itemMap = {};

let filteredCoords = [];
let filteredItems = [];
let coordDisplayLimit = PAGE_SIZE;
let itemDisplayLimit = PAGE_SIZE;

// 初期化
document.addEventListener('DOMContentLoaded', () => {
  setupTabs();
  setupEventListeners();
  fetchClosetData();
});

// 一覧用の軽量画像URLに変換（w1000 → w320）
function getThumbUrl(url) {
  if (!url) return '';
  return url.replace('&sz=w1000', '&sz=w320');
}

// 画像を時間差＆自動リトライ付きで確実に読み込む
function loadImagesSequentially(container) {
  const imgs = container.querySelectorAll('img[data-src]');
  imgs.forEach((img, index) => {
    setTimeout(() => {
      let retryCount = 0;
      const load = () => {
        img.src = img.dataset.src + (retryCount > 0 ? `&t=${Date.now()}` : '');
      };
      img.onerror = () => {
        if (retryCount < 3) {
          retryCount++;
          setTimeout(load, 1200 * retryCount); // ブロックされたら少し待って再取得
        }
      };
      load();
    }, index * 65); // 0.065秒ずつずらしてGoogleの連続アクセス制限を回避
  });
}

// GAS APIからデータ取得
async function fetchClosetData() {
  const loading = document.getElementById('loading');
  const errorBox = document.getElementById('error-box');
  loading.classList.remove('hidden');
  errorBox.classList.add('hidden');

  try {
    const res = await fetch(GAS_API_URL);
    if (!res.ok) throw new Error(`HTTPエラー: ${res.status}`);
    const data = await res.json();

    if (data.status !== 'success') {
      throw new Error(data.message || 'データの取得に失敗しました');
    }

    allItems = data.items || [];
    allCoords = data.coords || [];

    itemMap = {};
    allItems.forEach(item => {
      itemMap[item.id.toUpperCase()] = item;
    });

    populateCategoryOptions();
    document.getElementById('item-initial-guide').querySelector('p').innerHTML =
      `全 <strong>${allItems.length}件</strong> のアイテムを読み込みました！<br>条件を選んで「🔍 検索して一覧表示」を押してください`;
    document.getElementById('coord-initial-guide').querySelector('p').innerHTML =
      `全 <strong>${allCoords.length}件</strong> のコーデを読み込みました！<br>条件を選んで「🔍 検索一覧」または「🎲 ランダム提案」を押してください`;
  } catch (err) {
    errorBox.textContent = `読み込みエラー: ${err.message}`;
    errorBox.classList.remove('hidden');
  } finally {
    loading.classList.add('hidden');
  }
}

// タブ切り替え
function setupTabs() {
  const tabBtns = document.querySelectorAll('.tab-btn');
  tabBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      tabBtns.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');

      const target = btn.dataset.tab;
      document.querySelectorAll('.tab-content').forEach(sec => {
        sec.classList.toggle('active', sec.id === `tab-${target}`);
      });
    });
  });
}

// 各種ボタン・入力イベント
function setupEventListeners() {
  document.getElementById('reload-btn').addEventListener('click', fetchClosetData);

  // アイテム検索ボタン
  document.getElementById('item-search-btn').addEventListener('click', () => {
    itemDisplayLimit = PAGE_SIZE;
    applyItemFilters();
  });

  document.getElementById('item-reset-btn').addEventListener('click', () => {
    document.getElementById('item-search-id').value = '';
    document.getElementById('item-search-location').value = '';
    document.getElementById('item-search-category').value = '';
    document.getElementById('item-search-brand').value = '';
    document.querySelectorAll('#item-season-chips input').forEach(cb => cb.checked = false);
    document.getElementById('item-result-area').classList.add('hidden');
    document.getElementById('item-initial-guide').classList.remove('hidden');
  });

  document.getElementById('item-more-btn').addEventListener('click', () => {
    itemDisplayLimit += PAGE_SIZE;
    renderItems(true);
  });

  // コーデ検索ボタン
  document.getElementById('coord-search-btn').addEventListener('click', () => {
    coordDisplayLimit = PAGE_SIZE;
    applyCoordFilters();
  });

  document.getElementById('coord-reset-btn').addEventListener('click', () => {
    document.getElementById('coord-search-id').value = '';
    document.getElementById('coord-search-cloth-loc').value = '';
    document.getElementById('coord-search-acc-loc').value = '';
    document.querySelectorAll('#coord-season-chips input').forEach(cb => cb.checked = false);
    document.getElementById('random-result-box').classList.add('hidden');
    document.getElementById('coord-result-area').classList.add('hidden');
    document.getElementById('coord-initial-guide').classList.remove('hidden');
  });

  // ランダム提案
  document.getElementById('coord-random-btn').addEventListener('click', showRandomCoord);
  document.getElementById('random-close-btn').addEventListener('click', () => {
    document.getElementById('random-result-box').classList.add('hidden');
  });

  document.getElementById('coord-more-btn').addEventListener('click', () => {
    coordDisplayLimit += PAGE_SIZE;
    renderCoords(true);
  });

  // モーダル閉じる
  document.getElementById('modal-close-btn').addEventListener('click', closeModal);
  document.getElementById('modal-overlay').addEventListener('click', (e) => {
    if (e.target.id === 'modal-overlay') closeModal();
  });
}

// カテゴリ選択肢をデータから自動生成
function populateCategoryOptions() {
  const select = document.getElementById('item-search-category');
  const categories = [...new Set(allItems.map(i => i.category).filter(Boolean))];
  select.innerHTML = '<option value="">すべて</option>';
  categories.forEach(cat => {
    const opt = document.createElement('option');
    opt.value = cat;
    opt.textContent = cat;
    select.appendChild(opt);
  });
}

// ==================== アイテム絞り込み＆描画 ====================
function getSelectedSeasons(containerId) {
  return [...document.querySelectorAll(`#${containerId} input:checked`)].map(cb => cb.value);
}

function applyItemFilters() {
  const idQuery = document.getElementById('item-search-id').value.trim().toUpperCase();
  const location = document.getElementById('item-search-location').value;
  const category = document.getElementById('item-search-category').value;
  const brandQuery = document.getElementById('item-search-brand').value.trim().toUpperCase();
  const selectedSeasons = getSelectedSeasons('item-season-chips');

  filteredItems = allItems.filter(item => {
    if (idQuery && !item.id.toUpperCase().includes(idQuery)) return false;
    if (location && item.location !== location) return false;
    if (category && item.category !== category) return false;
    if (brandQuery && !item.brand.toUpperCase().includes(brandQuery)) return false;
    if (selectedSeasons.length > 0) {
      const hasSeason = selectedSeasons.some(s => item.season.includes(s));
      if (!hasSeason) return false;
    }
    return true;
  });

  document.getElementById('item-initial-guide').classList.add('hidden');
  document.getElementById('item-result-area').classList.remove('hidden');
  renderItems(false);
}

function renderItems(appendOnly) {
  const grid = document.getElementById('item-grid');
  const countEl = document.getElementById('item-count');
  const moreBtn = document.getElementById('item-more-btn');

  countEl.textContent = `${filteredItems.length}件のアイテム`;

  const startIndex = appendOnly ? itemDisplayLimit - PAGE_SIZE : 0;
  if (!appendOnly) grid.innerHTML = '';

  const slice = filteredItems.slice(startIndex, itemDisplayLimit);
  const fragment = document.createDocumentFragment();

  slice.forEach(item => {
    const card = document.createElement('div');
    card.className = 'card';
    card.innerHTML = `
      <div class="card-img-wrap">
        <img data-src="${getThumbUrl(item.imageUrl)}" alt="${item.id}">
      </div>
      <div class="card-body">
        <div class="card-title">${item.id}</div>
        <div class="card-sub">
          ${item.location ? `<span class="tag">${item.location}</span>` : ''}
          ${item.category || ''}
        </div>
      </div>
    `;
    card.addEventListener('click', () => openItemModal(item));
    fragment.appendChild(card);
  });

  grid.appendChild(fragment);
  loadImagesSequentially(grid);
  moreBtn.classList.toggle('hidden', filteredItems.length <= itemDisplayLimit);
}

// ==================== コーデ絞り込み＆描画 ====================
function getFilteredCoordsList() {
  const idQuery = document.getElementById('coord-search-id').value.trim().toUpperCase();
  const clothLoc = document.getElementById('coord-search-cloth-loc').value;
  const accLoc = document.getElementById('coord-search-acc-loc').value;
  const selectedSeasons = getSelectedSeasons('coord-season-chips');

  return allCoords.filter(c => {
    if (idQuery) {
      const combinedIds = `${c.itemIds},${c.plusItemIds}`.toUpperCase();
      if (!combinedIds.includes(idQuery)) return false;
    }
    if (clothLoc && c.clothLocation !== clothLoc) return false;
    if (accLoc && c.accLocation !== accLoc) return false;
    if (selectedSeasons.length > 0) {
      const hasSeason = selectedSeasons.some(s => c.season.includes(s));
      if (!hasSeason) return false;
    }
    return true;
  });
}

function applyCoordFilters() {
  const idQuery = document.getElementById('coord-search-id').value.trim().toUpperCase();
  filteredCoords = getFilteredCoordsList();

  const badge = document.getElementById('coord-active-filter');
  if (idQuery) {
    badge.textContent = `ID: ${idQuery} で絞り込み中`;
    badge.classList.remove('hidden');
  } else {
    badge.classList.add('hidden');
  }

  document.getElementById('coord-initial-guide').classList.add('hidden');
  document.getElementById('coord-result-area').classList.remove('hidden');
  renderCoords(false);
}

function renderCoords(appendOnly) {
  const grid = document.getElementById('coord-grid');
  const countEl = document.getElementById('coord-count');
  const moreBtn = document.getElementById('coord-more-btn');

  countEl.textContent = `${filteredCoords.length}件のコーデ`;

  const startIndex = appendOnly ? coordDisplayLimit - PAGE_SIZE : 0;
  if (!appendOnly) grid.innerHTML = '';

  const slice = filteredCoords.slice(startIndex, coordDisplayLimit);
  const fragment = document.createDocumentFragment();

  slice.forEach(coord => {
    fragment.appendChild(createCoordCard(coord));
  });

  grid.appendChild(fragment);
  loadImagesSequentially(grid);
  moreBtn.classList.toggle('hidden', filteredCoords.length <= coordDisplayLimit);
}

function createCoordCard(coord, immediate = false) {
  const card = document.createElement('div');
  card.className = 'card';
  const thumb = getThumbUrl(coord.imageUrl);
  card.innerHTML = `
    <div class="card-img-wrap">
      <img ${immediate ? `src="${thumb}"` : `data-src="${thumb}"`} alt="コーデ">
    </div>
    <div class="card-body">
      <div class="card-title">${coord.itemIds || 'IDなし'}</div>
      <div class="card-sub">
        ${coord.season ? `<span class="tag">${coord.season}</span>` : ''}
        ${coord.clothLocation || ''}
      </div>
    </div>
  `;
  card.addEventListener('click', () => openCoordModal(coord));
  return card;
}

// ランダムコーデ提案（現在の検索条件の中から1件ピックアップ）
function showRandomCoord() {
  const candidates = getFilteredCoordsList();
  if (candidates.length === 0) {
    alert('条件に合うコーデが見つかりません');
    return;
  }
  const randomIndex = Math.floor(Math.random() * candidates.length);
  const picked = candidates[randomIndex];

  const box = document.getElementById('random-result-box');
  const slot = document.getElementById('random-card-slot');
  slot.innerHTML = '';
  slot.appendChild(createCoordCard(picked, true));
  box.classList.remove('hidden');
}

// ==================== 詳細モーダル ====================
function parseIds(idString) {
  if (!idString) return [];
  return idString.split(/[,、\s]+/).map(s => s.trim().toUpperCase()).filter(Boolean);
}

function buildMiniItemHtml(idList) {
  if (idList.length === 0) return '<p style="font-size:0.8rem;color:#6b726e;">なし</p>';
  return `
    <div class="mini-item-list">
      ${idList.map(id => {
        const item = itemMap[id];
        if (!item) {
          return `<div class="mini-item"><div class="mini-item-id">${id}</div><div class="mini-item-loc">未登録</div></div>`;
        }
        return `
          <div class="mini-item" onclick="jumpToItemCoords('${item.id}')">
            <img src="${getThumbUrl(item.imageUrl)}" alt="${item.id}">
            <div class="mini-item-id">${item.id}</div>
            <div class="mini-item-loc">${item.location || ''}</div>
          </div>
        `;
      }).join('')}
    </div>
  `;
}

// コーデ詳細モーダル（使用アイテム＋プラスアイテム画像表示）
function openCoordModal(coord) {
  const usedIds = parseIds(coord.itemIds);
  const plusIds = parseIds(coord.plusItemIds);

  const modalBody = document.getElementById('modal-body');
  modalBody.innerHTML = `
    <img src="${coord.imageUrl}" alt="コーデ詳細" class="modal-main-img">
    <table class="modal-info-table">
      <tr><th>季節</th><td>${coord.season || '-'}</td></tr>
      <tr><th>服の場所</th><td>${coord.clothLocation || '-'}</td></tr>
      <tr><th>小物の場所</th><td>${coord.accLocation || '-'}</td></tr>
      <tr><th>アイテム場所</th><td>${coord.itemLocations || '-'}</td></tr>
      <tr><th>備考</th><td>${coord.memo || '-'}</td></tr>
    </table>

    <div class="modal-section-title">使用アイテム（タップで着用コーデ検索）</div>
    ${buildMiniItemHtml(usedIds)}

    <div class="modal-section-title">プラスするならこれ！</div>
    ${buildMiniItemHtml(plusIds)}
  `;

  document.getElementById('modal-overlay').classList.remove('hidden');
}

// アイテム詳細モーダル（＋このアイテムのコーデを見るボタン）
function openItemModal(item) {
  const modalBody = document.getElementById('modal-body');
  modalBody.innerHTML = `
    <img src="${item.imageUrl}" alt="${item.id}" class="modal-main-img">
    <table class="modal-info-table">
      <tr><th>アイテムID</th><td><strong>${item.id}</strong></td></tr>
      <tr><th>カテゴリ</th><td>${item.category || '-'}</td></tr>
      <tr><th>場所</th><td>${item.location || '-'}</td></tr>
      <tr><th>ブランド</th><td>${item.brand || '-'}</td></tr>
      <tr><th>季節</th><td>${item.season || '-'}</td></tr>
    </table>
    <div class="action-row" style="margin-top:16px;">
      <button class="btn btn-accent" onclick="jumpToItemCoords('${item.id}')">
        このアイテムのコーデを見る
      </button>
    </div>
  `;

  document.getElementById('modal-overlay').classList.remove('hidden');
}

// アイテムIDでコーデ一覧タブにジャンプして絞り込み
window.jumpToItemCoords = function(itemId) {
  closeModal();
  document.querySelector('.tab-btn[data-tab="coords"]').click();
  document.getElementById('coord-search-id').value = itemId;
  document.getElementById('coord-search-cloth-loc').value = '';
  document.getElementById('coord-search-acc-loc').value = '';
  document.querySelectorAll('#coord-season-chips input').forEach(cb => cb.checked = false);
  document.getElementById('random-result-box').classList.add('hidden');
  coordDisplayLimit = PAGE_SIZE;
  applyCoordFilters();
  window.scrollTo({ top: 0, behavior: 'smooth' });
};

function closeModal() {
  document.getElementById('modal-overlay').classList.add('hidden');
}