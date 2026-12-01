// Barra de navegación común a todas las páginas.
(function () {
  const paginas = [['/', 'Dashboard'], ['/clasificar', '¿Dónde lo boto? (IA)'], ['/chat', 'ReciBot'], ['/reportes', 'Reportes automáticos']];
  const actual = location.pathname.replace(/\.html$/, '') || '/';
  const nav = document.createElement('nav');
  nav.className = 'barra';
  nav.innerHTML = '<div class="marca">♻ Planta de Reciclaje VR <span>ODS 12 · Piura</span></div>' +
    paginas.map(([h, t]) => `<a href="${h}" class="${actual === h ? 'activo' : ''}">${t}</a>`).join('');
  document.body.prepend(nav);
})();
