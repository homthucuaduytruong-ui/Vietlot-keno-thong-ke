(() => {
  'use strict';

  // The app expects the historical dataset at this path. Accepted shapes include
  // an array of draws, or an object containing a `draws`, `results`, or `data` array.
  const DATA_URL = './data/keno.json';
  const CACHE_KEY = 'vietlot-keno-draws-v1';
  const MAX_NUMBER = 80;
  const DRAW_SIZE = 20;

  const latestInfo = document.getElementById('latestInfo');
  const latestNumbers = document.getElementById('latestNumbers');
  const hotNumbers = document.getElementById('hotNumbers');
  const tenTopNumbers = document.getElementById('tenTopNumbers');
  const refreshButton = document.getElementById('refreshButton');
  const rangeTabs = document.getElementById('rangeTabs');

  let draws = [];
  let selectedRange = 10;

  function extractNumbers(value) {
    if (Array.isArray(value)) return value;
    if (typeof value === 'string') return value.match(/\d+/g) || [];
    return [];
  }

  function normalizeDraw(raw, index) {
    if (!raw || typeof raw !== 'object') return null;
    const candidates = raw.numbers ?? raw.winningNumbers ?? raw.result ?? raw.results ?? raw.ketQua ?? raw.ket_qua ?? raw
      .['numbers'];
    const numbers = [...new Set(extractNumbers(candidates)
      .map(Number)
      .filter(number => Number.isInteger(number) && number >= 1 && number <= MAX_NUMBER))]
      .sort((a, b) => a - b);
    if (!numbers.length) return null;

    return {
      id: raw.drawId ?? raw.draw_id ?? raw.id ?? raw.ky quay ?? raw.kyQuay ?? `#${index + 1}`,
      date: raw.date ?? raw.datetime ?? raw.drawDate ?? raw.draw_date ?? raw.ngay ?? '',
      numbers
    };
  }

  function normalizeDataset(payload) {
    const list = Array.isArray(payload) ? payload : payload?.draws ?? payload?.results ?? payload?.data;
    if (!Array.isArray(list)) throw new Error('Dữ liệu không đúng định dạng. Cần một danh sách các kỳ quay.');
    return list.map(normalizeDraw).filter(Boolean);
  }

  function formatDrawDate(value) {
    if (!value) return '';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return String(value);
    return new Intl.DateTimeFormat('vi-VN', { dateStyle: 'medium', timeStyle: 'short' }).format(date);
  }

  function makeBall(number) {
    const ball = document.createElement('span');
    ball.className = 'number-ball';
    ball.textContent = String(number).padStart(2, '0');
    return ball;
  }

  function renderLatest() {
    latestNumbers.replaceChildren();
    if (!draws.length) {
      latestNumbers.innerHTML = '<p class="empty-state">Chưa có dữ liệu kỳ quay để hiển thị.</p>';
      latestInfo.textContent = 'Chưa có dữ liệu';
      return;
    }

    const latest = draws[0];
    latest.numbers.forEach(number => latestNumbers.append(makeBall(number)));
    const date = formatDrawDate(latest.date);
    latestInfo.textContent = `Kỳ ${latest.id}${date ? ` · ${date}` : ''} · ${latest.numbers.length} số`;
  }

  function getFrequency(count) {
    const frequencies = Array.from({ length: MAX_NUMBER }, (_, index) => ({ number: index + 1, count: 0 }));
    draws.slice(0, count).forEach(draw => draw.numbers.forEach(number => frequencies[number - 1].count++));
    return frequencies;
  }

  function renderHotNumbers() {
    hotNumbers.replaceChildren();
    if (!draws.length) {
      hotNumbers.innerHTML = '<p class="empty-state">Tần suất sẽ xuất hiện khi có dữ liệu lịch sử.</p>';
      return;
    }

    const frequencies = getFrequency(selectedRange);
    const top = [...frequencies].sort((a, b) => b.count - a.count || a.number - b.number).slice(0, 10);
    const highest = Math.max(1, top[0].count);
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
      bar.style.width = `${(item.count / highest) * 100}%`;
      track.append(bar);
      const count = document.createElement('span');
      count.className = 'hot-count';
      count.textContent = `${item.count} lần`;
      row.append(ball, track, count);
      hotNumbers.append(row);
    });
  }

  function renderTopTen() {
    tenTopNumbers.replaceChildren();
    if (!draws.length) {
      tenTopNumbers.innerHTML = '<p class="empty-state">Chưa có thống kê.</p>';
      return;
    }

    const top = getFrequency(10).sort((a, b) => b.count - a.count || a.number - b.number).slice(0, 10);
    top.forEach((item, index) => {
      const card = document.createElement('div');
      card.className = 'top-item';
      card.append(makeBall(item.number));
      const rank = document.createElement('strong');
      rank.textContent = `Hạng ${index + 1}`;
      const frequency = document.createElement('span');
      frequency.textContent = `${item.count} lần / 10 kỳ`;
      card.append(rank, frequency);
      tenTopNumbers.append(card);
    });
  }

  function render() {
    renderLatest();
    renderHotNumbers();
    renderTopTen();
  }

  function setDraws(nextDraws, source) {
    draws = nextDraws;
    render();
    if (draws.length) latestInfo.dataset.source = source;
  }

  async function loadData({ showErrors = true } = {}) {
    refreshButton.disabled = true;
    refreshButton.textContent = 'Đang tải…';
    latestInfo.classList.remove('error');
    try {
      const response = await fetch(`${DATA_URL}?t=${Date.now()}`, { cache: 'no-store' });
      if (!response.ok) throw new Error(`Không tải được dữ liệu (${response.status}).`);
      const nextDraws = normalizeDataset(await response.json());
      if (!nextDraws.length) throw new Error('Nguồn dữ liệu chưa có kỳ quay hợp lệ.');
      setDraws(nextDraws, 'network');
      try { localStorage.setItem(CACHE_KEY, JSON.stringify(nextDraws)); } catch (_) { /* Storage is optional. */ }
    } catch (error) {
      if (!draws.length) {
        try {
          const cached = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
          const cachedDraws = normalizeDataset(cached);
          if (cachedDraws.length) setDraws(cachedDraws, 'cache');
        } catch (_) { /* No usable cached dataset. */ }
      }
      if (showErrors && !draws.length) {
        latestInfo.textContent = `${error.message} Hãy thêm dữ liệu tại data/keno.json.`;
        latestInfo.classList.add('error');
        latestNumbers.innerHTML = '<p class="empty-state">Ứng dụng cần dữ liệu lịch sử ở <code>data/keno.json</code> (mảng các kỳ quay; mỗi kỳ có trường <code>numbers</code>).</p>';
      } else if (draws.length) {
        latestInfo.textContent += ' · Đang dùng dữ liệu đã lưu; chưa thể cập nhật.';
      }
    } finally {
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
  loadData();
})();
