// Aplica el tema antes de pintar, para que no parpadee.
document.documentElement.dataset.tema =
  localStorage.getItem('tema') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'oscuro' : 'claro');
