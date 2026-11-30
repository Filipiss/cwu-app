// backend/src/utils/trayDot.js
// Ponto colorido no canto do ícone da bandeja, para ver de relance o estado dos comandos de voz:
//   verde = ouvindo, amarelo = ligando, vermelho = erro, azul (piscada) = entendeu um comando.
// Trabalha direto nos pixels (BGRA, como o Electron entrega no Windows), sem arquivos de ícone extras.

const COLORS = {
  listening: [0x22, 0xc5, 0x5e], // verde
  starting: [0xf5, 0x9e, 0x0b],  // amarelo
  error: [0xef, 0x44, 0x44],     // vermelho
  heard: [0x3b, 0x82, 0xf6]      // azul
};

/**
 * Pinta o ponto no canto inferior direito de uma imagem BGRA (pura, testável). Devolve um Buffer novo.
 * Um contorno escuro deixa o ponto visível tanto na barra clara quanto na escura.
 */
function paintDot(bitmap, width, height, state) {
  const rgb = COLORS[state];
  const out = Buffer.from(bitmap);
  if (!rgb) return out;
  const r = Math.max(2.5, width * 0.22);       // raio do ponto
  const cx = width - r - 0.5;
  const cy = height - r - 0.5;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
      if (d > r + 1) continue;
      const i = (y * width + x) * 4;
      if (d <= r) {
        // suaviza a borda do ponto
        const a = Math.min(1, r - d + 0.5);
        out[i] = Math.round(rgb[2] * a + out[i] * (1 - a));
        out[i + 1] = Math.round(rgb[1] * a + out[i + 1] * (1 - a));
        out[i + 2] = Math.round(rgb[0] * a + out[i + 2] * (1 - a));
        out[i + 3] = Math.max(out[i + 3], Math.round(255 * a));
      } else {
        // contorno de 1 px
        const a = Math.min(1, r + 1 - d) * 0.85;
        out[i] = Math.round(20 * a + out[i] * (1 - a));
        out[i + 1] = Math.round(20 * a + out[i + 1] * (1 - a));
        out[i + 2] = Math.round(20 * a + out[i + 2] * (1 - a));
        out[i + 3] = Math.max(out[i + 3], Math.round(255 * a));
      }
    }
  }
  return out;
}

const TOOLTIPS = {
  listening: 'CWU App — comandos de voz ouvindo',
  starting: 'CWU App — ligando os comandos de voz…',
  error: 'CWU App — os comandos de voz pararam',
  heard: 'CWU App — comando entendido'
};

module.exports = { COLORS, TOOLTIPS, paintDot };
