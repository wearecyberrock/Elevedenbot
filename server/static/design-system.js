// The component gallery (design-system.html): ?theme=light shows the light theme, and the button switches it.
(function () {
  const root = document.documentElement;
  const want = new URLSearchParams(location.search).get('theme');
  root.dataset.theme = want === 'light' ? 'light' : 'dark';
  const btn = document.getElementById('dsTheme');
  const label = () => { btn.textContent = root.dataset.theme === 'light' ? 'Dark theme' : 'Light theme'; };
  btn.addEventListener('click', () => {
    root.dataset.theme = root.dataset.theme === 'light' ? 'dark' : 'light';
    history.replaceState(null, '', '?theme=' + root.dataset.theme);
    label();
  });
  label();
})();
