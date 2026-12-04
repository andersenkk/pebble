(() => {
  "use strict";

  const workspace =
    document.querySelector(".budget-layout") ||
    document.querySelector(".budget-workspace");
  if (!workspace) return;

  // Delete Category Modal elements
  const deleteModal = document.getElementById("delete-warning-modal");
  const deleteModalTitle = document.getElementById("delete-modal-title");
  const deleteModalMessage = document.getElementById("delete-modal-message");
  const confirmDeleteBtn = deleteModal?.querySelector('[data-action="confirm-delete"]');
  const cancelDeleteBtn = deleteModal?.querySelector('[data-action="cancel-delete"]');

  // Add Category Modal elements
  const newCategoryKindSelect = document.getElementById("new-category-kind-select");
  const addCategoryModal = document.getElementById("add-category-modal");
  const addCategoryForm = document.getElementById("add-category-form");
  const newCategoryInput = document.getElementById("new-category-name-input");
  const cancelAddCategoryBtn = addCategoryModal?.querySelector(
    '[data-action="cancel-add-category"]'
  );

  // Month Picker Popover elements
  const monthSwitcher = document.getElementById("month-switcher");
  const togglePickerBtn = monthSwitcher?.querySelector('[data-action="toggle-month-picker"]');
  const monthPickerPopover = document.getElementById("month-picker-popover");
  const activeMonthLabelEl = document.getElementById("active-month-label");
  const pickerYearLabelEl = document.getElementById("picker-year-label");
  const monthPickerGrid = document.getElementById("month-picker-grid");

  // Sidebar links list
  const sidebarLinksList = document.getElementById("budget-sidebar-links");

  let pendingCategoryDelete = null;
  let tempIdCounter = 1;
  let pickerYear = parseInt((workspace.dataset.month || "2026-12").slice(0, 4), 10) || 2026;

  // =========================================================
  // CURRENCY, DOM & SYNC HELPERS
  // =========================================================
  function parseCurrency(rawValue) {
    if (typeof rawValue === "number") {
      return Number.isFinite(rawValue) ? rawValue : 0;
    }
    const cleaned = String(rawValue || "").replace(/[^0-9.-]/g, "");
    const parsed = parseFloat(cleaned);
    return Number.isFinite(parsed) ? parsed : 0;
  }

  function formatCurrency(amount) {
    const safe = Number.isFinite(amount) ? amount : 0;
    const isNegative = safe < -0.004;
    const absFormatted = Math.abs(safe).toLocaleString("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    return isNegative ? `-$${absFormatted}` : `$${absFormatted}`;
  }

  function getCsrfToken() {
    const meta = document.querySelector('meta[name="csrf-token"]');
    return meta ? meta.getAttribute("content") : "";
  }

  function nextTempId(prefix) {
    tempIdCounter += 1;
    return `${prefix}-temp-${Date.now()}-${tempIdCounter}`;
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function isTempId(id) {
    return !id || String(id).includes("-temp-");
  }

  function shiftMonthString(yearMonth, deltaMonths) {
    const match = /^(\d{4})-(\d{2})$/.exec(String(yearMonth || "").trim());
    const baseYear = match ? parseInt(match[1], 10) : 2026;
    const baseMonthIndex = match ? parseInt(match[2], 10) - 1 : 11;
    const total = baseYear * 12 + baseMonthIndex + deltaMonths;
    const year = Math.floor(total / 12);
    const month = (total % 12) + 1;
    return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}`;
  }

  function getCurrentYearMonth() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, "0");
    return `${y}-${m}`;
  }

  async function syncToServer(url, payload, method = "POST") {
    if (!url) return null;
    try {
      const headers = { "Content-Type": "application/json" };
      const csrf = getCsrfToken();
      if (csrf) headers["X-CSRFToken"] = csrf;

      const options = { method, headers };
      if (method !== "GET" && payload !== undefined) {
        options.body = JSON.stringify(payload);
      }

      const response = await fetch(url, options);
      if (!response.ok) {
        console.warn(`Budget sync failed (${response.status}) for ${url}`);
        return null;
      }
      return await response.json().catch(() => null);
    } catch (err) {
      console.warn("Budget sync error:", err);
      return null;
    }
  }

  // =========================================================
  // MONTH PICKER POPOVER & IN-PLACE MONTH SWITCHING
  // =========================================================
  function syncPickerHighlight() {
    const activeMonth = workspace.dataset.month || "2026-12";
    const activeYear = parseInt(activeMonth.slice(0, 4), 10);
    const activeMonthNum = activeMonth.slice(5, 7);

    if (pickerYearLabelEl) {
      pickerYearLabelEl.textContent = String(pickerYear);
    }

    monthPickerGrid?.querySelectorAll("[data-month-num]").forEach((btn) => {
      const isSelected =
        pickerYear === activeYear && btn.dataset.monthNum === activeMonthNum;
      btn.classList.toggle("is-selected", isSelected);
    });
  }

  function openMonthPicker() {
    if (!monthPickerPopover) return;
    const activeMonth = workspace.dataset.month || "2026-12";
    pickerYear = parseInt(activeMonth.slice(0, 4), 10) || 2026;
    syncPickerHighlight();
    monthPickerPopover.hidden = false;
    togglePickerBtn?.setAttribute("aria-expanded", "true");
  }

  function closeMonthPicker() {
    if (!monthPickerPopover) return;
    monthPickerPopover.hidden = true;
    togglePickerBtn?.setAttribute("aria-expanded", "false");
  }

  function toggleMonthPicker() {
    if (!monthPickerPopover) return;
    if (monthPickerPopover.hidden) {
      openMonthPicker();
    } else {
      closeMonthPicker();
    }
  }

  function renderMonthDataInPlace(data) {
    if (!data) return;

    workspace.dataset.month = data.active_month;
    workspace.dataset.prevMonth = data.prev_month;
    workspace.dataset.nextMonth = data.next_month;

    if (activeMonthLabelEl) {
      activeMonthLabelEl.textContent = data.active_month_label;
    }

    // 1. Update primary Income bucket
    const primaryIncomeBucket = document.getElementById("income-bucket");
    const inc = data.income_category;
    if (primaryIncomeBucket) {
      primaryIncomeBucket.dataset.categoryId = inc ? String(inc.id) : "income-default";
      const titleEl = primaryIncomeBucket.querySelector('[data-field="category-name"]');
      if (titleEl) titleEl.textContent = inc ? inc.name : "Income";

      const rowsContainer = primaryIncomeBucket.querySelector("[data-items-list]");
      if (rowsContainer) {
        rowsContainer.innerHTML = "";
        const items = inc && Array.isArray(inc.items) ? inc.items : [];
        items.forEach((item) => {
          rowsContainer.appendChild(createBudgetRowElement({ ...item, isIncome: true }));
        });
      }
      recalculateBucket(primaryIncomeBucket);
    }

    // 2. Render any extra Income buckets
    const extraIncomeList = document.getElementById("income-categories-list");
    if (extraIncomeList) {
      extraIncomeList.innerHTML = "";
      (data.extra_income_categories || []).forEach((cat) => {
        extraIncomeList.appendChild(
          createCategoryBubble({
            id: cat.id,
            name: cat.name,
            kind: "income",
            items: cat.items || [],
          })
        );
      });
    }

    // 3. Render Expense buckets
    const expenseList = document.getElementById("expense-categories-list");
    if (expenseList) {
      expenseList.innerHTML = "";
      (data.expense_categories || []).forEach((cat) => {
        expenseList.appendChild(
          createCategoryBubble({
            id: cat.id,
            name: cat.name,
            kind: "expense",
            items: cat.items || [],
          })
        );
      });
    }

    closeMonthPicker();
  }

  async function switchToMonth(targetMonth) {
    if (!targetMonth) return;
    const data = await syncToServer(
      `/api/budget?month=${encodeURIComponent(targetMonth)}`,
      undefined,
      "GET"
    );
    if (data) {
      renderMonthDataInPlace(data);
    } else {
      // Fallback if user isn't logged in or API returns 401
      const url = new URL(window.location.href);
      url.searchParams.set("month", targetMonth);
      window.location.href = url.toString();
    }
  }

  // =========================================================
  // MODAL HELPERS
  // =========================================================
  function openAddCategoryModal() {
    if (addCategoryModal && typeof addCategoryModal.showModal === "function") {
      if (newCategoryInput) newCategoryInput.value = "";
      if (newCategoryKindSelect) newCategoryKindSelect.value = "expense";
      addCategoryModal.showModal();
      newCategoryInput?.focus();
    } else {
      const entered = window.prompt("New category name:");
      if (entered && entered.trim()) {
        window.PebbleBudget.addCategory(entered.trim(), "expense");
      }
    }
  }

  function closeAddCategoryModal() {
    if (addCategoryModal && typeof addCategoryModal.close === "function") {
      addCategoryModal.close();
    }
  }

  function closeDeleteModal() {
    pendingCategoryDelete = null;
    if (deleteModal && typeof deleteModal.close === "function") {
      deleteModal.close();
    }
  }

  // =========================================================
  // CALCULATIONS & BUBBLE TOTALS
  // =========================================================
  function recalculateRow(row) {
    const budgetInput = row.querySelector('[data-field="budgeted-amount"]');
    const actualsEl = row.querySelector('[data-field="actuals-amount"]');
    const varianceEl = row.querySelector('[data-field="variance-amount"]');

    const budgeted = parseCurrency(budgetInput?.value);
    const actuals = parseCurrency(actualsEl?.textContent);
    const variance = budgeted - actuals;

    if (varianceEl) {
      varianceEl.textContent = formatCurrency(variance);
      varianceEl.classList.remove("is-positive", "is-negative");
      if (variance > 0.004) {
        varianceEl.classList.add("is-positive");
      } else if (variance < -0.004) {
        varianceEl.classList.add("is-negative");
      }
    }

    return { budgeted, actuals, variance };
  }

  function recalculateBucket(bucket) {
    if (!bucket) return;

    const rows = bucket.querySelectorAll(".budget-row");
    let totalBudget = 0;
    let totalActuals = 0;
    let totalVariance = 0;

    rows.forEach((row) => {
      const { budgeted, actuals, variance } = recalculateRow(row);
      totalBudget += budgeted;
      totalActuals += actuals;
      totalVariance += variance;
    });

    const budgetTotalEl = bucket.querySelector('[data-total="budget"]');
    const actualsTotalEl = bucket.querySelector('[data-total="actuals"]');
    const varianceTotalEl = bucket.querySelector('[data-total="variance"]');

    if (budgetTotalEl) budgetTotalEl.textContent = formatCurrency(totalBudget);
    if (actualsTotalEl) actualsTotalEl.textContent = formatCurrency(totalActuals);
    if (varianceTotalEl) varianceTotalEl.textContent = formatCurrency(totalVariance);
  }

  function recalculateAllBuckets() {
    workspace.querySelectorAll(".budget-bucket").forEach(recalculateBucket);
  }

  // =========================================================
  // SIDEBAR JUMP LINKS & ROW / CATEGORY CREATION
  // =========================================================
  function addSidebarCategoryLink(anchorId, label) {
    if (!sidebarLinksList || !anchorId) return;
    const li = document.createElement("li");
    li.dataset.navFor = anchorId;

    const link = document.createElement("a");
    link.href = `#${anchorId}`;
    link.className = "sidebar-nav-link";
    link.textContent = label;

    li.appendChild(link);
    sidebarLinksList.appendChild(li);
  }

  function updateSidebarCategoryLink(anchorId, newLabel) {
    if (!sidebarLinksList || !anchorId) return;
    const link = sidebarLinksList.querySelector(`[data-nav-for="${anchorId}"] a`);
    if (link) {
      link.textContent = newLabel;
    }
  }

  function removeSidebarCategoryLink(anchorId) {
    if (!sidebarLinksList || !anchorId) return;
    const item = sidebarLinksList.querySelector(`[data-nav-for="${anchorId}"]`);
    item?.remove();
  }

  function createBudgetRowElement({
    id,
    name = "New Item",
    budgeted = 0,
    actuals = 0,
    isIncome = false,
  }) {
    const variance = budgeted - actuals;
    const row = document.createElement("div");
    row.className = "budget-row";
    row.dataset.itemId = id || nextTempId(isIncome ? "inc" : "sub");

    const varianceClass =
      variance > 0.004 ? "is-positive" : variance < -0.004 ? "is-negative" : "";

    row.innerHTML = `
      <div class="bucket-col bucket-col--name">
        <input
          type="text"
          class="row-name-input"
          value="${escapeHtml(name)}"
          data-field="item-name"
          aria-label="${isIncome ? "Income source name" : "Subcategory name"}"
        />
      </div>

      <div class="bucket-col bucket-col--metric">
        <input
          type="text"
          inputmode="decimal"
          class="budget-input"
          value="${formatCurrency(budgeted)}"
          data-field="budgeted-amount"
          aria-label="${escapeHtml(name)} budgeted amount"
        />
      </div>

      <div class="bucket-col bucket-col--metric">
        <span class="readonly-amount" data-field="actuals-amount">${formatCurrency(actuals)}</span>
      </div>

      <div class="bucket-col bucket-col--metric row-variance-wrap">
        <span class="readonly-amount variance-value ${varianceClass}" data-field="variance-amount">
          ${formatCurrency(variance)}
        </span>
        <button
          type="button"
          class="row-delete-btn"
          data-action="delete-item"
          title="${isIncome ? "Delete income source" : "Delete subcategory"}"
          aria-label="Delete ${escapeHtml(name)}"
        >&times;</button>
      </div>
    `;

    return row;
  }

  function createCategoryBubble({
    id,
    name = "New Category",
    kind = "expense",
    items = [],
  }) {
    const normalizedKind = kind === "income" ? "income" : "expense";
    const isIncome = normalizedKind === "income";
    const categoryId = id || nextTempId(isIncome ? "inc-cat" : "cat");
    const sectionId = `category-${categoryId}`;
    const accentClass = isIncome ? "bucket-title--income" : "bucket-title--expense";
    const bucketModifier = isIncome ? "budget-bucket--income" : "budget-bucket--expense";
    const addLabel = isIncome ? "+ Add Income" : "+ Add Item";

    const section = document.createElement("section");
    section.id = sectionId;
    section.className = `budget-bucket ${bucketModifier}`;
    section.dataset.categoryId = categoryId;
    section.dataset.categoryKind = normalizedKind;

    section.innerHTML = `
      <div class="bucket-header">
        <div class="bucket-col bucket-col--name">
          <div class="bucket-title-wrap">
            <h2
              class="bucket-title ${accentClass}"
              contenteditable="true"
              spellcheck="false"
              data-field="category-name"
              aria-label="Category name"
            >${escapeHtml(name)}</h2>
            <button
              type="button"
              class="category-delete-btn"
              data-action="delete-category"
              title="Delete category"
              aria-label="Delete ${escapeHtml(name)} category"
            >
              Delete
            </button>
          </div>
          <button type="button" class="action-link" data-action="toggle-collapse">
            <span>Collapse</span>
          </button>
        </div>

        <div class="bucket-col bucket-col--metric">
          <span class="metric-amount" data-total="budget">$0.00</span>
          <span class="metric-label">Budget</span>
        </div>

        <div class="bucket-col bucket-col--metric">
          <span class="metric-amount" data-total="actuals">$0.00</span>
          <span class="metric-label">Actuals</span>
        </div>

        <div class="bucket-col bucket-col--metric">
          <span class="metric-amount" data-total="variance">$0.00</span>
          <span class="metric-label">Remaining</span>
        </div>
      </div>

      <div class="bucket-card">
        <div class="bucket-rows" data-items-list></div>
        <div class="bucket-footer">
          <button type="button" class="action-link" data-action="add-item">${addLabel}</button>
        </div>
      </div>
    `;

    const rowsContainer = section.querySelector("[data-items-list]");
    items.forEach((item) => {
      rowsContainer.appendChild(createBudgetRowElement({ ...item, isIncome }));
    });

    recalculateBucket(section);
    return section;
  }

  window.PebbleBudget = Object.assign(window.PebbleBudget || {}, {
    addCategory(categoryName = "New Category", kind = "expense") {
      const normalizedKind = kind === "income" ? "income" : "expense";
      const container =
        normalizedKind === "income"
          ? document.getElementById("income-categories-list") ||
            document.getElementById("expense-categories-list")
          : document.getElementById("expense-categories-list");
      if (!container) return null;

      const cleanName = String(categoryName || "").trim() || "New Category";
      const bubble = createCategoryBubble({
        name: cleanName,
        kind: normalizedKind,
      });
      container.appendChild(bubble);
      addSidebarCategoryLink(bubble.id, cleanName);

      bubble.scrollIntoView({ behavior: "smooth", block: "nearest" });

      syncToServer("/api/budget/categories", {
        month: workspace.dataset.month,
        name: cleanName,
        kind: normalizedKind,
      }).then((saved) => {
        if (saved && saved.id) {
          const oldId = bubble.id;
          bubble.dataset.categoryId = String(saved.id);
          bubble.id = `category-${saved.id}`;
          if (sidebarLinksList && oldId) {
            const li = sidebarLinksList.querySelector(`[data-nav-for="${oldId}"]`);
            if (li) {
              li.dataset.navFor = bubble.id;
              const link = li.querySelector("a");
              if (link) link.href = `#${bubble.id}`;
            }
          }
        }
      });

      return bubble;
    },
    addExpenseCategory(categoryName = "New Category") {
      return window.PebbleBudget.addCategory(categoryName, "expense");
    },
  });

  // =========================================================
  // MODAL & OUTSIDE-CLICK LISTENERS
  // =========================================================
  addCategoryForm?.addEventListener("submit", (event) => {
    event.preventDefault();
    const rawName = newCategoryInput?.value || "";
    const cleanName = rawName.trim() || "New Category";
    const selectedKind =
      newCategoryKindSelect?.value === "income" ? "income" : "expense";
    window.PebbleBudget.addCategory(cleanName, selectedKind);
    closeAddCategoryModal();
  });

  cancelAddCategoryBtn?.addEventListener("click", closeAddCategoryModal);
  cancelDeleteBtn?.addEventListener("click", closeDeleteModal);

  confirmDeleteBtn?.addEventListener("click", () => {
    if (!pendingCategoryDelete) return;
    const bucket = pendingCategoryDelete;
    const categoryId = bucket.dataset.categoryId;
    const anchorId = bucket.id;

    bucket.remove();
    if (anchorId) {
      removeSidebarCategoryLink(anchorId);
    }

    if (!isTempId(categoryId)) {
      syncToServer(`/api/budget/categories/${categoryId}`, {}, "DELETE");
    }

    closeDeleteModal();
  });

  // Close month picker popover when clicking outside or pressing Escape
  document.addEventListener("click", (event) => {
    if (
      monthPickerPopover &&
      !monthPickerPopover.hidden &&
      monthSwitcher &&
      !monthSwitcher.contains(event.target)
    ) {
      closeMonthPicker();
    }
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      closeMonthPicker();
    }
  });

  // =========================================================
  // EVENT LISTENERS (DELEGATED)
  // =========================================================
  workspace.addEventListener("input", (event) => {
    const target = event.target;
    if (target.matches('[data-field="budgeted-amount"]')) {
      const bucket = target.closest(".budget-bucket");
      recalculateBucket(bucket);
    }
  });

  workspace.addEventListener("change", (event) => {
    const target = event.target;

    if (target.matches('[data-field="budgeted-amount"]')) {
      const parsed = parseCurrency(target.value);
      target.value = formatCurrency(parsed);
      const bucket = target.closest(".budget-bucket");
      const row = target.closest(".budget-row");
      recalculateBucket(bucket);

      const itemId = row?.dataset.itemId;
      if (!isTempId(itemId)) {
        syncToServer(
          `/api/budget/items/${itemId}`,
          { budgeted: parsed },
          "PATCH"
        );
      }
    }

    if (target.matches('[data-field="item-name"]')) {
      const row = target.closest(".budget-row");
      const budgetInput = row?.querySelector('[data-field="budgeted-amount"]');
      const deleteBtn = row?.querySelector('[data-action="delete-item"]');
      const cleanName = target.value.trim() || "Untitled";
      target.value = cleanName;

      if (budgetInput) {
        budgetInput.setAttribute("aria-label", `${cleanName} budgeted amount`);
      }
      if (deleteBtn) {
        deleteBtn.setAttribute("aria-label", `Delete ${cleanName}`);
      }

      const itemId = row?.dataset.itemId;
      if (!isTempId(itemId)) {
        syncToServer(
          `/api/budget/items/${itemId}`,
          { name: cleanName },
          "PATCH"
        );
      }
    }
  });

  // Handle Enter key and blur for contenteditable category titles
  workspace.addEventListener("keydown", (event) => {
    const titleEl = event.target.closest('[data-field="category-name"]');
    if (titleEl && event.key === "Enter") {
      event.preventDefault();
      titleEl.blur();
    }
  });

  workspace.addEventListener(
    "blur",
    (event) => {
      const titleEl = event.target.closest('[data-field="category-name"]');
      if (!titleEl) return;

      const bucket = titleEl.closest(".budget-bucket");
      const cleanName = titleEl.textContent.trim() || "Untitled Category";
      titleEl.textContent = cleanName;

      if (bucket?.id) {
        updateSidebarCategoryLink(bucket.id, cleanName);
      }

      const categoryId = bucket?.dataset.categoryId;
      if (!isTempId(categoryId)) {
        syncToServer(
          `/api/budget/categories/${categoryId}`,
          { name: cleanName },
          "PATCH"
        );
      }
    },
    true
  );

  // Delegated click handler
  workspace.addEventListener("click", (event) => {
    // 1. Month grid button inside popover (Jan..Dec)
    const monthBtn = event.target.closest("[data-month-num]");
    if (monthBtn) {
      const targetMonth = `${String(pickerYear).padStart(4, "0")}-${monthBtn.dataset.monthNum}`;
      switchToMonth(targetMonth);
      return;
    }

    // 2. Any [data-action] button
    const actionBtn = event.target.closest("[data-action]");
    if (!actionBtn) return;

    const action = actionBtn.dataset.action;

    if (action === "open-add-category") {
      openAddCategoryModal();
      return;
    }

    if (action === "toggle-month-picker") {
      toggleMonthPicker();
      return;
    }

    if (action === "picker-prev-year") {
      pickerYear -= 1;
      syncPickerHighlight();
      return;
    }

    if (action === "picker-next-year") {
      pickerYear += 1;
      syncPickerHighlight();
      return;
    }

    if (action === "jump-current-month") {
      switchToMonth(getCurrentYearMonth());
      return;
    }

    if (action === "prev-month") {
      const target =
        workspace.dataset.prevMonth ||
        shiftMonthString(workspace.dataset.month, -1);
      switchToMonth(target);
      return;
    }

    if (action === "next-month") {
      const target =
        workspace.dataset.nextMonth ||
        shiftMonthString(workspace.dataset.month, 1);
      switchToMonth(target);
      return;
    }

    const bucket = actionBtn.closest(".budget-bucket");

    if (action === "toggle-collapse" && bucket) {
      bucket.classList.toggle("is-collapsed");
      const labelEl = actionBtn.querySelector("span");
      if (labelEl) {
        labelEl.textContent = bucket.classList.contains("is-collapsed")
          ? "Expand"
          : "Collapse";
      }
      return;
    }

    if (action === "add-item" && bucket) {
      const rowsContainer = bucket.querySelector("[data-items-list]");
      const isIncome = bucket.dataset.categoryKind === "income";
      const defaultName = isIncome ? "New Income Source" : "New Subcategory";
      const newRow = createBudgetRowElement({
        name: defaultName,
        budgeted: 0,
        actuals: 0,
        isIncome,
      });
      rowsContainer?.appendChild(newRow);
      recalculateBucket(bucket);

      const nameInput = newRow.querySelector('[data-field="item-name"]');
      nameInput?.focus();
      nameInput?.select();

      syncToServer("/api/budget/items", {
        month: workspace.dataset.month,
        categoryId: bucket.dataset.categoryId,
        name: defaultName,
        budgeted: 0,
        isIncome,
      }).then((saved) => {
        if (saved && saved.id) {
          newRow.dataset.itemId = String(saved.id);
        }
      });
      return;
    }

    if (action === "delete-item") {
      const row = actionBtn.closest(".budget-row");
      if (!row || !bucket) return;
      const itemId = row.dataset.itemId;
      row.remove();
      recalculateBucket(bucket);

      if (!isTempId(itemId)) {
        syncToServer(`/api/budget/items/${itemId}`, {}, "DELETE");
      }
      return;
    }

    if (action === "delete-category" && bucket) {
      const categoryName =
        bucket.querySelector('[data-field="category-name"]')?.textContent.trim() ||
        "this category";
      pendingCategoryDelete = bucket;

      if (deleteModal && typeof deleteModal.showModal === "function") {
        if (deleteModalTitle) {
          deleteModalTitle.textContent = `Delete "${categoryName}"?`;
        }
        if (deleteModalMessage) {
          deleteModalMessage.innerHTML = `Deleting <strong>${escapeHtml(
            categoryName
          )}</strong> will force all transactions assigned to this category/subcategory to become <strong>Uncategorized</strong>. Are you sure you want to do that?`;
        }
        deleteModal.showModal();
      } else if (window.confirm(`Delete "${categoryName}"?`)) {
        const categoryId = bucket.dataset.categoryId;
        const anchorId = bucket.id;
        bucket.remove();
        if (anchorId) removeSidebarCategoryLink(anchorId);
        if (!isTempId(categoryId)) {
          syncToServer(`/api/budget/categories/${categoryId}`, {}, "DELETE");
        }
      }
    }
  });

  // Initial totals calculation on page load
  recalculateAllBuckets();
})();