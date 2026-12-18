import { ProjectedLabel } from '../types/layers';

export function renderProjectedLabelsCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  dpr: number,
  labels: ProjectedLabel[],
): void {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);

  if (labels.length === 0) return;

  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';

  for (const label of labels) {
    // Draw short leader line for offset small islands
    if (label.isIslandLeader) {
      ctx.save();
      ctx.strokeStyle = label.selected ? 'rgba(251, 191, 36, 0.78)' : 'rgba(125, 211, 252, 0.55)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(label.anchorX, label.anchorY);
      ctx.lineTo(label.x, label.y);
      ctx.stroke();
      ctx.restore();
    }

    if (label.kind === 'flag' && label.flag) {
      ctx.font = '15px ui-sans-serif, system-ui, sans-serif';
      const padX = 5;
      const boxW = 24;
      const boxH = 20;
      const rx = label.x - boxW / 2;
      const ry = label.y - boxH / 2;
      ctx.fillStyle = label.selected ? 'rgba(251, 191, 36, 0.25)' : 'rgba(7, 12, 29, 0.8)';
      ctx.strokeStyle = label.selected ? 'rgba(251, 191, 36, 0.9)' : 'rgba(56, 189, 248, 0.4)';
      ctx.lineWidth = label.selected ? 1.4 : 1;
      ctx.beginPath();
      ctx.roundRect(rx, ry, boxW, boxH, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.fillText(label.flag, label.x, label.y + 0.5);
      void padX;
      continue;
    }

    const displayText =
      label.kind === 'combined' && label.flag
        ? `${label.flag} ${label.text}`
        : label.kind === 'city'
          ? `• ${label.text}`
          : label.text;

    const isCity = label.kind === 'city';
    ctx.font = label.selected
      ? '600 12px ui-sans-serif, system-ui, -apple-system, sans-serif'
      : isCity
        ? '600 11px ui-sans-serif, system-ui, -apple-system, sans-serif'
        : '500 11.5px ui-sans-serif, system-ui, -apple-system, sans-serif';

    const textWidth = ctx.measureText(displayText).width;
    const boxW = Math.ceil(textWidth + 14);
    const boxH = isCity ? 18 : 20;
    const rx = label.x - boxW / 2;
    const ry = label.y - boxH / 2;

    ctx.fillStyle = label.selected
      ? 'rgba(15, 23, 42, 0.94)'
      : isCity
        ? 'rgba(8, 22, 34, 0.86)'
        : 'rgba(7, 12, 29, 0.82)';
    ctx.strokeStyle = label.selected
      ? 'rgba(251, 191, 36, 0.92)'
      : isCity
        ? 'rgba(52, 211, 153, 0.5)'
        : 'rgba(148, 163, 184, 0.35)';
    ctx.lineWidth = label.selected ? 1.4 : 0.9;

    ctx.beginPath();
    ctx.roundRect(rx, ry, boxW, boxH, 6);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = label.selected ? '#fef08a' : isCity ? '#a7f3d0' : '#f1f5f9';
    ctx.fillText(displayText, label.x, label.y + 0.5);
  }
}
