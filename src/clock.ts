// Zegar gry podaje czas w pełnych sekundach, także po przerwie w grze.
export function gameTime() {
  return Math.floor(Date.now() / 1000);
}
