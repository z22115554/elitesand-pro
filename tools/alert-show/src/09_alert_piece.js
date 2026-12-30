// Layer access is opt-in. Built-in alerts and the catalogue still execute the original draw calls directly.
function alertPiece(ctx, key, cx, cy, w, h, paint) {
  const painter = window.alertPiecePainter;
  return painter ? painter(ctx, key, cx, cy, w, h, paint) : paint();
}
