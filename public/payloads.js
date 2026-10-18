/*
 * Enterprise Payloads & Multi-Region / Multi-ERP Sub-Pads Studio
 */

const payloadItemsEl = document.getElementById('payload-items');
const payloadEmptyEl = document.getElementById('payload-empty');
const payloadStatsEl = document.getElementById('payload-stats');
const searchEl = document.getElementById('payload-search');
const regionChipsEl = document.getElementById('region-chips');
const erpFilterEl = document.getElementById('erp-filter');

const workspaceEl = document.getElementById('payload-workspace');
const placeholderEl = document.getElementById('payload-placeholder');

// Workspace Header
const wsNameEl = document.getElementById('ws-payload-name');
const wsErpBadge = document.getElementById('ws-erp-badge');
const wsRegionBadge = document.getElementById('ws-region-badge');
const wsCatBadge = document.getElementById('ws-cat-badge');
const wsDescEl = document.getElementById('ws-payload-desc');
const btnEditMeta = document.getElementById('btn-edit-meta');
const btnPinPayload = document.getElementById('btn-pin-payload');
const btnExportBundle = document.getElementById('btn-export-bundle');
const btnDeletePayload = document.getElementById('btn-delete-payload');

// Pinned Note / Memo Elements
const payloadPinnedNoteBar = document.getElementById('payload-pinned-note-bar');
const payloadPinnedNoteContent = document.getElementById('payload-pinned-note-content');
const payloadPinnedNoteText = document.getElementById('payload-pinned-note-text');
const btnEditPayloadNote = document.getElementById('btn-edit-payload-note');

// Sub-Pads Tab Strip & Controls
const subpadsTabsEl = document.getElementById('subpads-tabs');
const btnAddSubpad = document.getElementById('btn-add-subpad');
const activeSubpadNameEl = document.getElementById('active-subpad-name');
const activeSubpadFormatEl = document.getElementById('active-subpad-format');
const validationPill = document.getElementById('validation-pill');
const btnPinSubpad = document.getElementById('btn-pin-subpad');
const btnFormatSubpad = document.getElementById('btn-format-subpad');
const btnMinifySubpad = document.getElementById('btn-minify-subpad');
const btnCopySubpad = document.getElementById('btn-copy-subpad');
const btnVariablesToggle = document.getElementById('btn-variables-toggle');
const btnSendToSharedPad = document.getElementById('btn-send-to-shared-pad');
const btnDeleteSubpad = document.getElementById('btn-delete-subpad');

// Editor Surface
const subpadEditor = document.getElementById('subpad-editor');
const subpadGutter = document.getElementById('subpad-gutter');
const subpadHighlight = document.getElementById('subpad-highlight');
const subpadHighlightCode = document.getElementById('subpad-highlight-code');
const statusPill = document.getElementById('status-pill');
const subpadSavedAt = document.getElementById('subpad-saved-at');
const subpadCounter = document.getElementById('subpad-counter');

// Variables Panel
const variablesPanel = document.getElementById('variables-panel');
const btnCloseVariables = document.getElementById('btn-close-variables');
const varSoldTo = document.getElementById('var-soldto');
const varRegion = document.getElementById('var-region');
const varOrderId = document.getElementById('var-orderid');
const varDate = document.getElementById('var-date');
const btnCopyEvaluated = document.getElementById('btn-copy-evaluated');
const btnViewEvaluated = document.getElementById('btn-view-evaluated');

// Modals
const modalPayloadConfig = document.getElementById('modal-payload-config');
const modalTitle = document.getElementById('modal-title');
const btnModalClose = document.getElementById('btn-modal-close');
const btnModalCancel = document.getElementById('btn-modal-cancel');
const btnModalSave = document.getElementById('btn-modal-save');
const cfgApiSelect = document.getElementById('cfg-api-select');
const cfgPayloadName = document.getElementById('cfg-payload-name');
const cfgRegion = document.getElementById('cfg-region');
const cfgRegionCustom = document.getElementById('cfg-region-custom');
const cfgErp = document.getElementById('cfg-erp');
const cfgErpCustom = document.getElementById('cfg-erp-custom');
const cfgCategory = document.getElementById('cfg-category');
const cfgDescription = document.getElementById('cfg-description');
const cfgTemplateSelect = document.getElementById('cfg-template-select');
const cfgStarterGroup = document.getElementById('cfg-starter-group');

const PORTAL_API_CATALOG = {
  // A. Orders & Deliveries
  'portal-order-list': { category: 'Orders & Deliveries', desc: 'Fetches paginated list of sales orders for a Sold-To account' },
  'portal-order-details': { category: 'Orders & Deliveries', desc: 'Retrieves complete sales order line items, pricing, and fulfillment state' },
  'portal-recent-order': { category: 'Orders & Deliveries', desc: 'Quick summary of recent active orders for customer dashboard' },
  'portal-delivery-list': { category: 'Orders & Deliveries', desc: 'Lists delivery dispatch shipments, carriers, and tracking numbers' },
  'portal-delivery-details': { category: 'Orders & Deliveries', desc: 'Detailed delivery consignment package lines and proof of delivery' },
  'portal-invoice-list': { category: 'Orders & Deliveries', desc: 'Billing documents, tax invoices, and payment statuses' },
  'portal-place-order': { category: 'Orders & Deliveries', desc: 'Submits new standard sales order into ERP (USROTC / JDE / SAP)' },
  'portal-place-consignment-invoice-order': { category: 'Orders & Deliveries', desc: 'Places consignment draw-down invoice order' },
  'portal-place-replenishment-invoice-order': { category: 'Orders & Deliveries', desc: 'Submits stock replenishment order' },

  // B. Products, Stock & Pricing
  'portal-product-search': { category: 'Products, Stock & Pricing', desc: 'Search catalog items by SKU, keywords, or specifications' },
  'portal-product-list': { category: 'Products, Stock & Pricing', desc: 'Paginated product catalog with category filters and assets' },
  'portal-product-details': { category: 'Products, Stock & Pricing', desc: 'Single product technical specs, UOM, and inventory metadata' },
  'portal-stock-price': { category: 'Products, Stock & Pricing', desc: 'Price & Availability Inquiry / Real-time ERP Order Simulation' },
  'portal-price-history': { category: 'Products, Stock & Pricing', desc: 'Historical customer contracted pricing audit trail' },
  'portal-price-history-details': { category: 'Products, Stock & Pricing', desc: 'Line-by-line price history breakdown and currency shifts' },
  'portal-price-download': { category: 'Products, Stock & Pricing', desc: 'Generates exported CSV / Excel customer price list' },
  'portal-price-enquiry-download': { category: 'Products, Stock & Pricing', desc: 'Downloadable price enquiry quotes' },
  'portal-stock-price-download': { category: 'Products, Stock & Pricing', desc: 'Bulk stock and price export snapshot' },
  'portal-jde-lot-number': { category: 'Products, Stock & Pricing', desc: 'JDE lot / serial number tracking and batch availability' },

  // C. Cart & Wishlist
  'portal-get-cart': { category: 'Cart & Wishlist', desc: 'Fetches active user cart lines, totals, and promotional discounts' },
  'portal-cart-and-orders': { category: 'Cart & Wishlist', desc: 'Syncs active cart items with pending draft orders' },
  'portal-delete-cart': { category: 'Cart & Wishlist', desc: 'Clears all items in current customer cart' },
  'portal-cart-audit': { category: 'Cart & Wishlist', desc: 'Audit log of cart price validations and stock checks' },
  'portal-get-wishlist': { category: 'Cart & Wishlist', desc: 'Fetches user saved favorite items and recurring purchase lists' },
  'portal-wishlist': { category: 'Cart & Wishlist', desc: 'Manage wishlist additions, removals, and bulk transfer to cart' },

  // D. Customers & Accounts
  'portal-soldto-dropdown': { category: 'Customers & Accounts', desc: 'Returns authorized Sold-To accounts, companies, and branch plants' },
  'portal-customer-list': { category: 'Customers & Accounts', desc: 'Lists customer accounts, billing groups, and credit limits' },
  'portal-customer-details': { category: 'Customers & Accounts', desc: 'Full account profile, default Ship-To addresses, and tax IDs' },

  // E. Templates
  'portal-list-cart-templates': { category: 'Templates', desc: 'Lists recurring order templates and quick re-order sheets' },
  'portal-get-cart-template': { category: 'Templates', desc: 'Fetches lines and quantities for a specific cart template' },
  'portal-save-cart-template': { category: 'Templates', desc: 'Saves current cart as a reusable order template' },
  'portal-edit-template': { category: 'Templates', desc: 'Updates items, quantities, or template name' },
  'portal-delete-template': { category: 'Templates', desc: 'Deletes saved order template' },
  'portal-template-list': { category: 'Templates', desc: 'All user order templates overview' },
  'portal-template-detail': { category: 'Templates', desc: 'Detailed template lines and ERP validation status' },

  // F. Localization, Config & Authentication
  'portal-get-country-language': { category: 'Localization, Config & Auth', desc: 'Regional language codes, currency, and date formats' },
  'portal-language-translations': { category: 'Localization, Config & Auth', desc: 'UI i18n translation key-value map dictionary' },
  'portal-sso': { category: 'Localization, Config & Auth', desc: 'Enterprise Single Sign-On (SAML / OAuth2 / OIDC) assertion' },
  'post-login': { category: 'Localization, Config & Auth', desc: 'Post-authentication session init and permission claims' },
  'get-password-api-token-generation': { category: 'Localization, Config & Auth', desc: 'Generates JWT / bearer tokens for secure API requests' },
  'get-password-api-token-validation': { category: 'Localization, Config & Auth', desc: 'Validates API access tokens and expiration claims' },
  'portal-file-upload': { category: 'Localization, Config & Auth', desc: 'Uploads customer PO documents, CSV batches, or claim attachments' },
};

const modalPreview = document.getElementById('modal-preview-evaluated');
const evaluatedPreviewBox = document.getElementById('evaluated-preview-box');
const btnPreviewClose = document.getElementById('btn-preview-close');
const btnPreviewDismiss = document.getElementById('btn-preview-dismiss');
const btnPreviewCopy = document.getElementById('btn-preview-copy');

const state = {
  activePayloadId: null,
  activePayload: null,
  activeSubPadId: null,
  selectedRegion: 'all',
  selectedErp: 'all',
  searchQuery: '',
  isEditingMeta: false,
};

/* ---------------------------------------------------------------- Data Helpers */

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatTimeAgo(dateStr) {
  if (!dateStr) return '';
  const seconds = Math.floor((Date.now() - new Date(dateStr).getTime()) / 1000);
  if (seconds < 10) return 'just now';
  if (seconds < 60) return `${seconds}s ago`;
  const mins = Math.floor(seconds / 60);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

function getRegionColor(region) {
  const r = (region || '').toUpperCase();
  if (r.includes('APAC')) return '#10b981';
  if (r.includes('EMEA')) return '#3b82f6';
  if (r.includes('NA') || r.includes('AMERICA')) return '#f59e0b';
  if (r.includes('LATAM')) return '#a855f7';
  return '#06b6d4';
}

function getErpColor(erp) {
  const e = (erp || '').toUpperCase();
  if (e.includes('USROTC') || e.includes('OTC')) return '#8b5cf6';
  if (e.includes('JDE')) return '#f97316';
  if (e.includes('SAP')) return '#06b6d4';
  if (e.includes('ORACLE')) return '#ef4444';
  if (e.includes('NETSUITE')) return '#3b82f6';
  if (e.includes('SALESFORCE')) return '#0ea5e9';
  if (e.includes('DYNAMICS')) return '#10b981';
  return '#a855f7';
}

/* ----------------------------------------------------------- Payload List & Fetch */

async function loadPayloadsList() {
  const params = new URLSearchParams();
  if (state.selectedRegion !== 'all') params.set('region', state.selectedRegion);
  if (state.selectedErp !== 'all') params.set('erp', state.selectedErp);
  if (state.searchQuery) params.set('search', state.searchQuery);

  try {
    const res = await fetch(`/api/payloads?${params}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to load payloads.');

    const payloads = data.payloads || [];
    payloadStatsEl.textContent = `${payloads.length} payload${payloads.length === 1 ? '' : 's'}`;

    if (payloads.length === 0) {
      payloadItemsEl.innerHTML = '';
      payloadEmptyEl.hidden = false;
      return;
    }

    payloadEmptyEl.hidden = true;

    let localPins = [];
    try {
      localPins = JSON.parse(localStorage.getItem('fv_pinned_payloads') || '[]');
    } catch {}

    payloads.forEach((p) => {
      p.isPinned = Boolean(p.isPinned || localPins.includes(p.id));
    });

    // Pinned payloads strictly first, then by date
    payloads.sort((a, b) => {
      if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
      return new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0);
    });

    payloadItemsEl.innerHTML = payloads.map((p) => {
      const isActive = p.id === state.activePayloadId;
      const isPinned = Boolean(p.isPinned);
      const regColor = getRegionColor(p.region);
      const erpColor = getErpColor(p.erp);
      return `
      <li>
        <div class="payload-item-wrap${isActive ? ' active' : ''}${isPinned ? ' is-pinned' : ''}">
          <button class="payload-list-item${isActive ? ' active' : ''}" data-id="${p.id}">
            <div class="item-header-row">
              <span class="payload-item-title">${escapeHtml(p.name)}</span>
              ${isPinned ? '<span class="payload-pin-badge" title="Pinned to top">📌</span>' : ''}
            </div>
            <div class="payload-badge-strip">
              <span class="mini-badge" style="color:${erpColor}; border-color:${erpColor}33; background:${erpColor}14">${escapeHtml(p.erp)}</span>
              <span class="mini-badge" style="color:${regColor}; border-color:${regColor}33; background:${regColor}14">🌍 ${escapeHtml(p.region)}</span>
              <span class="mini-subpad-count">📑 ${p.subPadCount} sub-pads</span>
            </div>
            <div class="payload-item-footer">
              <span class="payload-cat-label">${escapeHtml(p.category || 'General')}</span>
              <span class="payload-time-label">${formatTimeAgo(p.updatedAt)}</span>
            </div>
          </button>
          <button class="payload-item-pin-btn${isPinned ? ' active' : ''}" data-pin-id="${p.id}" title="${isPinned ? 'Unpin from top' : 'Pin to top'}">${isPinned ? '📍' : '📌'}</button>
        </div>
      </li>`;
    }).join('');
  } catch (err) {
    payloadItemsEl.innerHTML = `<li class="error-msg">${escapeHtml(err.message)}</li>`;
  }
}

/* ------------------------------------------------------------- Open / Load Payload */

async function openPayload(id) {
  try {
    const res = await fetch(`/api/payloads/${id}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Could not load payload.');

    state.activePayloadId = id;
    state.activePayload = data;

    // Check local pin
    let localPins = [];
    try {
      localPins = JSON.parse(localStorage.getItem('fv_pinned_payloads') || '[]');
    } catch {}
    state.activePayload.isPinned = Boolean(data.isPinned || localPins.includes(id));

    // Default to first subpad if available
    if (data.subPads && data.subPads.length > 0) {
      state.activeSubPadId = data.subPads[0].id;
    } else {
      state.activeSubPadId = null;
    }

    renderWorkspace();
    loadPayloadsList();
  } catch (err) {
    toast(err.message, 'error');
  }
}

function updatePayloadPinUI(isPinned, pinnedNote) {
  if (btnPinPayload) {
    btnPinPayload.textContent = isPinned ? '📍 Pinned' : '📌 Pin';
    btnPinPayload.classList.toggle('active', Boolean(isPinned));
    btnPinPayload.title = isPinned ? 'Unpin this payload from top' : 'Pin this payload to top of sidebar';
  }
  if (payloadPinnedNoteText) {
    if (pinnedNote && pinnedNote.trim()) {
      payloadPinnedNoteText.textContent = pinnedNote;
      payloadPinnedNoteText.classList.add('has-content');
    } else {
      payloadPinnedNoteText.textContent = 'No pinned note. Click to add a memo for this payload…';
      payloadPinnedNoteText.classList.remove('has-content');
    }
  }
}

async function togglePinPayload(payloadId) {
  const targetId = payloadId || state.activePayloadId;
  if (!targetId) return;

  let localPins = [];
  try {
    localPins = JSON.parse(localStorage.getItem('fv_pinned_payloads') || '[]');
  } catch {}

  const isCurrentlyPinned = localPins.includes(targetId) || (state.activePayload && state.activePayload.id === targetId && state.activePayload.isPinned);
  const nextPinned = !isCurrentlyPinned;

  if (nextPinned) {
    if (!localPins.includes(targetId)) localPins.push(targetId);
  } else {
    localPins = localPins.filter((id) => id !== targetId);
  }
  localStorage.setItem('fv_pinned_payloads', JSON.stringify(localPins));

  if (state.activePayload && state.activePayload.id === targetId) {
    state.activePayload.isPinned = nextPinned;
    updatePayloadPinUI(nextPinned, state.activePayload.pinnedNote);
  }

  try {
    await fetch(`/api/payloads/${targetId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ isPinned: nextPinned }),
    });
  } catch {}

  loadPayloadsList();
  toast(nextPinned ? 'Payload pinned to top 📌' : 'Payload unpinned', 'info');
}

async function editPayloadPinnedNote() {
  if (!state.activePayloadId || !state.activePayload) return;
  const currentNote = state.activePayload.pinnedNote || '';
  const newNote = prompt('Enter a pinned team memo or note for this payload:', currentNote);
  if (newNote === null) return;

  const cleanNote = newNote.trim();
  state.activePayload.pinnedNote = cleanNote;
  updatePayloadPinUI(state.activePayload.isPinned, cleanNote);

  try {
    await fetch(`/api/payloads/${state.activePayloadId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pinnedNote: cleanNote }),
    });
    toast(cleanNote ? 'Pinned note saved 📌' : 'Pinned note cleared', 'success');
  } catch (err) {
    toast(err.message, 'error');
  }
}

function togglePinSubPad() {
  const currentSub = getActiveSubPad();
  if (!currentSub) return;

  let subPins = [];
  try {
    subPins = JSON.parse(localStorage.getItem('fv_pinned_subpads') || '[]');
  } catch {}

  const isPinned = subPins.includes(currentSub.id);
  if (isPinned) {
    subPins = subPins.filter((id) => id !== currentSub.id);
    toast('Sub-pad tab unpinned', 'info');
  } else {
    subPins.push(currentSub.id);
    toast('Sub-pad tab pinned 📌', 'success');
  }
  localStorage.setItem('fv_pinned_subpads', JSON.stringify(subPins));
  renderSubPadTabs();
}

function renderWorkspace() {
  const p = state.activePayload;
  if (!p) {
    workspaceEl.hidden = true;
    placeholderEl.hidden = false;
    return;
  }

  placeholderEl.hidden = true;
  workspaceEl.hidden = false;

  // Header metadata
  wsNameEl.value = p.name || 'Untitled Payload';
  wsErpBadge.textContent = p.erp || 'ERP';
  const erpCol = getErpColor(p.erp);
  wsErpBadge.style.color = erpCol;
  wsErpBadge.style.borderColor = `${erpCol}44`;
  wsErpBadge.style.background = `${erpCol}18`;

  wsRegionBadge.textContent = `🌍 ${p.region || 'Global'}`;
  const regCol = getRegionColor(p.region);
  wsRegionBadge.style.color = regCol;
  wsRegionBadge.style.borderColor = `${regCol}44`;
  wsRegionBadge.style.background = `${regCol}18`;

  wsCatBadge.textContent = p.category || 'General';
  wsDescEl.textContent = p.description || 'Manage sub-pads, sample envelopes, and request/response payloads.';

  updatePayloadPinUI(p.isPinned, p.pinnedNote);
  renderSubPadTabs();
  renderActiveSubPad();
}

function renderSubPadTabs() {
  const p = state.activePayload;
  if (!p || !Array.isArray(p.subPads)) return;

  let subPins = [];
  try {
    subPins = JSON.parse(localStorage.getItem('fv_pinned_subpads') || '[]');
  } catch {}

  // Sort pinned subpads first
  const sortedSubPads = [...p.subPads].sort((a, b) => {
    const aPin = subPins.includes(a.id);
    const bPin = subPins.includes(b.id);
    if (aPin !== bPin) return aPin ? -1 : 1;
    return 0;
  });

  subpadsTabsEl.innerHTML = sortedSubPads.map((sub, idx) => {
    const isActive = sub.id === state.activeSubPadId;
    const isPinned = subPins.includes(sub.id);
    const formatIcon = sub.format === 'xml' ? '<>' : (sub.format === 'yaml' ? '📄' : '{ }');
    return `
    <button class="subpad-tab${isActive ? ' active' : ''}${isPinned ? ' is-pinned' : ''}" data-subpad-id="${sub.id}" title="${escapeHtml(sub.name)}">
      <span class="tab-fmt-icon">${formatIcon}</span>
      <span class="tab-title-text">${escapeHtml(sub.name || `Sub-Pad ${idx + 1}`)}</span>
      ${isPinned ? '<span class="tab-pin-icon" title="Pinned Tab">📌</span>' : ''}
    </button>`;
  }).join('');

  const currentSub = getActiveSubPad();
  if (btnPinSubpad && currentSub) {
    const isCurrentPinned = subPins.includes(currentSub.id);
    btnPinSubpad.textContent = isCurrentPinned ? '📍 Pinned' : '📌 Pin Tab';
    btnPinSubpad.classList.toggle('active', isCurrentPinned);
  }
}

function getActiveSubPad() {
  const p = state.activePayload;
  if (!p || !Array.isArray(p.subPads)) return null;
  return p.subPads.find((s) => s.id === state.activeSubPadId) || p.subPads[0] || null;
}

function renderActiveSubPad() {
  const sub = getActiveSubPad();
  if (!sub) {
    subpadEditor.value = '';
    activeSubpadNameEl.value = '';
    updateGutter();
    updateCounter();
    return;
  }

  state.activeSubPadId = sub.id;
  activeSubpadNameEl.value = sub.name || '';
  activeSubpadFormatEl.value = sub.format || 'json';
  subpadEditor.value = sub.content || '';

  renderSubPadHighlight();
  validateActiveSubPadContent();
  updateGutter();
  updateCounter();
}

/* ----------------------------------------------------- Code Tools & Syntax Highlighting */

function renderSubPadHighlight() {
  const text = subpadEditor.value;
  const fmt = activeSubpadFormatEl.value;

  if (typeof CodeTools !== 'undefined' && CodeTools.highlightCode) {
    const lang = fmt === 'xml' ? 'xml' : (fmt === 'yaml' ? 'yaml' : (fmt === 'javascript' ? 'javascript' : 'json'));
    subpadHighlightCode.innerHTML = CodeTools.highlightCode(text, lang);
  } else {
    subpadHighlightCode.textContent = text;
  }
}

function updateGutter() {
  const text = subpadEditor.value;
  const lineCount = (text.match(/\n/g) || []).length + 1;
  const lines = [];
  for (let i = 1; i <= lineCount; i++) {
    lines.push(i);
  }
  subpadGutter.textContent = lines.join('\n');
}

function updateCounter() {
  const text = subpadEditor.value;
  const lines = (text.match(/\n/g) || []).length + 1;
  const chars = text.length;
  subpadCounter.textContent = `${lines.toLocaleString()} lines · ${chars.toLocaleString()} chars`;
}

function validateActiveSubPadContent() {
  const text = subpadEditor.value.trim();
  const fmt = activeSubpadFormatEl.value;

  if (!text) {
    validationPill.textContent = 'Empty';
    validationPill.className = 'validation-pill';
    return;
  }

  if (fmt === 'json') {
    try {
      JSON.parse(text);
      validationPill.textContent = '✓ Valid JSON';
      validationPill.className = 'validation-pill success';
    } catch (err) {
      validationPill.textContent = '⚠ Invalid JSON';
      validationPill.className = 'validation-pill error';
      validationPill.title = err.message;
    }
  } else if (fmt === 'xml') {
    if (text.startsWith('<') && text.endsWith('>')) {
      validationPill.textContent = '✓ Valid XML Format';
      validationPill.className = 'validation-pill success';
    } else {
      validationPill.textContent = '⚠ Check XML tags';
      validationPill.className = 'validation-pill warning';
    }
  } else {
    validationPill.textContent = `● ${fmt.toUpperCase()}`;
    validationPill.className = 'validation-pill';
  }
}

/* ------------------------------------------------------------- Saving / Debouncing */

let saveTimeout = null;

function queueSave() {
  statusPill.textContent = 'Saving…';
  statusPill.className = 'pill warning';
  clearTimeout(saveTimeout);
  saveTimeout = setTimeout(saveCurrentPayloadToBackend, 600);
}

async function saveCurrentPayloadToBackend() {
  if (!state.activePayloadId || !state.activePayload) return;

  const currentSub = getActiveSubPad();
  if (currentSub) {
    currentSub.content = subpadEditor.value;
    currentSub.name = activeSubpadNameEl.value.trim() || currentSub.name;
    currentSub.format = activeSubpadFormatEl.value;
  }

  state.activePayload.name = wsNameEl.value.trim() || state.activePayload.name;

  try {
    const res = await fetch(`/api/payloads/${state.activePayloadId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: state.activePayload.name,
        erp: state.activePayload.erp,
        region: state.activePayload.region,
        category: state.activePayload.category,
        description: state.activePayload.description,
        subPads: state.activePayload.subPads,
      }),
    });

    if (!res.ok) throw new Error('Save failed.');
    const updated = await res.json();
    state.activePayload = updated;

    statusPill.textContent = '● Saved';
    statusPill.className = 'pill success';
    subpadSavedAt.textContent = `Last saved ${new Date().toLocaleTimeString()}`;
    loadPayloadsList();
  } catch (err) {
    statusPill.textContent = '⚠ Error saving';
    statusPill.className = 'pill error';
  }
}

/* ------------------------------------------------------------- Sub-Pad Operations */

function addNewSubPad() {
  const p = state.activePayload;
  if (!p) return;

  const newIndex = (p.subPads || []).length + 1;
  const newSub = {
    id: `sub_${Date.now()}`,
    name: `${newIndex}. Sub-Pad`,
    format: 'json',
    content: JSON.stringify({
      title: `Sub-Pad ${newIndex}`,
      region: p.region,
      erp: p.erp,
      data: {}
    }, null, 2),
  };

  if (!Array.isArray(p.subPads)) p.subPads = [];
  p.subPads.push(newSub);
  state.activeSubPadId = newSub.id;

  renderSubPadTabs();
  renderActiveSubPad();
  queueSave();
  toast(`Added new Sub-Pad "${newSub.name}"`, 'success');
}

function deleteCurrentSubPad() {
  const p = state.activePayload;
  if (!p || !Array.isArray(p.subPads) || p.subPads.length <= 1) {
    toast('Payload must have at least one sub-pad.', 'warning');
    return;
  }

  const sub = getActiveSubPad();
  if (!sub) return;

  if (!confirm(`Delete sub-pad "${sub.name}"?`)) return;

  p.subPads = p.subPads.filter((s) => s.id !== sub.id);
  state.activeSubPadId = p.subPads[0].id;

  renderSubPadTabs();
  renderActiveSubPad();
  queueSave();
  toast('Sub-pad removed', 'info');
}

function formatCurrentSubPad() {
  const fmt = activeSubpadFormatEl.value;
  const raw = subpadEditor.value;

  if (fmt === 'json') {
    try {
      const parsed = JSON.parse(raw);
      subpadEditor.value = JSON.stringify(parsed, null, 2);
      renderSubPadHighlight();
      validateActiveSubPadContent();
      updateGutter();
      updateCounter();
      queueSave();
      toast('Formatted JSON successfully', 'success');
    } catch (err) {
      toast(`Invalid JSON: ${err.message}`, 'error');
    }
  } else if (fmt === 'xml') {
    if (typeof CodeTools !== 'undefined' && CodeTools.formatXml) {
      subpadEditor.value = CodeTools.formatXml(raw);
    }
    renderSubPadHighlight();
    validateActiveSubPadContent();
    updateGutter();
    updateCounter();
    queueSave();
    toast('Formatted XML', 'success');
  } else {
    toast('Format is optimized for JSON and XML', 'info');
  }
}

function minifyCurrentSubPad() {
  const fmt = activeSubpadFormatEl.value;
  const raw = subpadEditor.value;

  if (fmt === 'json') {
    try {
      const parsed = JSON.parse(raw);
      subpadEditor.value = JSON.stringify(parsed);
      renderSubPadHighlight();
      validateActiveSubPadContent();
      updateGutter();
      updateCounter();
      queueSave();
      toast('Minified JSON', 'success');
    } catch (err) {
      toast(`Invalid JSON: ${err.message}`, 'error');
    }
  } else {
    // Basic whitespace trim
    subpadEditor.value = raw.replace(/>\s+</g, '><').trim();
    renderSubPadHighlight();
    validateActiveSubPadContent();
    updateGutter();
    updateCounter();
    queueSave();
    toast('Minified', 'success');
  }
}

/* ------------------------------------------------------------- Variables Evaluator */

function evaluateVariables(text) {
  const soldToVal = varSoldTo.value.trim() || '4321987';
  const regionVal = varRegion.value.trim() || (state.activePayload ? state.activePayload.region : 'APAC');
  const orderIdVal = varOrderId.value.trim() || 'SO-9901';
  const dateVal = varDate.value.trim() || new Date().toISOString().slice(0, 10);
  const erpVal = state.activePayload ? state.activePayload.erp : 'JDE';

  return text
    .replace(/\{\{soldTo\}\}/g, soldToVal)
    .replace(/\{\{region\}\}/g, regionVal)
    .replace(/\{\{orderId\}\}/g, orderIdVal)
    .replace(/\{\{date\}\}/g, dateVal)
    .replace(/\{\{erp\}\}/g, erpVal)
    .replace(/\{\{erpSystem\}\}/g, erpVal);
}

/* ------------------------------------------------------- Export / Send to Shared Pad */

async function sendSubPadToSharedPad() {
  const sub = getActiveSubPad();
  if (!state.activePayloadId || !sub) return;

  try {
    const res = await fetch(`/api/payloads/${state.activePayloadId}/send-to-pad`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ subPadId: sub.id }),
    });

    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Could not open in shared pad.');

    toast('Live Shared Pad created! Redirecting…', 'success');
    setTimeout(() => {
      window.location.href = data.padUrl;
    }, 400);
  } catch (err) {
    toast(err.message, 'error');
  }
}

function exportPayloadBundle() {
  const p = state.activePayload;
  if (!p) return;

  const bundle = {
    fileVaultPayloadVersion: '1.0',
    exportTimestamp: new Date().toISOString(),
    payload: p,
  };

  const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${(p.name || 'payload').replace(/[^a-z0-9_-]/gi, '_')}_bundle.json`;
  a.click();
  URL.revokeObjectURL(url);
  toast('Exported payload bundle JSON', 'success');
}

/* ------------------------------------------------------------- Modal Handlers */

function openCreateModal(templateId = 'blank', presetApiName = '') {
  state.isEditingMeta = false;
  modalTitle.textContent = 'Create New Enterprise Payload';
  
  if (presetApiName && PORTAL_API_CATALOG[presetApiName]) {
    cfgApiSelect.value = presetApiName;
    cfgPayloadName.value = presetApiName;
    cfgCategory.value = PORTAL_API_CATALOG[presetApiName].category;
    cfgDescription.value = PORTAL_API_CATALOG[presetApiName].desc;
  } else {
    cfgApiSelect.value = '';
    cfgPayloadName.value = '';
    cfgCategory.value = 'Orders & Deliveries';
    cfgDescription.value = '';
  }

  cfgRegion.value = 'APAC';
  cfgRegionCustom.hidden = true;
  cfgRegionCustom.value = '';
  cfgErp.value = 'USROTC';
  cfgErpCustom.hidden = true;
  cfgErpCustom.value = '';
  cfgStarterGroup.hidden = false;
  cfgTemplateSelect.value = templateId || 'blank';

  modalPayloadConfig.hidden = false;
  cfgPayloadName.focus();
}

function openEditMetaModal() {
  const p = state.activePayload;
  if (!p) return;

  state.isEditingMeta = true;
  modalTitle.textContent = 'Edit Payload Configuration';
  
  if (PORTAL_API_CATALOG[p.name]) {
    cfgApiSelect.value = p.name;
  } else {
    cfgApiSelect.value = 'CUSTOM';
  }
  cfgPayloadName.value = p.name || '';

  if (['APAC', 'EMEA', 'NA', 'LATAM', 'Global'].includes(p.region)) {
    cfgRegion.value = p.region;
    cfgRegionCustom.hidden = true;
  } else {
    cfgRegion.value = 'CUSTOM';
    cfgRegionCustom.hidden = false;
    cfgRegionCustom.value = p.region;
  }

  if (['USROTC', 'JDE', 'SAP', 'Oracle Cloud ERP', 'NetSuite', 'Salesforce', 'Dynamics 365'].includes(p.erp)) {
    cfgErp.value = p.erp;
    cfgErpCustom.hidden = true;
  } else {
    cfgErp.value = 'CUSTOM';
    cfgErpCustom.hidden = false;
    cfgErpCustom.value = p.erp;
  }

  cfgCategory.value = p.category || '';
  cfgDescription.value = p.description || '';
  cfgStarterGroup.hidden = true;

  modalPayloadConfig.hidden = false;
}

// API catalog selection change
cfgApiSelect?.addEventListener('change', () => {
  const val = cfgApiSelect.value;
  if (!val || val === 'CUSTOM') {
    cfgPayloadName.value = '';
    cfgPayloadName.focus();
    return;
  }

  const meta = PORTAL_API_CATALOG[val];
  if (meta) {
    cfgPayloadName.value = val;
    cfgCategory.value = meta.category;
    cfgDescription.value = meta.desc;
  }
});

async function saveModalPayload() {
  const name = cfgPayloadName.value.trim();
  if (!name) {
    toast('Payload name is required', 'error');
    return;
  }

  const region = cfgRegion.value === 'CUSTOM' ? (cfgRegionCustom.value.trim() || 'Custom Region') : cfgRegion.value;
  const erp = cfgErp.value === 'CUSTOM' ? (cfgErpCustom.value.trim() || 'Custom ERP') : cfgErp.value;
  const category = cfgCategory.value.trim() || 'General';
  const description = cfgDescription.value.trim();

  if (state.isEditingMeta) {
    if (!state.activePayloadId) return;
    try {
      const res = await fetch(`/api/payloads/${state.activePayloadId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, region, erp, category, description }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Update failed.');

      state.activePayload = data;
      renderWorkspace();
      modalPayloadConfig.hidden = true;
      toast('Payload updated', 'success');
    } catch (err) {
      toast(err.message, 'error');
    }
  } else {
    const tplVal = cfgTemplateSelect.value;
    const body = {
      name,
      region,
      erp,
      category,
      description,
    };
    if (tplVal && tplVal !== 'blank') {
      body.templateId = tplVal;
    }

    try {
      const res = await fetch('/api/payloads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Creation failed.');

      modalPayloadConfig.hidden = true;
      toast('Payload created successfully!', 'success');
      await openPayload(data.id);
    } catch (err) {
      toast(err.message, 'error');
    }
  }
}

/* ------------------------------------------------------------- Event Listeners */

// Region custom toggle
cfgRegion.addEventListener('change', () => {
  cfgRegionCustom.hidden = cfgRegion.value !== 'CUSTOM';
});

// ERP custom toggle
cfgErp.addEventListener('change', () => {
  cfgErpCustom.hidden = cfgErp.value !== 'CUSTOM';
});

// Region filter chips
regionChipsEl.addEventListener('click', (e) => {
  const chip = e.target.closest('.chip');
  if (!chip) return;

  regionChipsEl.querySelectorAll('.chip').forEach((c) => c.classList.remove('active'));
  chip.classList.add('active');
  state.selectedRegion = chip.dataset.region;
  loadPayloadsList();
});

// ERP dropdown filter
erpFilterEl.addEventListener('change', () => {
  state.selectedErp = erpFilterEl.value;
  loadPayloadsList();
});

// Search input debounce
let searchDebounceTimer;
searchEl.addEventListener('input', () => {
  clearTimeout(searchDebounceTimer);
  searchDebounceTimer = setTimeout(() => {
    state.searchQuery = searchEl.value.trim();
    loadPayloadsList();
  }, 250);
});

// Payloads item list click
payloadItemsEl.addEventListener('click', (e) => {
  const pinBtn = e.target.closest('[data-pin-id]');
  if (pinBtn) {
    e.stopPropagation();
    e.preventDefault();
    togglePinPayload(pinBtn.dataset.pinId);
    return;
  }
  const item = e.target.closest('[data-id]');
  if (item) openPayload(item.dataset.id);
});

// Sub-Pad tab switching
subpadsTabsEl.addEventListener('click', (e) => {
  const tab = e.target.closest('[data-subpad-id]');
  if (!tab) return;

  // Save current before switching
  const cur = getActiveSubPad();
  if (cur) cur.content = subpadEditor.value;

  state.activeSubPadId = tab.dataset.subpadId;
  renderSubPadTabs();
  renderActiveSubPad();
});

// Editor input
subpadEditor.addEventListener('input', () => {
  renderSubPadHighlight();
  validateActiveSubPadContent();
  updateGutter();
  updateCounter();
  queueSave();
});

// Scroll sync
subpadEditor.addEventListener('scroll', () => {
  subpadHighlight.scrollTop = subpadEditor.scrollTop;
  subpadHighlight.scrollLeft = subpadEditor.scrollLeft;
  subpadGutter.scrollTop = subpadEditor.scrollTop;
});

// Keyboard Tab key support inside code editor
subpadEditor.addEventListener('keydown', (e) => {
  if (e.key === 'Tab') {
    e.preventDefault();
    const s = subpadEditor.selectionStart;
    const end = subpadEditor.selectionEnd;
    subpadEditor.value = subpadEditor.value.substring(0, s) + '  ' + subpadEditor.value.substring(end);
    subpadEditor.selectionStart = subpadEditor.selectionEnd = s + 2;
    subpadEditor.dispatchEvent(new Event('input'));
  }
});

// Name & Format edits
activeSubpadNameEl.addEventListener('input', () => {
  const sub = getActiveSubPad();
  if (sub) {
    sub.name = activeSubpadNameEl.value.trim() || 'Sub-Pad';
    renderSubPadTabs();
    queueSave();
  }
});

activeSubpadFormatEl.addEventListener('change', () => {
  const sub = getActiveSubPad();
  if (sub) {
    sub.format = activeSubpadFormatEl.value;
    renderSubPadTabs();
    renderSubPadHighlight();
    validateActiveSubPadContent();
    queueSave();
  }
});

wsNameEl.addEventListener('input', () => {
  queueSave();
});

// Toolbar & Pin buttons
btnPinPayload?.addEventListener('click', () => togglePinPayload());
btnEditPayloadNote?.addEventListener('click', editPayloadPinnedNote);
payloadPinnedNoteContent?.addEventListener('click', editPayloadPinnedNote);
btnPinSubpad?.addEventListener('click', togglePinSubPad);
btnFormatSubpad.addEventListener('click', formatCurrentSubPad);
btnMinifySubpad.addEventListener('click', minifyCurrentSubPad);
btnCopySubpad.addEventListener('click', () => {
  navigator.clipboard.writeText(subpadEditor.value);
  toast('Payload copied to clipboard!', 'success');
});
btnDeleteSubpad.addEventListener('click', deleteCurrentSubPad);
btnAddSubpad.addEventListener('click', addNewSubPad);
btnSendToSharedPad.addEventListener('click', sendSubPadToSharedPad);
btnExportBundle.addEventListener('click', exportPayloadBundle);
btnEditMeta.addEventListener('click', openEditMetaModal);

// Variables toggle
btnVariablesToggle.addEventListener('click', () => {
  variablesPanel.hidden = !variablesPanel.hidden;
});
btnCloseVariables.addEventListener('click', () => {
  variablesPanel.hidden = true;
});

btnCopyEvaluated.addEventListener('click', () => {
  const evaluated = evaluateVariables(subpadEditor.value);
  navigator.clipboard.writeText(evaluated);
  toast('Copied payload with evaluated variables!', 'success');
});

btnViewEvaluated.addEventListener('click', () => {
  const evaluated = evaluateVariables(subpadEditor.value);
  evaluatedPreviewBox.textContent = evaluated;
  modalPreview.hidden = false;
});

btnPreviewCopy.addEventListener('click', () => {
  const text = evaluatedPreviewBox.textContent;
  navigator.clipboard.writeText(text);
  toast('Copied to clipboard', 'success');
});
btnPreviewClose.addEventListener('click', () => modalPreview.hidden = true);
btnPreviewDismiss.addEventListener('click', () => modalPreview.hidden = true);

// Modal action buttons
btnModalClose.addEventListener('click', () => modalPayloadConfig.hidden = true);
btnModalCancel.addEventListener('click', () => modalPayloadConfig.hidden = true);
btnModalSave.addEventListener('click', saveModalPayload);

document.getElementById('btn-new-payload').addEventListener('click', () => openCreateModal('blank'));
document.getElementById('btn-create-first-payload')?.addEventListener('click', () => openCreateModal('blank'));
document.getElementById('btn-load-jde-starter')?.addEventListener('click', () => openCreateModal('jde-soldto-order'));

btnDeletePayload.addEventListener('click', async () => {
  if (!state.activePayloadId) return;
  if (!confirm(`Are you sure you want to delete the entire payload "${state.activePayload.name}"?`)) return;

  try {
    const res = await fetch(`/api/payloads/${state.activePayloadId}`, { method: 'DELETE' });
    if (!res.ok) throw new Error('Delete failed.');

    toast('Payload deleted', 'info');
    state.activePayloadId = null;
    state.activePayload = null;
    renderWorkspace();
    loadPayloadsList();
  } catch (err) {
    toast(err.message, 'error');
  }
});

// Template Quick Links in Sidebar
document.getElementById('template-quick-links')?.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-tpl]');
  if (btn) openCreateModal(btn.dataset.tpl);
});

// API Quick Links in Sidebar
document.getElementById('api-quick-links')?.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-api]');
  if (btn) openCreateModal('blank', btn.dataset.api);
});

// Collapsible sidebar template boxes (persisted per user)
const tplBoxes = Array.from(document.querySelectorAll('.sidebar-templates-box'));

function persistTplBoxState() {
  const collapsed = tplBoxes
    .map((box, i) => (box.classList.contains('collapsed') ? i : -1))
    .filter((i) => i !== -1);
  localStorage.setItem('fv_collapsed_tpl_boxes', JSON.stringify(collapsed));
}

tplBoxes.forEach((box) => {
  const btn = box.querySelector('.templates-box-title');
  if (!btn) return;
  btn.addEventListener('click', () => {
    const collapsed = box.classList.toggle('collapsed');
    btn.setAttribute('aria-expanded', String(!collapsed));
    persistTplBoxState();
  });
});

(function restoreTplBoxState() {
  let saved = null;
  const raw = localStorage.getItem('fv_collapsed_tpl_boxes');
  try { saved = raw === null ? null : JSON.parse(raw); } catch { saved = null; }
  tplBoxes.forEach((box, i) => {
    // Collapsed by default so the payload list keeps the space; persists the user's choice
    const collapsed = saved === null ? true : saved.includes(i);
    box.classList.toggle('collapsed', collapsed);
    const btn = box.querySelector('.templates-box-title');
    if (btn) btn.setAttribute('aria-expanded', String(!collapsed));
  });
})();

/* ------------------------------------------------------------- Startup */

async function init() {
  await loadPayloadsList();
}

init();
