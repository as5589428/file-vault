/* JavaScript logic for Packages Tab (1-Click Offline node_modules installer) */

(function () {
  'use strict';

  /* ------------------------------------------------ State */
  const state = {
    selectedPackages: new Map(), // name -> version
    selectedDevPackages: new Map(), // name -> version
    presets: [],
    savedBundles: [],
    activeBuildId: null,
    activeEventSource: null,
    searchDebounceTimer: null,
  };

  /* ------------------------------------------------ DOM Elements */
  const el = {
    // Tabs
    subtabBtns: document.querySelectorAll('.packages-subtabs .subtab-btn'),
    tabPanes: document.querySelectorAll('.tab-pane'),
    bundlesCountTab: document.getElementById('bundles-count-tab'),

    // Hero stats
    statBundleCount: document.getElementById('stat-bundle-count'),
    statSavedBytes: document.getElementById('stat-saved-bytes'),

    // Presets
    presetCardsContainer: document.getElementById('preset-cards-container'),

    // Search
    npmSearchInput: document.getElementById('npm-search-input'),
    npmSearchBtn: document.getElementById('npm-search-btn'),
    searchSpinner: document.getElementById('search-spinner'),
    searchResultsList: document.getElementById('search-results-list'),

    // Quick add
    quickAddInput: document.getElementById('quick-add-input'),
    quickAddBtn: document.getElementById('quick-add-btn'),

    // Json import
    jsonDropzone: document.getElementById('json-dropzone'),
    jsonFilePicker: document.getElementById('json-file-picker'),
    chooseJsonBtn: document.getElementById('choose-json-btn'),
    toggleJsonPasteBtn: document.getElementById('toggle-json-paste-btn'),
    jsonPasteBox: document.getElementById('json-paste-box'),
    rawJsonTextarea: document.getElementById('raw-json-textarea'),
    parsePastedJsonBtn: document.getElementById('parse-pasted-json-btn'),
    clearPastedJsonBtn: document.getElementById('clear-pasted-json-btn'),

    // Basket
    basketList: document.getElementById('basket-list'),
    basketEmptyState: document.getElementById('basket-empty-state'),
    basketCountLabel: document.getElementById('basket-count-label'),
    clearBasketBtn: document.getElementById('clear-basket-btn'),

    // Settings & Build
    bundleNameInput: document.getElementById('bundle-name-input'),
    optIncludeDev: document.getElementById('opt-include-dev'),
    optSaveVault: document.getElementById('opt-save-vault'),
    btnStartBuild: document.getElementById('btn-start-build'),

    // Bundles list
    bundlesGrid: document.getElementById('bundles-grid'),
    bundlesEmpty: document.getElementById('bundles-empty'),
    bundlesSearchInput: document.getElementById('bundles-search-input'),
    refreshBundlesBtn: document.getElementById('refresh-bundles-btn'),
    gotoBuilderBtn: document.getElementById('goto-builder-btn'),

    // Single pack
    singlePkgInput: document.getElementById('single-pkg-input'),
    btnDownloadTgz: document.getElementById('btn-download-tgz'),

    // Guide
    guidePsCommand: document.getElementById('guide-ps-command'),
    guideBashCommand: document.getElementById('guide-bash-command'),
    copyGuidePs: document.getElementById('copy-guide-ps'),
    copyGuideBash: document.getElementById('copy-guide-bash'),

    // Modal
    buildModal: document.getElementById('build-modal'),
    closeBuildModalBtn: document.getElementById('close-build-modal-btn'),
    buildModalTitle: document.getElementById('build-modal-title'),
    buildStatusDot: document.getElementById('build-status-dot'),
    buildStatusText: document.getElementById('build-status-text'),
    buildLogsViewer: document.getElementById('build-logs-viewer'),
    copyLogsBtn: document.getElementById('copy-logs-btn'),
    buildCompleteBox: document.getElementById('build-complete-box'),
    completeSummaryText: document.getElementById('complete-summary-text'),
    modalDownloadBtn: document.getElementById('modal-download-btn'),
    modalPowershellCmd: document.getElementById('modal-powershell-cmd'),
    modalCopyPsBtn: document.getElementById('modal-copy-ps-btn'),

    // Steps
    stepInit: document.getElementById('step-init'),
    stepInstall: document.getElementById('step-install'),
    stepZip: document.getElementById('step-zip'),
    stepSave: document.getElementById('step-save'),
    stepReady: document.getElementById('step-ready'),
  };

  /* ------------------------------------------------ Initialization */

  async function init() {
    setupTabSwitching();
    setupEventListeners();
    updateGuideCommandSnippets();
    await Promise.all([
      loadPresets(),
      loadSavedBundles(),
      loadStats(),
    ]);

    // Check URL query parameters (e.g. ?preset=express or ?tab=bundles)
    const urlParams = new URLSearchParams(window.location.search);
    const tabParam = urlParams.get('tab');
    if (tabParam) {
      switchTab(tabParam);
    }
  }

  /* ------------------------------------------------ Tabs */

  function setupTabSwitching() {
    el.subtabBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const targetTab = btn.getAttribute('data-tab');
        switchTab(targetTab);
      });
    });

    if (el.gotoBuilderBtn) {
      el.gotoBuilderBtn.addEventListener('click', () => switchTab('builder'));
    }
  }

  function switchTab(tabId) {
    el.subtabBtns.forEach((btn) => {
      const active = btn.getAttribute('data-tab') === tabId;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
    });

    el.tabPanes.forEach((pane) => {
      const active = pane.id === `tab-${tabId}`;
      pane.classList.toggle('active', active);
      pane.hidden = !active;
    });

    if (tabId === 'bundles') {
      loadSavedBundles();
    }
  }

  /* ------------------------------------------------ Guide Snippets */

  function updateGuideCommandSnippets() {
    const origin = window.location.origin;
    const psCmd = `Invoke-WebRequest -Uri "${origin}/api/packages/bundles/<BUNDLE_ID>/download" -OutFile "node_modules.zip" -UseBasicParsing; Expand-Archive -Path "node_modules.zip" -DestinationPath . -Force; Remove-Item "node_modules.zip"`;
    const bashCmd = `curl -L -o node_modules.zip "${origin}/api/packages/bundles/<BUNDLE_ID>/download" && tar -xf node_modules.zip && rm node_modules.zip`;

    if (el.guidePsCommand) el.guidePsCommand.textContent = psCmd;
    if (el.guideBashCommand) el.guideBashCommand.textContent = bashCmd;

    if (el.copyGuidePs) {
      el.copyGuidePs.onclick = () => copyToClipboard(psCmd, 'Cloud PC PowerShell command copied!');
    }
    if (el.copyGuideBash) {
      el.copyGuideBash.onclick = () => copyToClipboard(bashCmd, 'Cloud PC Bash command copied!');
    }
  }

  /* ------------------------------------------------ Presets */

  async function loadPresets() {
    try {
      const res = await fetch('/api/packages/presets');
      const data = await res.json();
      state.presets = data.presets || [];
      renderPresets();
    } catch (err) {
      console.warn('[packages] Failed to load presets:', err);
    }
  }

  function renderPresets() {
    if (!el.presetCardsContainer) return;
    el.presetCardsContainer.innerHTML = state.presets.map((p) => {
      const totalCount = (p.packages?.length || 0) + (p.devDependencies?.length || 0);
      const pkgChips = (p.packages || []).slice(0, 4).map((pkg) => {
        const name = pkg.split('@')[0];
        return `<span class="preset-chip">${escapeHtml(name)}</span>`;
      }).join('');
      const moreCount = (p.packages?.length || 0) > 4 ? `+${(p.packages.length - 4)} more` : '';

      return `
        <div class="preset-card card" data-preset-id="${escapeHtml(p.id)}">
          <div class="preset-card-head">
            <div class="preset-icon-wrap" data-icon="${escapeHtml(p.icon || 'box')}"></div>
            <div>
              <div class="preset-title">${escapeHtml(p.name)}</div>
              <div class="preset-pkg-count">${totalCount} packages</div>
            </div>
          </div>
          <p class="preset-desc">${escapeHtml(p.description)}</p>
          <div class="preset-chips-wrap">
            ${pkgChips}
            ${moreCount ? `<span class="preset-chip more">${moreCount}</span>` : ''}
          </div>
          <button type="button" class="btn small primary load-preset-btn" data-preset-id="${escapeHtml(p.id)}">
            <span data-icon="plus"></span> Load Stack
          </button>
        </div>
      `;
    }).join('');

    // Hydrate icons
    hydrateIcons(el.presetCardsContainer);

    // Attach click listeners
    el.presetCardsContainer.querySelectorAll('.load-preset-btn').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const id = btn.getAttribute('data-preset-id');
        loadPresetById(id);
      });
    });
  }

  function loadPresetById(presetId) {
    const preset = state.presets.find((p) => p.id === presetId);
    if (!preset) return;

    for (const pkg of preset.packages || []) {
      const [name, version] = parsePackageSpec(pkg);
      if (name) state.selectedPackages.set(name, version || 'latest');
    }

    for (const pkg of preset.devDependencies || []) {
      const [name, version] = parsePackageSpec(pkg);
      if (name) state.selectedDevPackages.set(name, version || 'latest');
    }

    if (preset.name) {
      el.bundleNameInput.value = preset.name.toLowerCase().replace(/[^a-z0-9]/g, '-').replace(/-+/g, '-');
    }

    renderBasket();
    toast(`Loaded ${preset.name} stack into queue!`, 'success');
  }

  /* ------------------------------------------------ npm Search */

  function setupNpmSearch() {
    if (!el.npmSearchInput) return;

    el.npmSearchInput.addEventListener('input', () => {
      clearTimeout(state.searchDebounceTimer);
      const query = el.npmSearchInput.value.trim();
      if (!query) {
        if (el.searchResultsList) el.searchResultsList.hidden = true;
        if (el.searchSpinner) el.searchSpinner.hidden = true;
        return;
      }
      state.searchDebounceTimer = setTimeout(() => executeNpmSearch(query), 350);
    });

    if (el.npmSearchBtn) {
      el.npmSearchBtn.addEventListener('click', () => {
        const query = el.npmSearchInput.value.trim();
        if (query) executeNpmSearch(query);
      });
    }
  }

  async function executeNpmSearch(query) {
    if (!query) return;
    if (el.searchSpinner) el.searchSpinner.hidden = false;
    if (el.searchResultsList) el.searchResultsList.hidden = true;

    try {
      const res = await fetch(`/api/packages/search?q=${encodeURIComponent(query)}&limit=10`);
      const data = await res.json();
      renderSearchResults(data.results || [], query);
    } catch (err) {
      console.error('[npm search error]', err);
      toast('Failed to search npm registry.', 'danger');
    } finally {
      if (el.searchSpinner) el.searchSpinner.hidden = true;
    }
  }

  function renderSearchResults(results, query) {
    if (!el.searchResultsList) return;

    if (!results || results.length === 0) {
      el.searchResultsList.innerHTML = `
        <div class="search-empty-state">
          <p>No npm packages found for "<strong>${escapeHtml(query)}</strong>".</p>
          <span class="hint">Check spelling or enter the exact package name above.</span>
        </div>
      `;
      el.searchResultsList.hidden = false;
      return;
    }

    el.searchResultsList.innerHTML = results.map((pkg) => {
      const isAlreadyAdded = state.selectedPackages.has(pkg.name) || state.selectedDevPackages.has(pkg.name);
      return `
        <div class="search-result-item" data-package-name="${escapeHtml(pkg.name)}" data-version="${escapeHtml(pkg.version || 'latest')}">
          <div class="search-result-info">
            <div class="search-result-header">
              <span class="search-pkg-name">${escapeHtml(pkg.name)}</span>
              <span class="search-pkg-version">v${escapeHtml(pkg.version || 'latest')}</span>
              <span class="search-pkg-author">&bull; by ${escapeHtml(pkg.publisher || 'unknown')}</span>
            </div>
            <p class="search-pkg-desc">${escapeHtml(pkg.description || 'No description available.')}</p>
          </div>
          <div class="search-result-action">
            <button type="button" class="btn small ${isAlreadyAdded ? 'secondary' : 'primary'} add-search-pkg-btn"
                    data-package="${escapeHtml(pkg.name)}" data-version="${escapeHtml(pkg.version || 'latest')}">
              ${isAlreadyAdded ? '<span data-icon="check"></span> Added' : '<span data-icon="plus"></span> Add'}
            </button>
          </div>
        </div>
      `;
    }).join('');

    hydrateIcons(el.searchResultsList);
    el.searchResultsList.hidden = false;

    // Attach click events
    el.searchResultsList.querySelectorAll('.add-search-pkg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const pkgName = btn.getAttribute('data-package');
        const pkgVer = btn.getAttribute('data-version') || 'latest';
        addPackageToBasket(pkgName, `^${pkgVer}`);
        btn.innerHTML = '<span data-icon="check"></span> Added';
        btn.classList.remove('primary');
        btn.classList.add('secondary');
        hydrateIcons(btn);
      });
    });
  }

  /* ------------------------------------------------ Quick Add & Command Paste */

  function setupQuickAdd() {
    if (!el.quickAddBtn || !el.quickAddInput) return;

    const handleAdd = () => {
      const input = el.quickAddInput.value.trim();
      if (!input) return;

      // Handle raw `npm i ...` or `npm install ...` or `pnpm add ...` or space/comma list
      let cleaned = input;
      cleaned = cleaned.replace(/^(npm|pnpm|yarn)\s+(i|install|add)\s+/i, '');

      // Parse flags e.g. -D, --save-dev, --save
      const tokens = cleaned.split(/[\s,]+/).filter(Boolean);
      let isDev = false;
      let addedCount = 0;

      for (const token of tokens) {
        if (token === '-D' || token === '--save-dev') {
          isDev = true;
          continue;
        }
        if (token.startsWith('-')) continue; // skip flags like -S, -g, --save

        const [name, version] = parsePackageSpec(token);
        if (name) {
          if (isDev) {
            state.selectedDevPackages.set(name, version || 'latest');
          } else {
            state.selectedPackages.set(name, version || 'latest');
          }
          addedCount++;
        }
      }

      if (addedCount > 0) {
        renderBasket();
        el.quickAddInput.value = '';
        toast(`Added ${addedCount} package${addedCount > 1 ? 's' : ''} to queue!`, 'success');
      } else {
        toast('Please enter valid package names.', 'warning');
      }
    };

    el.quickAddBtn.addEventListener('click', handleAdd);
    el.quickAddInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        handleAdd();
      }
    });
  }

  /* ------------------------------------------------ package.json Drop & Paste */

  function setupJsonImport() {
    if (!el.jsonDropzone) return;

    if (el.chooseJsonBtn && el.jsonFilePicker) {
      el.chooseJsonBtn.onclick = () => el.jsonFilePicker.click();
      el.jsonFilePicker.onchange = (e) => {
        const file = e.target.files?.[0];
        if (file) handleJsonFile(file);
      };
    }

    // Drag and drop
    el.jsonDropzone.ondragover = (e) => {
      e.preventDefault();
      el.jsonDropzone.classList.add('drag-over');
    };
    el.jsonDropzone.ondragleave = () => el.jsonDropzone.classList.remove('drag-over');
    el.jsonDropzone.ondrop = (e) => {
      e.preventDefault();
      el.jsonDropzone.classList.remove('drag-over');
      const file = e.dataTransfer?.files?.[0];
      if (file) handleJsonFile(file);
    };

    // Toggle raw paste
    if (el.toggleJsonPasteBtn && el.jsonPasteBox) {
      el.toggleJsonPasteBtn.onclick = () => {
        el.jsonPasteBox.hidden = !el.jsonPasteBox.hidden;
      };
    }

    if (el.parsePastedJsonBtn && el.rawJsonTextarea) {
      el.parsePastedJsonBtn.onclick = () => {
        const content = el.rawJsonTextarea.value.trim();
        if (!content) return toast('Paste package.json text first.', 'warning');
        parseAndApplyJson(content);
      };
    }

    if (el.clearPastedJsonBtn && el.rawJsonTextarea) {
      el.clearPastedJsonBtn.onclick = () => {
        el.rawJsonTextarea.value = '';
      };
    }
  }

  function handleJsonFile(file) {
    if (!file.name.endsWith('.json')) {
      return toast('Please select a valid package.json file.', 'warning');
    }

    const reader = new FileReader();
    reader.onload = (e) => {
      const content = e.target?.result;
      if (typeof content === 'string') {
        parseAndApplyJson(content, file.name);
      }
    };
    reader.readAsText(file);
  }

  function parseAndApplyJson(jsonString) {
    try {
      const data = JSON.parse(jsonString);
      let count = 0;

      if (data.dependencies && typeof data.dependencies === 'object') {
        for (const [name, version] of Object.entries(data.dependencies)) {
          state.selectedPackages.set(name, String(version));
          count++;
        }
      }

      if (data.devDependencies && typeof data.devDependencies === 'object') {
        for (const [name, version] of Object.entries(data.devDependencies)) {
          state.selectedDevPackages.set(name, String(version));
          count++;
        }
      }

      if (data.name && typeof data.name === 'string') {
        el.bundleNameInput.value = data.name.replace(/[^a-z0-9_-]/gi, '-');
      }

      renderBasket();
      toast(`Successfully imported ${count} packages from package.json!`, 'success');
      if (el.jsonPasteBox) el.jsonPasteBox.hidden = true;
    } catch (err) {
      toast(`Invalid JSON format: ${err.message}`, 'danger');
    }
  }

  /* ------------------------------------------------ Basket Management */

  function addPackageToBasket(name, version = 'latest', isDev = false) {
    if (!name) return;
    if (isDev) {
      state.selectedDevPackages.set(name, version);
    } else {
      state.selectedPackages.set(name, version);
    }
    renderBasket();
    toast(`Added ${name} to queue`, 'info');
  }

  function removePackageFromBasket(name, isDev = false) {
    if (isDev) {
      state.selectedDevPackages.delete(name);
    } else {
      state.selectedPackages.delete(name);
    }
    renderBasket();
  }

  function clearBasket() {
    state.selectedPackages.clear();
    state.selectedDevPackages.clear();
    renderBasket();
    toast('Queue cleared.', 'info');
  }

  function renderBasket() {
    const totalCount = state.selectedPackages.size + state.selectedDevPackages.size;

    if (el.basketCountLabel) {
      el.basketCountLabel.textContent = `${totalCount} package${totalCount === 1 ? '' : 's'} queued`;
    }

    if (el.btnStartBuild) {
      el.btnStartBuild.disabled = totalCount === 0;
    }

    if (!el.basketList) return;

    if (totalCount === 0) {
      el.basketList.innerHTML = `
        <div class="basket-empty-state" id="basket-empty-state">
          <div class="empty-icon" data-icon="box"></div>
          <p>No packages selected yet.</p>
          <span class="hint">Click a popular stack above or search npm to add packages.</span>
        </div>
      `;
      hydrateIcons(el.basketList);
      return;
    }

    const items = [];

    // Dependencies
    for (const [name, version] of state.selectedPackages.entries()) {
      items.push(renderBasketItem(name, version, false));
    }

    // Dev Dependencies
    for (const [name, version] of state.selectedDevPackages.entries()) {
      items.push(renderBasketItem(name, version, true));
    }

    el.basketList.innerHTML = items.join('');
    hydrateIcons(el.basketList);

    // Attach listeners for removal and version editing
    el.basketList.querySelectorAll('.btn-remove-pkg').forEach((btn) => {
      btn.addEventListener('click', () => {
        const pkgName = btn.getAttribute('data-package');
        const isDev = btn.getAttribute('data-dev') === 'true';
        removePackageFromBasket(pkgName, isDev);
      });
    });

    el.basketList.querySelectorAll('.basket-item-version-input').forEach((input) => {
      input.addEventListener('change', () => {
        const pkgName = input.getAttribute('data-package');
        const isDev = input.getAttribute('data-dev') === 'true';
        const newVer = input.value.trim() || 'latest';
        if (isDev) {
          state.selectedDevPackages.set(pkgName, newVer);
        } else {
          state.selectedPackages.set(pkgName, newVer);
        }
      });
    });
  }

  function renderBasketItem(name, version, isDev) {
    return `
      <div class="basket-item ${isDev ? 'is-dev' : ''}">
        <div class="basket-item-left">
          <span class="basket-pkg-icon" data-icon="box"></span>
          <span class="basket-pkg-name">${escapeHtml(name)}</span>
          ${isDev ? '<span class="dev-badge">dev</span>' : ''}
        </div>
        <div class="basket-item-right">
          <input type="text" class="basket-item-version-input" data-package="${escapeHtml(name)}" data-dev="${isDev}"
                 value="${escapeHtml(version)}" title="Specify semantic version or tag">
          <button type="button" class="btn-remove-pkg" data-package="${escapeHtml(name)}" data-dev="${isDev}" title="Remove package">
            &times;
          </button>
        </div>
      </div>
    `;
  }

  /* ------------------------------------------------ 1-Click Build Runner */

  async function startBuild() {
    const totalCount = state.selectedPackages.size + state.selectedDevPackages.size;
    if (totalCount === 0) {
      return toast('Please select at least one package to bundle.', 'warning');
    }

    const bundleName = (el.bundleNameInput?.value || 'cloudpc-node-modules').trim();
    const includeDev = el.optIncludeDev?.checked !== false;
    const saveToVault = el.optSaveVault?.checked !== false;

    const depObj = {};
    for (const [k, v] of state.selectedPackages.entries()) depObj[k] = v;

    const devObj = {};
    if (includeDev) {
      for (const [k, v] of state.selectedDevPackages.entries()) devObj[k] = v;
    }

    // Open Build Modal immediately
    openBuildModal(bundleName);

    try {
      const res = await fetch('/api/packages/build', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: bundleName,
          packages: Object.entries(depObj).map(([k, v]) => `${k}@${v}`),
          devPackages: Object.entries(devObj).map(([k, v]) => `${k}@${v}`),
          includeDev,
          saveToVault,
        }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || `Build submission failed with status ${res.status}`);
      }

      const buildData = await res.json();
      state.activeBuildId = buildData.buildId;

      // Connect to SSE stream
      connectBuildStream(buildData.buildId);
    } catch (err) {
      updateBuildStatus('failed', err.message);
      appendTerminalLog(`[error] ${err.message}`);
    }
  }

  function openBuildModal(bundleName) {
    if (!el.buildModal) return;
    el.buildModal.hidden = false;
    document.body.style.overflow = 'hidden';

    if (el.buildModalTitle) el.buildModalTitle.textContent = `Building: ${bundleName}.zip`;
    if (el.buildLogsViewer) el.buildLogsViewer.innerHTML = '';
    if (el.buildCompleteBox) el.buildCompleteBox.hidden = true;

    // Reset steps
    resetSteps();
    setStepActive(el.stepInit);
    updateBuildStatus('starting', 'Initializing workspace...');
  }

  function closeBuildModal() {
    if (!el.buildModal) return;
    el.buildModal.hidden = true;
    document.body.style.overflow = '';

    if (state.activeEventSource) {
      state.activeEventSource.close();
      state.activeEventSource = null;
    }
  }

  function resetSteps() {
    [el.stepInit, el.stepInstall, el.stepZip, el.stepSave, el.stepReady].forEach((s) => {
      if (s) {
        s.classList.remove('active', 'completed', 'error');
      }
    });
  }

  function setStepActive(stepEl) {
    if (!stepEl) return;
    stepEl.classList.add('active');
    stepEl.classList.remove('completed');
  }

  function setStepCompleted(stepEl) {
    if (!stepEl) return;
    stepEl.classList.remove('active');
    stepEl.classList.add('completed');
  }

  function updateBuildStatus(status, text) {
    if (el.buildStatusText) el.buildStatusText.textContent = text;
    if (el.buildStatusDot) {
      el.buildStatusDot.className = `build-status-dot pulse ${status}`;
    }

    if (status === 'installing') {
      setStepCompleted(el.stepInit);
      setStepActive(el.stepInstall);
    } else if (status === 'compressing') {
      setStepCompleted(el.stepInstall);
      setStepActive(el.stepZip);
    } else if (status === 'saving') {
      setStepCompleted(el.stepZip);
      setStepActive(el.stepSave);
    } else if (status === 'ready') {
      setStepCompleted(el.stepSave);
      setStepCompleted(el.stepReady);
    }
  }

  function cleanLogMessage(msg) {
    if (!msg || typeof msg !== 'string') return '';
    return msg.replace(/[\u001b\u009b][[()#;?]*(?:[0-9]{1,4}(?:;[0-9]{0,4})*)?[0-9A-ORZcf-nqry=><]/g, '').trim();
  }

  function appendTerminalLog(message) {
    if (!el.buildLogsViewer) return;
    const cleanMsg = cleanLogMessage(message);
    if (!cleanMsg) return;

    const line = document.createElement('div');
    line.className = 'log-line';

    if (cleanMsg.includes('[fatal') || cleanMsg.includes('[error') || cleanMsg.toLowerCase().includes('err!')) {
      line.classList.add('log-error');
    } else if (cleanMsg.includes('[complete') || cleanMsg.includes('success')) {
      line.classList.add('log-success');
    } else if (cleanMsg.includes('[zip') || cleanMsg.includes('[vault')) {
      line.classList.add('log-highlight');
    }

    line.textContent = cleanMsg;
    el.buildLogsViewer.appendChild(line);
    el.buildLogsViewer.scrollTop = el.buildLogsViewer.scrollHeight;
  }

  function connectBuildStream(buildId) {
    if (state.activeEventSource) {
      state.activeEventSource.close();
    }

    const sseUrl = `/api/packages/builds/${encodeURIComponent(buildId)}/stream`;
    const es = new EventSource(sseUrl);
    state.activeEventSource = es;

    es.onmessage = (e) => {
      try {
        const data = JSON.parse(e.data);
        if (data.type === 'log') {
          appendTerminalLog(data.message);
        } else if (data.type === 'status') {
          handleStatusChange(data.status);
        } else if (data.type === 'complete') {
          handleBuildComplete(data.result);
          es.close();
        } else if (data.type === 'error') {
          handleBuildError(data.error);
          es.close();
        }
      } catch (err) {
        console.warn('[sse parse error]', err);
      }
    };

    es.onerror = () => {
      // Fallback to polling if SSE disconnects
      pollBuildStatus(buildId);
    };
  }

  async function pollBuildStatus(buildId) {
    try {
      const res = await fetch(`/api/packages/builds/${encodeURIComponent(buildId)}/status`);
      if (!res.ok) return;
      const data = await res.json();
      if (data.status === 'ready' && data.result) {
        handleBuildComplete(data.result);
      } else if (data.status === 'failed') {
        handleBuildError(data.error);
      } else {
        setTimeout(() => pollBuildStatus(buildId), 2000);
      }
    } catch {}
  }

  function handleStatusChange(status) {
    if (status === 'installing') {
      updateBuildStatus('installing', 'Running npm install on server...');
    } else if (status === 'compressing') {
      updateBuildStatus('compressing', 'Compressing node_modules into zip archive...');
    } else if (status === 'saving') {
      updateBuildStatus('saving', 'Archiving bundle to MongoDB GridFS storage...');
    }
  }

  function handleBuildComplete(result) {
    updateBuildStatus('ready', 'node_modules.zip is Ready for Cloud PC!');
    if (el.buildStatusDot) el.buildStatusDot.className = 'build-status-dot ready';

    const origin = window.location.origin;
    const downloadUrl = `${origin}/api/packages/bundles/${result.buildId || result._id}/download`;

    if (el.completeSummaryText) {
      el.completeSummaryText.textContent = `${result.packageCount} top packages &bull; ${result.fileCount?.toLocaleString() || 0} files &bull; ${formatBytes(result.zipSize)} compressed`;
    }

    if (el.modalDownloadBtn) {
      el.modalDownloadBtn.href = downloadUrl;
      el.modalDownloadBtn.setAttribute('download', result.filename || 'node_modules.zip');
    }

    // 1-Click PowerShell command for Cloud PC terminal
    const psCmd = `Invoke-WebRequest -Uri "${downloadUrl}" -OutFile "node_modules.zip" -UseBasicParsing; Expand-Archive -Path "node_modules.zip" -DestinationPath . -Force; Remove-Item "node_modules.zip"`;
    if (el.modalPowershellCmd) {
      el.modalPowershellCmd.textContent = psCmd;
    }

    if (el.modalCopyPsBtn) {
      el.modalCopyPsBtn.onclick = () => copyToClipboard(psCmd, '1-Click PowerShell command copied!');
    }

    if (el.buildCompleteBox) {
      el.buildCompleteBox.hidden = false;
      hydrateIcons(el.buildCompleteBox);
    }

    toast('🎉 node_modules bundle ready!', 'success');
    loadSavedBundles();
    loadStats();
  }

  function handleBuildError(errorMsg) {
    updateBuildStatus('failed', `Build failed: ${errorMsg}`);
    appendTerminalLog(`[fatal] ${errorMsg}`);
    if (el.buildStatusDot) el.buildStatusDot.className = 'build-status-dot failed';
    toast(`Build failed: ${errorMsg}`, 'danger');
  }

  /* ------------------------------------------------ Saved Bundles Library */

  async function loadSavedBundles() {
    try {
      const query = (el.bundlesSearchInput?.value || '').trim();
      const url = `/api/packages/bundles?limit=30${query ? `&search=${encodeURIComponent(query)}` : ''}`;
      const res = await fetch(url);
      const data = await res.json();
      state.savedBundles = data.bundles || [];

      if (el.bundlesCountTab) {
        el.bundlesCountTab.textContent = String(data.total || 0);
      }

      renderSavedBundles();
    } catch (err) {
      console.warn('[packages] load bundles error:', err);
    }
  }

  function renderSavedBundles() {
    if (!el.bundlesGrid || !el.bundlesEmpty) return;

    if (state.savedBundles.length === 0) {
      el.bundlesGrid.innerHTML = '';
      el.bundlesEmpty.hidden = false;
      return;
    }

    el.bundlesEmpty.hidden = true;
    const origin = window.location.origin;

    el.bundlesGrid.innerHTML = state.savedBundles.map((b) => {
      const bundleId = b.buildId || b._id;
      const downloadUrl = `${origin}/api/packages/bundles/${bundleId}/download`;
      const psCommand = `Invoke-WebRequest -Uri "${downloadUrl}" -OutFile "node_modules.zip" -UseBasicParsing; Expand-Archive -Path "node_modules.zip" -DestinationPath . -Force; Remove-Item "node_modules.zip"`;
      const bashCommand = `curl -L -o node_modules.zip "${downloadUrl}" && tar -xf node_modules.zip && rm node_modules.zip`;

      const depsList = Object.keys(b.dependencies || {});
      const devDepsList = Object.keys(b.devDependencies || {});
      const allPkgs = [...depsList, ...devDepsList];

      const chipsHtml = allPkgs.slice(0, 5).map((pkg) => {
        return `<span class="bundle-chip">${escapeHtml(pkg)}</span>`;
      }).join('');
      const moreChips = allPkgs.length > 5 ? `<span class="bundle-chip more">+${allPkgs.length - 5} more</span>` : '';

      return `
        <div class="bundle-card card" data-bundle-id="${escapeHtml(bundleId)}">
          <div class="bundle-card-top">
            <div class="bundle-title-area">
              <span class="bundle-icon" data-icon="archive"></span>
              <div>
                <h4 class="bundle-name">${escapeHtml(b.filename || b.name)}</h4>
                <div class="bundle-meta">
                  <span>${formatBytes(b.zipSize)}</span>
                  &bull; <span>${b.fileCount ? `${b.fileCount.toLocaleString()} files` : 'node_modules'}</span>
                  &bull; <span>${timeAgo(b.createdAt)}</span>
                </div>
              </div>
            </div>
            <button class="btn tiny danger-outline delete-bundle-btn" data-bundle-id="${escapeHtml(bundleId)}" title="Delete bundle">
              <span data-icon="trash"></span>
            </button>
          </div>

          <div class="bundle-chips-row">
            ${chipsHtml}
            ${moreChips}
          </div>

          <div class="bundle-actions-row">
            <a href="${downloadUrl}" class="btn small primary" download="${escapeHtml(b.filename || 'node_modules.zip')}">
              <span data-icon="download"></span> Download .zip (${formatBytes(b.zipSize)})
            </a>
            <button class="btn small copy-ps-cmd-btn" data-ps="${escapeHtml(psCommand)}" title="Copy 1-Click Cloud PC PowerShell command">
              <span data-icon="terminal"></span> 1-Click PowerShell
            </button>
            <button class="btn small copy-bash-cmd-btn" data-bash="${escapeHtml(bashCommand)}" title="Copy Bash curl command">
              <span data-icon="copy"></span> Bash
            </button>
          </div>
        </div>
      `;
    }).join('');

    hydrateIcons(el.bundlesGrid);

    // Attach copy actions
    el.bundlesGrid.querySelectorAll('.copy-ps-cmd-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cmd = btn.getAttribute('data-ps');
        copyToClipboard(cmd, 'Cloud PC PowerShell command copied! Paste into Cloud PC PowerShell terminal.');
      });
    });

    el.bundlesGrid.querySelectorAll('.copy-bash-cmd-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cmd = btn.getAttribute('data-bash');
        copyToClipboard(cmd, 'Bash command copied!');
      });
    });

    // Attach delete action
    el.bundlesGrid.querySelectorAll('.delete-bundle-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-bundle-id');
        const confirmed = await showConfirmModal({
          title: 'Delete Package Bundle?',
          message: 'Are you sure you want to delete this offline node_modules bundle from File Vault?',
          confirmText: 'Delete',
          danger: true,
        });

        if (confirmed) {
          try {
            const res = await fetch(`/api/packages/bundles/${encodeURIComponent(id)}`, { method: 'DELETE' });
            if (res.ok) {
              toast('Bundle removed.', 'info');
              loadSavedBundles();
              loadStats();
            }
          } catch (e) {
            toast('Failed to delete bundle.', 'danger');
          }
        }
      });
    });
  }

  /* ------------------------------------------------ Single Package Pack */

  function setupSinglePack() {
    if (!el.btnDownloadTgz || !el.singlePkgInput) return;

    el.btnDownloadTgz.addEventListener('click', () => {
      const pkg = el.singlePkgInput.value.trim();
      if (!pkg) return toast('Please specify a package name.', 'warning');

      toast(`Packing offline tarball for ${pkg}...`, 'info');
      const downloadUrl = `/api/packages/pack?package=${encodeURIComponent(pkg)}`;
      window.location.href = downloadUrl;
    });
  }

  /* ------------------------------------------------ Stats */

  async function loadStats() {
    try {
      const res = await fetch('/api/packages/stats');
      const data = await res.json();
      if (el.statBundleCount) el.statBundleCount.textContent = String(data.totalBundles || 0);
      if (el.statSavedBytes) el.statSavedBytes.textContent = formatBytes(data.totalZipBytes || 0);
    } catch {}
  }

  /* ------------------------------------------------ Event Listeners Wire-up */

  function setupEventListeners() {
    setupNpmSearch();
    setupQuickAdd();
    setupJsonImport();
    setupSinglePack();

    if (el.clearBasketBtn) el.clearBasketBtn.onclick = clearBasket;
    if (el.btnStartBuild) el.btnStartBuild.onclick = startBuild;
    if (el.closeBuildModalBtn) el.closeBuildModalBtn.onclick = closeBuildModal;

    if (el.copyLogsBtn) {
      el.copyLogsBtn.onclick = () => {
        const text = el.buildLogsViewer?.textContent || '';
        copyToClipboard(text, 'Build logs copied to clipboard!');
      };
    }

    if (el.refreshBundlesBtn) {
      el.refreshBundlesBtn.onclick = () => {
        loadSavedBundles();
        toast('Bundles refreshed.', 'info');
      };
    }

    if (el.bundlesSearchInput) {
      el.bundlesSearchInput.addEventListener('input', () => {
        clearTimeout(state.searchDebounceTimer);
        state.searchDebounceTimer = setTimeout(() => loadSavedBundles(), 300);
      });
    }

    // Generic copy buttons
    document.querySelectorAll('[data-copy]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const val = btn.getAttribute('data-copy');
        if (val) copyToClipboard(val);
      });
    });
  }

  /* ------------------------------------------------ Utility */

  function parsePackageSpec(spec) {
    if (!spec || typeof spec !== 'string') return [null, null];
    const trimmed = spec.trim();
    const match = trimmed.match(/^(@[a-z0-9_.-]+\/[a-z0-9_.-]+|[a-z0-9_.-]+)(?:@(.+))?$/i);
    if (!match) return [trimmed, 'latest'];
    return [match[1], match[2] || 'latest'];
  }

  // Self start on DOM load
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();

