/* =============================================
   Expense & Budget Visualizer - Main Script
   ============================================= */

'use strict';

// ── Constants ──────────────────────────────────────────────────────────────

const STORAGE_KEY       = 'expenseVisualizer_transactions';
const CATEGORIES_KEY    = 'expenseVisualizer_categories';
const THEME_KEY         = 'expenseVisualizer_theme';

const DEFAULT_CATEGORIES = ['Food', 'Transport', 'Fun', 'Health', 'Shopping', 'Other'];

// Colors assigned per category (cycles if many custom cats are added)
const PALETTE = [
  '#6366f1', '#f59e0b', '#10b981', '#ef4444',
  '#3b82f6', '#8b5cf6', '#ec4899', '#14b8a6',
  '#f97316', '#06b6d4', '#a3e635', '#fb7185',
];

// ── State ──────────────────────────────────────────────────────────────────

let transactions = [];   // { id, name, amount, category, date }
let categories   = [];   // string[]
let chartInstance = null;
let activeTab     = 'transactions'; // 'transactions' | 'monthly'

// ── Persistence ────────────────────────────────────────────────────────────

function loadFromStorage() {
  try {
    const txRaw  = localStorage.getItem(STORAGE_KEY);
    const catRaw = localStorage.getItem(CATEGORIES_KEY);
    transactions = txRaw  ? JSON.parse(txRaw)  : [];
    categories   = catRaw ? JSON.parse(catRaw) : [...DEFAULT_CATEGORIES];
  } catch {
    transactions = [];
    categories   = [...DEFAULT_CATEGORIES];
  }
}

function saveTransactions() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(transactions));
}

function saveCategories() {
  localStorage.setItem(CATEGORIES_KEY, JSON.stringify(categories));
}

// ── Theme ───────────────────────────────────────────────────────────────────

function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  const btn = document.getElementById('themeToggle');
  btn.textContent = theme === 'dark' ? '☀️ Light Mode' : '🌙 Dark Mode';
}

function initTheme() {
  const saved = localStorage.getItem(THEME_KEY) || 'light';
  applyTheme(saved);
}

function toggleTheme() {
  const current = document.documentElement.getAttribute('data-theme') || 'light';
  const next    = current === 'dark' ? 'light' : 'dark';
  localStorage.setItem(THEME_KEY, next);
  applyTheme(next);
  // Rebuild chart so colors match new theme background
  renderChart();
}

// ── Category helpers ────────────────────────────────────────────────────────

function colorForCategory(cat) {
  const idx = categories.findIndex(c => c.toLowerCase() === cat.toLowerCase());
  return PALETTE[idx % PALETTE.length] ?? '#94a3b8';
}

function populateCategorySelect() {
  const sel = document.getElementById('category');
  const current = sel.value;
  sel.innerHTML = '';
  categories.forEach(cat => {
    const opt = document.createElement('option');
    opt.value = cat;
    opt.textContent = cat;
    sel.appendChild(opt);
  });
  // Restore previous selection if still valid
  if (categories.includes(current)) sel.value = current;
}

function addCustomCategory() {
  const input = document.getElementById('customCatInput');
  const name  = input.value.trim();
  if (!name) return;
  const normalised = name.charAt(0).toUpperCase() + name.slice(1);
  if (categories.some(c => c.toLowerCase() === normalised.toLowerCase())) {
    showFormError(`Category "${normalised}" already exists.`);
    return;
  }
  categories.push(normalised);
  saveCategories();
  populateCategorySelect();
  document.getElementById('category').value = normalised;
  input.value = '';
  hideFormError();
}

// ── Form ────────────────────────────────────────────────────────────────────

function showFormError(msg) {
  document.getElementById('formError').textContent = msg;
}

function hideFormError() {
  document.getElementById('formError').textContent = '';
}

function handleFormSubmit(e) {
  e.preventDefault();
  hideFormError();

  const name     = document.getElementById('itemName').value.trim();
  const amountRaw= document.getElementById('amount').value.trim();
  const category = document.getElementById('category').value;

  // Validation
  if (!name) {
    showFormError('Item name is required.');
    document.getElementById('itemName').focus();
    return;
  }

  const amount = parseFloat(amountRaw);
  if (!amountRaw || isNaN(amount) || amount <= 0) {
    showFormError('Enter a valid positive amount.');
    document.getElementById('amount').focus();
    return;
  }

  if (!category) {
    showFormError('Please select a category.');
    return;
  }

  const tx = {
    id:       Date.now().toString(),
    name,
    amount,
    category,
    date:     new Date().toISOString(),
  };

  transactions.unshift(tx);
  saveTransactions();
  renderAll();

  // Reset only value fields, keep category selection
  document.getElementById('itemName').value = '';
  document.getElementById('amount').value   = '';
  document.getElementById('itemName').focus();
}

// ── Transaction List ────────────────────────────────────────────────────────

function deleteTransaction(id) {
  transactions = transactions.filter(t => t.id !== id);
  saveTransactions();
  renderAll();
}

function renderTransactionList() {
  const list = document.getElementById('transactionList');
  const countEl = document.getElementById('txCount');

  countEl.textContent = `${transactions.length} item${transactions.length !== 1 ? 's' : ''}`;

  if (transactions.length === 0) {
    list.innerHTML = `
      <div class="empty-state">
        <span class="empty-icon">🧾</span>
        No transactions yet. Add one above!
      </div>`;
    return;
  }

  list.innerHTML = '';
  transactions.forEach(tx => {
    const color = colorForCategory(tx.category);
    const dateStr = new Intl.DateTimeFormat('en-US', {
      month: 'short', day: 'numeric', year: 'numeric',
    }).format(new Date(tx.date));

    const item = document.createElement('div');
    item.className = 'transaction-item';
    item.dataset.id = tx.id;
    item.innerHTML = `
      <span class="tx-category-dot" style="background:${color}"></span>
      <div class="tx-info">
        <div class="tx-name">${escapeHtml(tx.name)}</div>
        <div class="tx-meta">${escapeHtml(tx.category)} · ${dateStr}</div>
      </div>
      <span class="tx-amount">-${formatCurrency(tx.amount)}</span>
      <button class="btn-delete" aria-label="Delete transaction" title="Delete">✕</button>
    `;
    item.querySelector('.btn-delete').addEventListener('click', () => deleteTransaction(tx.id));
    list.appendChild(item);
  });
}

// ── Balance ─────────────────────────────────────────────────────────────────

function renderBalance() {
  const total = transactions.reduce((sum, t) => sum + t.amount, 0);
  document.getElementById('totalAmount').textContent = formatCurrency(total);

  // Sub-info: transaction count and top category
  const countEl = document.getElementById('balanceTxCount');
  countEl.textContent = `${transactions.length} transaction${transactions.length !== 1 ? 's' : ''}`;

  const topCat = getTopCategory();
  const topEl  = document.getElementById('balanceTopCat');
  topEl.textContent = topCat ? `Top: ${topCat}` : 'No data yet';
}

function getTopCategory() {
  if (!transactions.length) return null;
  const totals = {};
  transactions.forEach(t => {
    totals[t.category] = (totals[t.category] ?? 0) + t.amount;
  });
  return Object.entries(totals).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

// ── Chart ───────────────────────────────────────────────────────────────────

function buildChartData() {
  const totals = {};
  transactions.forEach(t => {
    totals[t.category] = (totals[t.category] ?? 0) + t.amount;
  });
  const labels = Object.keys(totals);
  const data   = labels.map(l => totals[l]);
  const colors = labels.map(l => colorForCategory(l));
  return { labels, data, colors };
}

function renderChart() {
  const canvas  = document.getElementById('spendingChart');
  const emptyEl = document.getElementById('chartEmpty');
  const legendEl= document.getElementById('chartLegend');

  if (!transactions.length) {
    canvas.style.display  = 'none';
    emptyEl.style.display = 'block';
    legendEl.innerHTML    = '';
    if (chartInstance) { chartInstance.destroy(); chartInstance = null; }
    return;
  }

  canvas.style.display  = 'block';
  emptyEl.style.display = 'none';

  const { labels, data, colors } = buildChartData();

  if (chartInstance) {
    chartInstance.data.labels          = labels;
    chartInstance.data.datasets[0].data   = data;
    chartInstance.data.datasets[0].backgroundColor = colors;
    chartInstance.data.datasets[0].hoverBackgroundColor = colors;
    chartInstance.update();
  } else {
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    chartInstance = new Chart(canvas, {
      type: 'doughnut',
      data: {
        labels,
        datasets: [{
          data,
          backgroundColor: colors,
          hoverBackgroundColor: colors,
          borderColor: isDark ? '#1e293b' : '#ffffff',
          borderWidth: 3,
          hoverOffset: 10,
        }],
      },
      options: {
        responsive: true,
        cutout: '62%',
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label(ctx) {
                const val   = ctx.parsed;
                const total = ctx.dataset.data.reduce((a, b) => a + b, 0);
                const pct   = ((val / total) * 100).toFixed(1);
                return ` ${formatCurrency(val)} (${pct}%)`;
              },
            },
          },
        },
        animation: { animateRotate: true, duration: 400 },
      },
    });
  }

  // Legend
  legendEl.innerHTML = '';
  labels.forEach((label, i) => {
    const total = data.reduce((a, b) => a + b, 0);
    const pct   = ((data[i] / total) * 100).toFixed(1);
    const item  = document.createElement('div');
    item.className = 'legend-item';
    item.innerHTML = `
      <span class="legend-dot" style="background:${colors[i]}"></span>
      <span>${escapeHtml(label)}</span>
      <span style="color:var(--text-muted)">${pct}%</span>
    `;
    legendEl.appendChild(item);
  });
}

// ── Monthly Summary ─────────────────────────────────────────────────────────

function renderMonthlySummary() {
  const container = document.getElementById('monthlySummaryContent');

  if (!transactions.length) {
    container.innerHTML = `
      <div class="empty-state">
        <span class="empty-icon">📅</span>
        No data yet.
      </div>`;
    return;
  }

  // Group by YYYY-MM
  const months = {};
  transactions.forEach(t => {
    const key = t.date.slice(0, 7); // "YYYY-MM"
    if (!months[key]) months[key] = { total: 0, count: 0 };
    months[key].total += t.amount;
    months[key].count += 1;
  });

  const sorted = Object.entries(months).sort((a, b) => b[0].localeCompare(a[0]));
  const max    = Math.max(...sorted.map(([, v]) => v.total));

  container.innerHTML = '';
  sorted.forEach(([key, val]) => {
    const [year, month] = key.split('-');
    const label = new Date(Number(year), Number(month) - 1, 1)
      .toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
    const pct = max > 0 ? (val.total / max) * 100 : 0;

    const row = document.createElement('div');
    row.className = 'month-row';
    row.innerHTML = `
      <span class="month-label">${label}</span>
      <div class="month-bar-wrap">
        <div class="month-bar" style="width:${pct.toFixed(1)}%"></div>
      </div>
      <span class="month-amount">${formatCurrency(val.total)}</span>
      <span class="month-count">${val.count} tx</span>
    `;
    container.appendChild(row);
  });
}

// ── Tab switching ────────────────────────────────────────────────────────────

function switchTab(tab) {
  activeTab = tab;
  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.tab === tab);
  });
  document.getElementById('transactionsPanel').style.display =
    tab === 'transactions' ? 'block' : 'none';
  document.getElementById('monthlyPanel').style.display =
    tab === 'monthly' ? 'block' : 'none';

  if (tab === 'monthly') renderMonthlySummary();
}

// ── Helpers ──────────────────────────────────────────────────────────────────

function formatCurrency(amount) {
  return new Intl.NumberFormat('en-US', {
    style: 'currency', currency: 'USD', minimumFractionDigits: 2,
  }).format(amount);
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// ── Render all ───────────────────────────────────────────────────────────────

function renderAll() {
  renderBalance();
  renderTransactionList();
  renderChart();
  if (activeTab === 'monthly') renderMonthlySummary();
}

// ── Bootstrap ────────────────────────────────────────────────────────────────

function init() {
  loadFromStorage();
  initTheme();
  populateCategorySelect();

  // Form
  document.getElementById('expenseForm').addEventListener('submit', handleFormSubmit);

  // Custom category
  document.getElementById('addCatBtn').addEventListener('click', addCustomCategory);
  document.getElementById('customCatInput').addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); addCustomCategory(); }
  });

  // Theme toggle
  document.getElementById('themeToggle').addEventListener('click', toggleTheme);

  // Tabs
  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  // Initial render
  renderAll();
  switchTab('transactions');
}

document.addEventListener('DOMContentLoaded', init);
