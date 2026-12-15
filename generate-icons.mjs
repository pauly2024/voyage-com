import { createCanvas } from 'canvas';
import fs from 'fs';
import path from 'path';

const sizes = [72, 96, 128, 144, 152, 192, 384, 512];

function drawIcon(ctx, size) {
  const centerX = size / 2;
  const centerY = size / 2;
  const radius = size * 0.25;
  
  // Background gradient
  const gradient = ctx.createLinearGradient(0, 0, size, size);
  gradient.addColorStop(0, '#0ea5e9');
  gradient.addColorStop(1, '#0369a1');
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.roundRect(0, 0, size, size, size * 0.2);
  ctx.fill();
  
  // Circle
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = size * 0.06;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.arc(centerX, centerY, size * 0.25, 0, Math.PI * 2);
  ctx.stroke();
  
  // Checkmark
  ctx.beginPath();
  ctx.moveTo(centerX - radius * 0.35, centerY);
  ctx.lineTo(centerX - radius * 0.05, centerY + radius * 0.3);
  ctx.lineTo(centerX + radius * 0.35, centerY - radius * 0.3);
  ctx.stroke();
}

for (const size of sizes) {
  const canvas = createCanvas(size, size);
  const ctx = canvas.getContext('2d');
  drawIcon(ctx, size);
  
  const buffer = canvas.toBuffer('image/png');
  fs.writeFileSync(path.join('public/icons', `icon-${size}.png`), buffer);
  console.log(`Generated icon-${size}.png`);
}

// Also create a 144x144 for the manifest
const canvas144 = createCanvas(144, 144);
const ctx144 = canvas144.getContext('2d');
drawIcon(ctx144, 144);
fs.writeFileSync(path.join('public/icons', 'icon-144.png'), canvas144.toBuffer('image/png'));
console.log('Generated icon-144.png');

console.log('All icons generated!');