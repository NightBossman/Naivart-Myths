// Zegar gry odmierza sekundy od uruchomienia niezależnie od zmian godziny w systemie.
export function gameTime() {
  return Math.floor((performance.timeOrigin + performance.now()) / 1000);
}
