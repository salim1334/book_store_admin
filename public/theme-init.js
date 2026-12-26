try {
  const saved = localStorage.getItem('admin-panel-theme');
  const dark = saved === 'dark' || (saved !== 'light' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', dark);
  document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
} catch {
  // The app falls back to its default light tokens when storage is unavailable.
}
