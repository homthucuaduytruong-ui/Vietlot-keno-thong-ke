(() => {
  'use strict';

  // Nguồn dữ liệu cộng đồng (không phải API chính thức của Vietlott).
  const DATA_URL = 'https://raw.githubusercontent.com/vietvudanh/vietlott-data/main/data/keno.jsonl';
  const CACHE_KEY = 'vietlot-keno-draws-v2';
  const MAX_NUMBER = 80;
  const AUTO_REFRESH_MS = 8 * 60 * 1000;

  const latestInfo = document.getElementById('latestInfo');
  const latestNumbers = document.getElementById('latestNumbers');
  const hotNumbers = document.getElementById('hotNumbers');
  const tenTopNumbers = document.getElementById('tenTopNumbers');
  const refreshButton = document.getElementById('refreshButton');
  const rangeTabs = document.getElementById('rangeTabs');
  let draws = [];
  let selectedRange = 10;
  let isLoading = false;

  function normalizeDraw(raw, index) {
    if (!raw || typeof raw !== 'object') return null;
    const values = raw.result ?? raw.results ?? raw.numbers ?? raw.winningNumbers ?? raw.ketQua ?? raw.ket_qua;
    const input = Array.isArray(values) ? values : typeof values === 'string' ? values.match(/\d+/g) || [] : [];
    const numbers = [...new Set(input.map(Number).filter(n => Number.isInteger(n) && n >= 1 && n <= MAX_NUMBER))].sort((a, b) => a - b);
    if (!numbers.length) return null;
    return {
      id: String(raw.id ?? raw.draw_id ?? raw.drawId ?? `#${index + 1}`),
      date: String(raw.date ?? raw.draw_date ?? raw.drawDate ?? raw.datetime ?? ''),
      numbers
    };
  }

  function normalizeDataset(payload) {
    let list;
    if (typeof payload === 'string') {
      list = payload.split(/\r?\n/).filter(line => line.trim()).map(line => JSON.parse(line));
    } else {
      list = Array.isArray(payload) ? payload : payload?.draws ?? payload?.results ?? payload?.data;
    }
    if (!Array.isArray(list)) throw new Error('Dữ liệu Keno không đúng định dạng.');
    const normalized = list.map(normalizeDraw).filter(Boolean);
    normalized.sort((a, b) => {
      const aId = Number(a.id.replace(/\D/g, ''));
      const bId = Number(b.id.replace(/\D/g, ''));
      if (Number.isFinite(aId) && Number.isFinite(bId) && aId !== bId) return bId - aId;
      return Date.parse(b.date) - Date.parse(a.date);
    });
    return normalized;
  }

  function makeBall(number) {
    const ball = document.createElement('span');
    ball.className = 'number-ball';
    ball.textContent = String(number).padStart(2, '0');
    return ball;
  }

  function formatDate(value) {
    if (!value) return '';
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat('vi-VN', { dateStyle: 'medium' }).format(date);
  }

  function frequencyFor(count) {
    const sample = draws.slice(0, count);
    const frequencies = Array.from({ length: MAX_NUMBER }, (_, index) => ({ number: index + 1, count: 0 }));
    sample.forEach(draw => draw.numbers.forEach(number => frequencies[number - 1].count++));
    return { sampleSize: sample.length, items: frequencies };
  }

  function renderLatest() {
    latestNumbers.replaceChildren();
    if (!draws.length) {
      latestInfo.textContent = 'Chưa có dữ liệu';
      latestNumbers.innerHTML = '<p class="empty-state">Chưa có kết quả để hiển thị.</p>';
      return;
    }
    const latest = draws[0];
    latest.numbers.forEach(number => latestNumbers.append(makeBall(number)));
    latestInfo.textContent = `Kỳ ${latest.id}${latest.date ? ` · ${formatDate(latest.date)}` : ''} · ${latest.numbers.length} số`;
  }

  function renderHotNumbers() {
    hotNumbers.replaceChildren();
    if (!draws.length) {
      hotNumbers.innerHTML = '<p class="empty-state">Chưa có dữ liệu thống kê.</p>';
      return;
    }
    const { sampleSize, items } = frequencyFor(selectedRange);
    const top = [...items].sort((a, b) => b.count - a.count || a.number - b.number).slice(0, 10);
    top.forEach(item => {
      const row = document.createElement('div');
      row.className = 'hot-row';
      const ball = document.createElement('span');
      ball.className = 'hot-ball';
      ball.textContent = String(item.number).padStart(2, '0');
      const track = document.createElement('div');
      track.className = 'hot-track';
      const bar = document.createElement('div');
      bar.className = 'hot-bar';
      bar.style.width = `${top[0].count ? item.count / top[0].count * 100 : 0}%`;
      track.append(bar);
      const rate = document.createElement('span');
      rate.className = 'hot-count';
      rate.textContent = `${item.count}/${sampleSize} kỳ · ${sampleSize ? (item.count / sampleSize * 100).toFixed(0) : 0}%`;
      row.append(ball, track, rate);
      hotNumbers.append(row);
    });
  }

  function renderTopTen() {
    tenTopNumbers.replaceChildren();
    if (!draws.length) {
      tenTopNumbers.innerHTML = '<p class="empty-state">Chưa có thống kê.</p>';
      return;
    }
    const { sampleSize, items } = frequencyFor(100);
    [...items].sort((a, b) => b.count - a.count || a.number - b.number).slice(0, 10).forEach((item, index) => {
      const card = document.createElement('div');
      card.className = 'top-item';
      card.append(makeBall(item.number));
      const rank = document.createElement('strong');
      rank.textContent = `Hạng ${index + 1}`;
      const frequency = document.createElement('span');
      frequency.textContent = `${item.count}/${sampleSize} kỳ · ${sampleSize ? (item.count / sampleSize * 100).toFixed(0) : 0}% lịch sử`;
      card.append(rank, frequency);
      tenTopNumbers.append(card);
    });
  }

  function render() {
    renderLatest();
    renderHotNumbers();
    renderTopTen();
  }

  async function loadData({ showErrors = true, automatic = false } = {}) {
    if (isLoading) return;
    isLoading = true;
    refreshButton.disabled = true;
    if (!automatic) refreshButton.textContent = 'Đang tải…';
    latestInfo.classList.remove('error');
    try {
      // Query nonce avoids stale intermediary/CDN responses where supported.
      const response = await fetch(`${DATA_URL}?_=${Date.now()}`, { cache: 'no-store' });
      if (!response.ok) throw new Error(`Không tải được dữ liệu (${response.status}).`);
      const nextDraws = normalizeDataset(await response.text());
      if (!nextDraws.length) throw new Error('Nguồn chưa có kỳ quay hợp lệ.');
      draws = nextDraws;
      render();
      try { localStorage.setItem(CACHE_KEY, JSON.stringify(draws)); } catch (_) {}
    } catch (error) {
      if (!draws.length) {
        try {
          const cached = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
          if (Array.isArray(cached) && cached.length) { draws = cached; render(); }
        } catch (_) {}
      }
      if (draws.length) {
        latestInfo.textContent += ' · Chưa thể làm mới; đang dùng dữ liệu đã tải.';
      } else if (showErrors) {
        latestInfo.textContent = `${error.message} Vui lòng kiểm tra kết nối hoặc thử lại sau.`;
        latestInfo.classList.add('error');
        latestNumbers.innerHTML = '<p class="empty-state">Không kết nối được nguồn dữ liệu. Nhấn “Cập nhật” để thử lại.</p>';
      }
    } finally {
      isLoading = false;
      refreshButton.disabled = false;
      refreshButton.textContent = 'Cập nhật';
    }
  }

  rangeTabs.addEventListener('click', event => {
    const tab = event.target.closest('[data-range]');
    if (!tab) return;
    selectedRange = Number(tab.dataset.range);
    rangeTabs.querySelectorAll('[data-range]').forEach(button => {
      const active = button === tab;
      button.classList.toggle('active', active);
      button.setAttribute('aria-selected', String(active));
    });
    renderHotNumbers();
  });
  refreshButton.addEventListener('click', () => loadData());

  // Tự làm mới mỗi 8 phút khi ứng dụng đang mở. iOS/Safari tạm dừng timer
  // khi ứng dụng ở nền; khi quay lại tab sẽ cập nhật ngay.
  window.setInterval(() => {
    if (document.visibilityState === 'visible' && navigator.onLine) loadData({ automatic: true, showErrors: false });
  }, AUTO_REFRESH_MS);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && navigator.onLine) loadData({ automatic: true, showErrors: false });
  });
  window.addEventListener('online', () => loadData({ automatic: true, showErrors: false }));
  if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
  loadData();
})();
