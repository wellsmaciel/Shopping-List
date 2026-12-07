// Theme Toggle. The inline script in index.html applies the saved theme early;
// this keeps the button and the saved choice in step.
{
  const themeButton = document.getElementById('theme-button');
  const htmlFile = document.documentElement;

  function showTheme() {
    themeButton.setAttribute('aria-pressed', String(htmlFile.getAttribute('color-mode') === 'dark'));
  }

  themeButton.addEventListener('click', function () {
    const next = htmlFile.getAttribute('color-mode') === 'dark' ? 'light' : 'dark';
    htmlFile.setAttribute('color-mode', next);
    try {
      localStorage.setItem('theme', next);
    } catch (error) {
      // Storage unavailable: the choice just is not remembered.
    }
    showTheme();
  });
  showTheme();
}

// Footer version: v + the full version from the API
async function showVersion() {
  try {
    const { version } = await api('/api/version');
    document.getElementById('app-version').textContent = `v${version}`;
  } catch (error) {
    // The footer simply omits the version.
  }
}

// Interface Language
const languageSelect = document.getElementById('language-select');
languageSelect.addEventListener('change', async function () {
  try {
    await i18n.setLanguage(languageSelect.value);
    renderRecentLists();
  } catch (error) {
    languageSelect.value = document.documentElement.lang;
    console.error('Error:', error);
  }
});

// How-to guide
const emptyGuide = document.getElementById('empty-how-to');
{
  const steps = document.getElementById('how-to-steps').content;
  const helpButton = document.getElementById('help-button');
  const dialog = document.getElementById('how-to-dialog');
  emptyGuide.append(steps.cloneNode(true));
  dialog.insertBefore(steps.cloneNode(true), dialog.querySelector('form'));

  const isStandalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const isIos = /iPhone|iPad|iPod/.test(navigator.userAgent)
    || (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1);
  const installButtons = document.querySelectorAll('.install-button');
  const iosInstructions = document.querySelectorAll('.install-ios');
  let installPrompt;
  let promptInProgress = false;

  for (const step of document.querySelectorAll('.install-step')) {
    step.hidden = isStandalone;
  }

  function renderInstallStep() {
    for (const button of installButtons) {
      button.hidden = !installPrompt;
      button.disabled = promptInProgress;
    }
    for (const instructions of iosInstructions) {
      instructions.hidden = !isIos || Boolean(installPrompt);
    }
  }
  renderInstallStep();

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    installPrompt = event;
    renderInstallStep();
  });

  window.addEventListener('appinstalled', () => {
    installPrompt = undefined;
    renderInstallStep();
  });

  for (const button of installButtons) {
    button.addEventListener('click', async () => {
      const prompt = installPrompt;
      if (!prompt || promptInProgress) return;
      promptInProgress = true;
      renderInstallStep();

      try {
        await prompt.prompt();
        await prompt.userChoice;
      } catch (error) {
        console.error('Error:', error);
      } finally {
        if (installPrompt === prompt) installPrompt = undefined;
        promptInProgress = false;
        renderInstallStep();
      }
    });
  }

  helpButton.addEventListener('click', () => dialog.showModal());
  dialog.addEventListener('close', () => helpButton.focus());

  function isBackdrop(event) {
    if (event.target !== dialog) return false;
    const { left, right, top, bottom } = dialog.getBoundingClientRect();
    return event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom;
  }

  let pressedBackdrop = false;
  dialog.addEventListener('pointerdown', (event) => {
    pressedBackdrop = isBackdrop(event);
  });
  dialog.addEventListener('click', (event) => {
    if (pressedBackdrop && isBackdrop(event)) dialog.close();
    pressedBackdrop = false;
  });
}

// Messages: shown in the live region, always chosen by language key so that
// they re-render when the Interface Language changes.
const messageRegion = document.getElementById('message');

function showMessage(key) {
  messageRegion.dataset.i18n = key;
  messageRegion.textContent = i18n.t(key);
}

function clearMessage() {
  delete messageRegion.dataset.i18n;
  messageRegion.textContent = '';
}

document.getElementById('share-list').addEventListener('click', async function () {
  const url = new URL(window.location.pathname, window.location.origin).href;
  const useShareSheet = typeof navigator.share === 'function';

  try {
    if (useShareSheet) {
      await navigator.share({ title: i18n.t('page.title'), url });
    } else {
      await navigator.clipboard.writeText(url);
      showMessage('success.linkCopied');
    }
  } catch (error) {
    if (!useShareSheet || error.name !== 'AbortError') showMessage('error.share');
  }
});

// Calls the API. Resolves with the parsed JSON body (null for 204).
// Rejects with an Error whose messageKey names the language-file entry to show.
async function api(url, options) {
  let response;
  try {
    response = await fetch(url, options);
  } catch (error) {
    throw Object.assign(error, { messageKey: 'error.network' });
  }

  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    const key = `error.${body.code}`;
    const known = body.code && i18n.t(key) !== key;
    throw Object.assign(new Error(`Request failed (${response.status})`), {
      code: body.code,
      messageKey: known ? key : 'error.server_error',
    });
  }

  return response.status === 204 ? null : response.json();
}

function reportError(error) {
  if (error.code === 'list_not_found') {
    if (listRoute) {
      try {
        forgetRecentList(decodeURIComponent(listRoute[1]));
      } catch (decodeError) {
        // A malformed key was never remembered.
      }
    }
    currentListKey = null;
    showListNotFound();
    return;
  }
  console.error('Error:', error);
  showMessage(error.messageKey || 'error.server_error');
}

// Open a Shopping List by its link or return to the last one used on this browser.
const listRoute = /^\/l\/([^/]+)\/?$/i.exec(window.location.pathname);
const listApiUrl = listRoute && `/api/lists/${listRoute[1]}`;
const itemsApiUrl = listApiUrl && `${listApiUrl}/items`;
const listForm = document.getElementById('list-form');
const listSection = document.getElementById('list-items');
const notFoundSection = document.getElementById('list-not-found');
const createListButton = document.getElementById('create-list');
const retryListButton = document.getElementById('retry-list');

function showListNotFound() {
  stopListPolling();
  clearMessage();
  listForm.hidden = true;
  listSection.hidden = true;
  retryListButton.hidden = true;
  if (notFoundSection.hidden) {
    notFoundSection.hidden = false;
    document.getElementById('list-not-found-heading').focus();
  }
  renderRecentLists();
}

function showListRetry() {
  retryListButton.hidden = false;
  retryListButton.focus();
}

function readLastListKey() {
  try {
    const key = localStorage.getItem('lastListKey');
    return /^[A-Za-z0-9_-]{22}$/.test(key) ? key : null;
  } catch (error) {
    return null;
  }
}

function rememberListKey(key) {
  try {
    localStorage.setItem('lastListKey', key);
  } catch (error) {
    // The Shopping List can still be opened by its link.
  }
}

// Recent Lists: the last Shopping Lists this browser opened, kept only in localStorage.
const RECENT_LIMIT = 5;
const RECENT_PREVIEW_LENGTH = 40;
const listKeyPattern = /^[A-Za-z0-9_-]{22}$/;
const recentDetails = document.getElementById('recent-lists');
const recentItems = document.getElementById('recent-list-items');
const recentNotFound = document.getElementById('recent-not-found');
const recentNotFoundItems = document.getElementById('recent-not-found-items');
let currentListKey = null;

function readRecentLists() {
  try {
    const entries = JSON.parse(localStorage.getItem('recentLists'));
    if (!Array.isArray(entries)) return [];
    return entries
      .filter(
        (entry) =>
          entry &&
          typeof entry.key === 'string' &&
          listKeyPattern.test(entry.key) &&
          Number.isFinite(entry.openedAt) &&
          typeof entry.preview === 'string',
      )
      .slice(0, RECENT_LIMIT);
  } catch (error) {
    return [];
  }
}

function writeRecentLists(entries) {
  try {
    localStorage.setItem('recentLists', JSON.stringify(entries.slice(0, RECENT_LIMIT)));
  } catch (error) {
    // Recent Lists are a convenience; the app works without them.
  }
}

function rememberRecentList(key) {
  const entries = readRecentLists();
  const existing = entries.find((entry) => entry.key === key);
  const rest = entries.filter((entry) => entry.key !== key);
  writeRecentLists([{ key, openedAt: Date.now(), preview: existing ? existing.preview : '' }, ...rest]);
}

function forgetRecentList(key) {
  writeRecentLists(readRecentLists().filter((entry) => entry.key !== key));
}

function updateRecentPreview(items) {
  if (!currentListKey) return;
  const preview = items
    .slice(0, 3)
    .map((item) => item.name)
    .join(', ')
    .slice(0, RECENT_PREVIEW_LENGTH);
  const entries = readRecentLists();
  const entry = entries.find((candidate) => candidate.key === currentListKey);
  if (!entry || entry.preview === preview) return;
  entry.preview = preview;
  writeRecentLists(entries);
}

function formatOpenedAt(openedAt) {
  const seconds = Math.round((openedAt - Date.now()) / 1000);
  const format = new Intl.RelativeTimeFormat(document.documentElement.lang, { numeric: 'auto' });
  const units = [
    ['day', 86400],
    ['hour', 3600],
    ['minute', 60],
  ];
  for (const [unit, size] of units) {
    if (Math.abs(seconds) >= size) return format.format(Math.trunc(seconds / size), unit);
  }
  return format.format(0, 'second');
}

function renderRecentInto(listElement, entries) {
  listElement.replaceChildren(
    ...entries.map((entry) => {
      const item = document.createElement('li');
      const link = document.createElement('a');
      link.href = `/l/${encodeURIComponent(entry.key)}`;
      const preview = document.createElement('span');
      preview.className = 'recent-preview';
      preview.textContent = entry.preview || i18n.t('recent.empty');
      const date = document.createElement('span');
      date.className = 'recent-date';
      date.textContent = formatOpenedAt(entry.openedAt);
      link.append(preview, date);

      const forget = document.createElement('button');
      forget.type = 'button';
      forget.className = 'recent-forget';
      forget.textContent = '×';
      forget.setAttribute('aria-label', i18n.t('recent.forget'));
      forget.addEventListener('click', function () {
        forgetRecentList(entry.key);
        renderRecentLists();
      });
      item.append(link, forget);
      return item;
    }),
  );
}

function renderRecentLists() {
  const entries = readRecentLists();
  const others = entries.filter((entry) => entry.key !== currentListKey);
  renderRecentInto(recentItems, others);
  recentDetails.hidden = others.length === 0;
  const showMissing = !notFoundSection.hidden && entries.length > 0;
  renderRecentInto(recentNotFoundItems, showMissing ? entries : []);
  recentNotFound.hidden = !showMissing;
}

function openListLink(key) {
  window.location.replace(`/l/${encodeURIComponent(key)}`);
}

async function createListAndOpen() {
  const { id } = await api('/api/lists', { method: 'POST' });
  openListLink(id);
}

createListButton.addEventListener('click', async function () {
  createListButton.disabled = true;
  showMessage('list.opening');
  try {
    await createListAndOpen();
  } catch (error) {
    reportError(error);
    createListButton.disabled = false;
    createListButton.focus();
  }
});

retryListButton.addEventListener('click', openList);

// Unit select, built from the server's list of Unit codes
const unitSelect = document.getElementById('itemType');

let unitCodes = [];

// Fills a select with one option per Unit code, labelled in the Interface Language.
function fillUnitOptions(select) {
  select.innerHTML = '';
  unitCodes.forEach((code) => {
    const option = document.createElement('option');
    option.value = code;
    option.dataset.i18n = `unit.${code}`;
    option.textContent = i18n.t(`unit.${code}`);
    select.appendChild(option);
  });
}

async function loadUnits() {
  unitCodes = await api('/api/units');
  fillUnitOptions(unitSelect);
}

// Clear In Cart Button: shown only while an Item is In Cart (and not while confirming Clear List)
const clearInCartButton = document.getElementById('clear-in-cart-btn');
let hasInCart = false;
function syncClearInCart() {
  clearInCartButton.hidden = !hasInCart || !document.getElementById('clear-confirm').hidden;
}

// Clear List Button, with an in-page confirm step
{
  const clearButton = document.getElementById('clear-btn');
  const confirmBox = document.getElementById('clear-confirm');

  function setConfirming(confirming) {
    confirmBox.hidden = !confirming;
    clearButton.hidden = confirming;
    syncClearInCart();
  }

  clearButton.addEventListener('click', function () {
    setConfirming(true);
  });
  clearInCartButton.addEventListener('click', clearInCart);
  document.getElementById('clear-cancel-btn').addEventListener('click', function () {
    setConfirming(false);
  });
  document.getElementById('clear-confirm-btn').addEventListener('click', function () {
    setConfirming(false);
    clearList();
  });
}

// API interaction functions

let latestListRefresh = 0;

// Undo: a copy of the Items the last Delete, Clear List or Clear In Cart removed.
// It is dropped after 8 s, at the next write, or once used.
const UNDO_MS = 8000;
const undoButton = document.getElementById('undo-btn');
let undoItems = null;
let undoTimer = null;
let lastItems = [];

function dropUndo() {
  undoItems = null;
  clearTimeout(undoTimer);
  undoTimer = null;
  undoButton.hidden = true;
}

function offerUndo(removed) {
  if (removed.length === 0) return;
  undoItems = removed.map(({ name, quantity, unit, in_cart }) => ({ name, quantity, unit, in_cart }));
  undoButton.hidden = false;
  undoTimer = setTimeout(dropUndo, UNDO_MS);
}

// Focus would fall to the page when the clicked button disappears: land on Undo instead.
function keepFocus() {
  if (!undoButton.hidden && (!document.activeElement || document.activeElement === document.body)) {
    undoButton.focus();
  }
}

function writeItems(url, options) {
  // A response requested before a local write cannot reflect that write.
  latestListRefresh += 1;
  dropUndo();
  return api(url, options);
}

undoButton.addEventListener('click', async function () {
  const items = undoItems;
  if (!items) return;
  dropUndo(); // also guards against a double click
  try {
    for (const item of items) {
      const created = await writeItems(itemsApiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: item.name, quantity: item.quantity, unit: item.unit }),
      });
      if (item.in_cart) {
        await writeItems(`${itemsApiUrl}/${created.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ in_cart: true }),
        });
      }
    }
    showMessage('success.restored');
  } catch (error) {
    reportError(error);
  }
  await refreshItems();
  // The Undo button is gone: keep focus where the user adds Items.
  if (document.activeElement === document.body && !listForm.hidden) document.getElementById('item').focus();
});

// Handle form submission to add new item
listForm.addEventListener('submit', function (event) {
  event.preventDefault();
  createItem({
    name: document.getElementById('item').value,
    quantity: parseInt(document.getElementById('quantity').value, 10),
    unit: unitSelect.value,
  });
});

//Create new item
async function createItem(itemData) {
  try {
    await writeItems(itemsApiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(itemData),
    });
    listForm.reset();
    showMessage('success.added');
    await refreshItems();
  } catch (error) {
    reportError(error);
  }
}

async function updateItem(itemRow, form, itemData) {
  let updated;
  try {
    updated = await writeItems(`${itemsApiUrl}/${itemRow.item.id}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(itemData),
    });
  } catch (error) {
    reportError(error);
    return;
  }
  if (editingRow === itemRow && itemRow.element.firstElementChild === form) {
    if (!itemRow.removed) itemRow.update(updated);
    closeEdit();
  }
  showMessage('success.updated');
  await refreshItems();
}

// Set or clear In Cart. Always re-renders so the list shows the API's order
// (and a failed change reverts the checkbox).
async function setInCart(id, inCart) {
  try {
    await writeItems(`${itemsApiUrl}/${id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ in_cart: inCart }),
    });
  } catch (error) {
    reportError(error);
  }
  await refreshItems();
}

//Delete item
async function deleteItem(id) {
  const removed = lastItems.filter((item) => item.id === id);
  try {
    await writeItems(`${itemsApiUrl}/${id}`, { method: 'DELETE' });
    showMessage('success.deleted');
    offerUndo(removed);
  } catch (error) {
    reportError(error);
  }
  await refreshItems();
  keepFocus();
}

//Clear entire list
async function clearList() {
  const removed = lastItems;
  try {
    await writeItems(itemsApiUrl, { method: 'DELETE' });
    closeEdit();
    showMessage('success.cleared');
    offerUndo(removed);
  } catch (error) {
    reportError(error);
  }
  await refreshItems();
  keepFocus();
}

// Clear In Cart: remove every In Cart Item at once
async function clearInCart() {
  const removed = lastItems.filter((item) => item.in_cart);
  try {
    await writeItems(`${itemsApiUrl}?in_cart=true`, { method: 'DELETE' });
    showMessage('success.inCartCleared');
    offerUndo(removed);
  } catch (error) {
    reportError(error);
  }
  await refreshItems();
  keepFocus();
}

// Builds a labelled field for the inline edit form. The label is visually hidden.
function editField(labelKey, control) {
  const label = document.createElement('label');
  label.className = 'visually-hidden';
  label.dataset.i18n = labelKey;
  label.textContent = i18n.t(labelKey);
  control.id = `edit-${labelKey.split('.')[1]}`;
  label.htmlFor = control.id;
  const wrapper = document.createElement('div');
  wrapper.appendChild(label);
  wrapper.appendChild(control);
  return wrapper;
}

function editButton(className, key, type) {
  const button = document.createElement('button');
  button.type = type;
  button.className = className;
  button.dataset.i18n = key;
  button.textContent = i18n.t(key);
  return button;
}

const itemsList = document.getElementById('result');
const itemRows = new Map();
let editingRow;

function closeEdit() {
  if (!editingRow) return;
  if (editingRow.removed) {
    editingRow.element.remove();
    itemRows.delete(editingRow.item.id);
  } else {
    editingRow.showItem();
    i18n.apply(editingRow.element);
  }
  editingRow = undefined;
}

// Swaps one Item row for an inline form. Refreshes can update the row's
// Shopping List data while its form stays open.
function startEdit(itemRow) {
  closeEdit();
  const { item } = itemRow;

  const form = document.createElement('form');
  form.className = 'edit-form';
  const nameInput = document.createElement('input');
  nameInput.type = 'text';
  nameInput.value = item.name;
  const quantityInput = document.createElement('input');
  quantityInput.type = 'number';
  quantityInput.step = '1';
  quantityInput.value = item.quantity;
  const unitInput = document.createElement('select');
  fillUnitOptions(unitInput);
  unitInput.value = item.unit;

  form.appendChild(editField('edit.name', nameInput));
  form.appendChild(editField('edit.quantity', quantityInput));
  form.appendChild(editField('edit.unit', unitInput));
  form.appendChild(editButton('update-button', 'button.save', 'submit'));
  const cancelButton = editButton('cancel-button', 'button.cancel', 'button');
  form.appendChild(cancelButton);

  form.addEventListener('submit', function (event) {
    event.preventDefault();
    updateItem(itemRow, form, {
      name: nameInput.value,
      quantity: parseInt(quantityInput.value, 10),
      unit: unitInput.value,
    });
  });
  cancelButton.addEventListener('click', function () {
    closeEdit();
    refreshItems();
  });

  editingRow = itemRow;
  itemRow.element.replaceChildren(form);
  nameInput.focus();
}

// Fetch and render the Shopping List from the server.
async function refreshItems({ pollSignal } = {}) {
  const refresh = ++latestListRefresh;
  let data;
  try {
    data = await api(itemsApiUrl, { signal: pollSignal });
  } catch (error) {
    if (pollSignal?.aborted || refresh !== latestListRefresh) return false;
    if (!pollSignal || error.code === 'list_not_found') {
      reportError(error);
    }
    return false;
  }
  if (pollSignal?.aborted || refresh !== latestListRefresh || !notFoundSection.hidden) return false;

  showItems(data);
  return true;
}

// Place the rows around the focused row so its input stays in the document,
// even when an In Cart change moves that row to a new position.
function placeRows(rows, next) {
  for (const row of rows) {
    if (row !== next) itemsList.insertBefore(row, next);
    next = row.nextSibling;
  }
}

function showItems(items) {
  lastItems = items;
  const present = new Set(items.map((item) => item.id));
  for (const [id, row] of itemRows) {
    if (present.has(id)) continue;
    if (row === editingRow) {
      // The user can cancel this draft or see the usual error if they save it.
      row.removed = true;
    } else {
      row.element.remove();
      itemRows.delete(id);
    }
  }

  const rows = items.map((item) => {
    let row = itemRows.get(item.id);
    if (!row) {
      row = createItemRow(item.id);
      itemRows.set(item.id, row);
    }
    row.update(item);
    return row.element;
  });
  if (editingRow?.removed) {
    const position = Array.from(itemsList.children).indexOf(editingRow.element);
    rows.splice(position, 0, editingRow.element);
  }

  const focusedRow = document.activeElement?.closest('li');
  const focusedIndex = rows.indexOf(focusedRow);
  if (focusedIndex === -1) {
    placeRows(rows, itemsList.firstChild);
  } else {
    placeRows(rows.slice(0, focusedIndex), itemsList.firstChild);
    placeRows(rows.slice(focusedIndex + 1), focusedRow.nextSibling);
  }
  const isEmpty = rows.length === 0;
  emptyGuide.hidden = !isEmpty;
  itemsList.hidden = isEmpty;
  hasInCart = items.some((item) => item.in_cart);
  syncClearInCart();
  updateRecentPreview(items);
}

function createItemRow(id) {
  const listItem = document.createElement('li');
  const checkbox = document.createElement('input');
  const itemtext = document.createTextNode('');
  const quantityLabel = document.createElement('span');
  const unitLabel = document.createElement('span');
  const deleteButton = document.createElement('button');
  const updateButton = document.createElement('button');
  const groceryContainer = document.createElement('div');
  const itemtextContainer = document.createElement('div');
  const itemDetailsContainer = document.createElement('div');
  const checkboxContainer = document.createElement('div');
  const btnsContainer = document.createElement('div');

  const checkboxLabelText = document.createElement('span');

  listItem.dataset.id = id;
  checkbox.type = 'checkbox';
  checkboxLabelText.className = 'visually-hidden';
  checkboxLabelText.dataset.i18n = 'item.inCart';
  checkboxLabelText.textContent = i18n.t('item.inCart');
  // Accessible name: "In cart:" (translated) followed by the visible Item name.
  checkboxLabelText.id = `in-cart-label-${id}`;
  itemtextContainer.id = `item-name-${id}`;
  checkbox.setAttribute('aria-labelledby', `${checkboxLabelText.id} ${itemtextContainer.id}`);
  checkboxContainer.className = 'checkbox-container';
  groceryContainer.className = 'grocery-item';
  btnsContainer.className = 'buttons-container';
  updateButton.className = 'update-button';
  updateButton.dataset.i18n = 'button.update';
  updateButton.textContent = i18n.t('button.update');
  deleteButton.className = 'delete-button';
  deleteButton.dataset.i18n = 'button.delete';
  deleteButton.textContent = i18n.t('button.delete');
  itemDetailsContainer.className = 'item-details';
  itemtextContainer.className = 'item-text';

  checkboxContainer.appendChild(checkbox);
  checkboxContainer.appendChild(checkboxLabelText);
  groceryContainer.appendChild(itemtextContainer);
  groceryContainer.appendChild(itemDetailsContainer);
  itemtextContainer.appendChild(itemtext);
  itemDetailsContainer.appendChild(quantityLabel);
  itemDetailsContainer.appendChild(document.createTextNode(' - '));
  itemDetailsContainer.appendChild(unitLabel);
  btnsContainer.appendChild(updateButton);
  btnsContainer.appendChild(deleteButton);

  const row = {
    element: listItem,
    update(item) {
      this.item = item;
      this.removed = false;
      listItem.dataset.inCart = item.in_cart;
      checkbox.checked = item.in_cart;
      itemtext.nodeValue = item.name;
      quantityLabel.dataset.i18nNumber = item.quantity;
      quantityLabel.textContent = i18n.formatNumber(item.quantity);
      unitLabel.dataset.i18n = `unit.${item.unit}`;
      unitLabel.textContent = i18n.t(unitLabel.dataset.i18n);
    },
    showItem() {
      // The same nodes can receive fresh data while detached during an edit.
      listItem.replaceChildren(checkboxContainer, groceryContainer, btnsContainer);
    },
  };
  row.showItem();

  checkbox.addEventListener('change', function () {
    setInCart(id, checkbox.checked);
  });
  updateButton.addEventListener('click', function () {
    startEdit(row);
  });
  deleteButton.addEventListener('click', function () {
    deleteItem(id);
  });
  return row;
}

let pollInterval;
let pollRequest;

async function pollItems() {
  if (pollRequest || document.visibilityState !== 'visible') return;
  const request = new AbortController();
  const timeout = setTimeout(() => request.abort(), 10_000);
  pollRequest = request;
  try {
    await refreshItems({ pollSignal: request.signal });
  } finally {
    clearTimeout(timeout);
    if (pollRequest === request) pollRequest = undefined;
  }
}

function startListPolling() {
  if (pollInterval === undefined && document.visibilityState === 'visible') {
    pollInterval = setInterval(pollItems, 5000);
  }
}

function stopListPolling() {
  clearInterval(pollInterval);
  pollInterval = undefined;
  pollRequest?.abort();
  pollRequest = undefined;
}

document.addEventListener('visibilitychange', function () {
  if (document.visibilityState !== 'visible') {
    stopListPolling();
  } else if (!listSection.hidden) {
    startListPolling();
    pollItems();
  }
});

async function openList() {
  retryListButton.hidden = true;
  showMessage('list.opening');
  try {
    if (!listApiUrl) {
      const lastListKey = readLastListKey();
      if (lastListKey) openListLink(lastListKey);
      else await createListAndOpen();
      return;
    }

    const { id } = await api(listApiUrl);
    rememberListKey(id);
    currentListKey = id;
    rememberRecentList(id);
    renderRecentLists();
    await loadUnits();
  } catch (error) {
    reportError(error);
    if (notFoundSection.hidden) showListRetry();
    return;
  }

  if (await refreshItems()) {
    clearMessage();
    listForm.hidden = false;
    listSection.hidden = false;
    startListPolling();
  } else if (notFoundSection.hidden) {
    showListRetry();
  }
}

(async function start() {
  await i18n.init();
  languageSelect.value = document.documentElement.lang;
  languageSelect.disabled = false;
  showVersion();
  await openList();
})();
