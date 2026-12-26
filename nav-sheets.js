/* The Prophet — floating Menu + gear Settings sheets (owner-approved
   pattern, display only, zero model weight).
   Replaces the old bottom tab bar: one floating Menu button opens a
   sheet whose tabs are the SAME #gfBottomNav data-gfnav buttons in
   Call / Chart / Learn / Record / More order, so every existing
   handler (grok-features.js switching, learn.js open/close, ui-polish
   deep links) keeps working unchanged. The gear icon (top-right, no
   visible word on the button) opens the Settings sheet holding the
   existing view/theme/sound/alerts/account/install controls — moved,
   never recreated, so ids and handlers are preserved.
   Sheets close on selection, outside tap, or Esc; focus is trapped
   while open and returned to the opener on close. */
(function () {
  'use strict';
  function $(id) { return document.getElementById(id); }

  var menuBtn = $('prophetMenuBtn'), gearBtn = $('prophetGearBtn');
  var menuOverlay = $('prophetMenuOverlay'), settingsOverlay = $('prophetSettingsOverlay');
  if (!menuBtn || !gearBtn || !menuOverlay || !settingsOverlay) return;

  var openSheet = null; // {overlay, opener}

  function focusables(overlay) {
    return Array.prototype.slice.call(overlay.querySelectorAll(
      'button:not([disabled]), a[href], input:not([disabled]), ' +
      'select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
    )).filter(function (el) { return el.getClientRects().length > 0; });
  }

  function paintExpanded() {
    menuBtn.setAttribute('aria-expanded',
      openSheet && openSheet.overlay === menuOverlay ? 'true' : 'false');
    gearBtn.setAttribute('aria-expanded',
      openSheet && openSheet.overlay === settingsOverlay ? 'true' : 'false');
  }

  function open(overlay, opener, focusEl) {
    if (openSheet && openSheet.overlay !== overlay) close(false);
    openSheet = { overlay: overlay, opener: opener };
    overlay.hidden = false;
    document.body.classList.add('prophet-sheet-open');
    paintExpanded();
    var target = focusEl || focusables(overlay)[0];
    if (target) target.focus();
  }

  function close(returnFocus) {
    if (!openSheet) return;
    var opener = openSheet.opener;
    openSheet.overlay.hidden = true;
    openSheet = null;
    document.body.classList.remove('prophet-sheet-open');
    paintExpanded();
    if (returnFocus !== false && opener && opener.focus) opener.focus();
  }

  function openMenu() {
    // Land focus on the active tab so the current place is announced.
    var active = menuOverlay.querySelector('#gfBottomNav button.on');
    open(menuOverlay, menuBtn, active);
  }
  function openSettings() { open(settingsOverlay, gearBtn, $('prophetSettingsClose')); }

  menuBtn.addEventListener('click', function () {
    if (openSheet && openSheet.overlay === menuOverlay) close(true);
    else openMenu();
  });
  gearBtn.addEventListener('click', function () {
    if (openSheet && openSheet.overlay === settingsOverlay) close(true);
    else openSettings();
  });
  $('prophetMenuClose').addEventListener('click', function () { close(true); });
  $('prophetSettingsClose').addEventListener('click', function () { close(true); });

  // Outside tap (the backdrop itself) closes.
  [menuOverlay, settingsOverlay].forEach(function (overlay) {
    overlay.addEventListener('click', function (e) {
      if (e.target === overlay) close(true);
    });
  });

  // Menu selection closes the sheet. This listener sits on the overlay,
  // so it runs after the nav's own handlers (grok-features switching,
  // learn open/close) have already done the navigation.
  menuOverlay.addEventListener('click', function (e) {
    var b = e.target.closest ? e.target.closest('button[data-gfnav]') : null;
    if (b) close(true);
  });

  // Settings: picking a view or opening the account sheet leaves
  // Settings (the account sheet takes over; focus is not yanked back).
  // Theme/sound/alert toggles stay in the sheet. Programmatic density
  // clicks from menu navigation are ignored — Settings is closed then.
  settingsOverlay.addEventListener('click', function (e) {
    if (!openSheet || openSheet.overlay !== settingsOverlay) return;
    if (!e.target.closest) return;
    if (e.target.closest('#authSlot button')) { close(false); return; }
    if (e.target.closest('.density button')) close(true);
  });

  // Esc closes; Tab is trapped inside the open sheet. If the paywall
  // (z above the sheets) is open, it owns the keyboard — stand down.
  document.addEventListener('keydown', function (e) {
    if (!openSheet) return;
    if ($('prophet-paywall')) return;
    if (e.key === 'Escape' || e.key === 'Esc') {
      e.preventDefault();
      close(true);
      return;
    }
    if (e.key !== 'Tab') return;
    var items = focusables(openSheet.overlay);
    if (!items.length) { e.preventDefault(); return; }
    var first = items[0], last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault(); last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault(); first.focus();
    } else if (!openSheet.overlay.contains(document.activeElement)) {
      e.preventDefault(); first.focus();
    }
  });

  /* Move existing settings/theme controls into the gear sheet as their
     owning scripts create them (flayr theme row, always-live alerts /
     install cards). appendChild moves the live node, so ids, state and
     handlers are preserved exactly. View density, buzz+sound and the
     account slot already live in the sheet markup in index.html. */
  var MOVES = [
    ['flUiRow', 'prophetSettingsTheme'],
    ['alertsCard', 'prophetSettingsAlerts'],
    ['installCard', 'prophetSettingsInstall']
  ];
  function moveControls() {
    var pending = false;
    MOVES.forEach(function (pair) {
      var el = $(pair[0]), slot = $(pair[1]);
      if (!slot) return;
      if (el) { if (el.parentNode !== slot) slot.appendChild(el); }
      else pending = true; // owning script has not created it yet (or never will)
    });
    // Install guidance may legitimately never appear (standalone /
    // dismissed): drop its empty section once alerts have landed.
    if ($('alertsCard') && !$('installCard')) {
      var sec = $('prophetSettingsInstallSec');
      if (sec && !sec.dataset.kept) sec.style.display = 'none';
    }
    return pending;
  }
  if (moveControls() && window.MutationObserver) {
    var observer = new MutationObserver(function () {
      if (!moveControls()) observer.disconnect();
    });
    observer.observe(document.body, { childList: true, subtree: false });
    // Stop watching eventually; a control that never appears (e.g.
    // dismissed install card) must not keep the observer alive.
    setTimeout(function () { observer.disconnect(); moveControls(); }, 15000);
  }
  // If the install card arrives after its section was hidden, show it.
  var installSlot = $('prophetSettingsInstall');
  if (installSlot && window.MutationObserver) {
    new MutationObserver(function () {
      var sec = $('prophetSettingsInstallSec');
      if (sec && installSlot.children.length) {
        sec.dataset.kept = '1';
        sec.style.display = '';
      }
    }).observe(installSlot, { childList: true });
  }

  window.ProphetNavSheets = {
    openMenu: openMenu,
    openSettings: openSettings,
    close: function () { close(true); },
    isOpen: function () { return !!openSheet; },
    _test: { focusables: focusables, moveControls: moveControls }
  };
})();
