'use strict';

/* Light / dark theme.
   Remembers the choice on this device, or follows the device setting. */

(function () {
  const STORAGE_KEY = 'hideout-theme';

  function savedTheme() {
    try {
      const value = localStorage.getItem(STORAGE_KEY);
      return value === 'light' || value === 'dark' ? value : null;
    } catch (error) {
      return null;
    }
  }

  function deviceTheme() {
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }

  let current = savedTheme() || deviceTheme();

  /* The button always names the theme you will switch TO */
  function showTheme() {
    document.documentElement.setAttribute('data-bs-theme', current);
    const next = current === 'dark' ? 'light' : 'dark';
    const label = document.getElementById('theme-label');
    const button = document.getElementById('theme-toggle');
    if (label) label.textContent = next === 'dark' ? 'Dark theme' : 'Light theme';
    if (button) button.setAttribute('aria-label', 'Switch to ' + next + ' theme');
  }

  showTheme();

  document.addEventListener('DOMContentLoaded', function () {
    showTheme();
    document.getElementById('theme-toggle').addEventListener('click', function () {
      current = current === 'dark' ? 'light' : 'dark';
      showTheme();
      try {
        localStorage.setItem(STORAGE_KEY, current);
      } catch (error) {
        /* storage blocked: the theme still works for this visit */
      }
    });
  });
})();
