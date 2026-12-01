const DPI = 300;
const CM_TO_INCH = 2.54;

// Referencias DOM
const fileInput = document.getElementById('fileInput');
const workCanvas = document.getElementById('workCanvas');
const ctx = workCanvas.getContext('2d', { willReadFrequently: true });
const svgContainer = document.getElementById('svgContainer');
const placeholderMsg = document.getElementById('placeholderMsg');

const widthCmInput = document.getElementById('widthCm');
const heightCmInput = document.getElementById('heightCm');
const lockRatioBtn = document.getElementById('lockRatio');
const pxReadout = document.getElementById('pxReadout');

const toggleBgRemove = document.getElementById('toggleBgRemove');
const bgControls = document.getElementById('bgControls');
const bgTolerance = document.getElementById('bgTolerance');
const tolVal = document.getElementById('tolVal');
const btnPickColor = document.getElementById('btnPickColor');

const colorCountSelect = document.getElementById('colorCount');
const smoothLevelSelect = document.getElementById('smoothLevel');
const btnVectorize = document.getElementById('btnVectorize');
const btnDownloadSvg = document.getElementById('btnDownloadSvg');
const btnDownloadPng = document.getElementById('btnDownloadPng');
const btnReset = document.getElementById('btnReset');
const loader = document.getElementById('loader');

// Zoom y Pan
const viewport = document.getElementById('viewport');
const canvasStage = document.getElementById('canvasStage');
const zoomLevelText = document.getElementById('zoomLevel');

let originalImage = null;
let aspectRatio = 1;
let isRatioLocked = true;
let targetBgColor = null;
let isPickingColor = false;
let generatedSvgString = '';

let scale = 1;
let panX = 0;
let panY = 0;
let isDragging = false;
let startX = 0;
let startY = 0;

// --- 1. CARGA DE IMAGEN ---
fileInput.addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = (event) => {
    const img = new Image();
    img.onload = () => {
      originalImage = img;
      aspectRatio = img.width / img.height;

      // Calcular tamaño inicial en cm a 300 DPI (máximo 20 cm por defecto para manejo rápido)
      let initW = +(img.width / DPI * CM_TO_INCH).toFixed(1);
      if (initW > 25) initW = 20;
      if (initW < 2) initW = 10;
      const initH = +(initW / aspectRatio).toFixed(1);

      widthCmInput.value = initW;
      heightCmInput.value = initH;
      updatePixelReadout();

      // Detectar automáticamente el color de la esquina superior izquierda como fondo base
      targetBgColor = null;
      renderPreviewImage();

      placeholderMsg.style.display = 'none';
      svgContainer.style.display = 'none';
      workCanvas.style.display = 'block';
      btnVectorize.disabled = false;
      btnDownloadSvg.disabled = true;
      btnDownloadPng.disabled = true;
      resetZoom();
    };
    img.src = event.target.result;
  };
  reader.readAsDataURL(file);
});

// --- 2. CONTROL DE DIMENSIONES EN CM ---
function cmToPx(cm) {
  return Math.round((parseFloat(cm) / CM_TO_INCH) * DPI);
}

function updatePixelReadout() {
  const wPx = cmToPx(widthCmInput.value || 10);
  const hPx = cmToPx(heightCmInput.value || 10);
  pxReadout.textContent = `Resolución de salida: ${wPx} × ${hPx} px (300 DPI)`;
}

widthCmInput.addEventListener('input', () => {
  if (isRatioLocked && widthCmInput.value > 0) {
    heightCmInput.value = +(widthCmInput.value / aspectRatio).toFixed(1);
  }
  updatePixelReadout();
});

heightCmInput.addEventListener('input', () => {
  if (isRatioLocked && heightCmInput.value > 0) {
    widthCmInput.value = +(heightCmInput.value * aspectRatio).toFixed(1);
  }
  updatePixelReadout();
});

lockRatioBtn.addEventListener('click', () => {
  isRatioLocked = !isRatioLocked;
  lockRatioBtn.classList.toggle('active', isRatioLocked);
});

// --- 3. ELIMINACIÓN DE FONDO (OPCIONAL) ---
toggleBgRemove.addEventListener('change', () => {
  bgControls.classList.toggle('disabled', !toggleBgRemove.checked);
  if (originalImage) renderPreviewImage();
});

bgTolerance.addEventListener('input', () => {
  tolVal.textContent = bgTolerance.value;
  if (originalImage && toggleBgRemove.checked) renderPreviewImage();
});

btnPickColor.addEventListener('click', () => {
  isPickingColor = true;
  btnPickColor.textContent = '👆 Toca la imagen...';
  svgContainer.style.display = 'none';
  workCanvas.style.display = 'block';
});

workCanvas.addEventListener('click', (e) => {
  if (!isPickingColor || !originalImage) return;
  const rect = workCanvas.getBoundingClientRect();
  const x = Math.floor(((e.clientX - rect.left) / rect.width) * workCanvas.width);
  const y = Math.floor(((e.clientY - rect.top) / rect.height) * workCanvas.height);

  // Dibujar limpia para leer el color real
  ctx.clearRect(0, 0, workCanvas.width, workCanvas.height);
  ctx.drawImage(originalImage, 0, 0, workCanvas.width, workCanvas.height);
  const pixel = ctx.getImageData(x, y, 1, 1).data;
  targetBgColor = { r: pixel[0], g: pixel[1], b: pixel[2] };

  isPickingColor = false;
  btnPickColor.textContent = '🎯 Tocar fondo';
  renderPreviewImage();
});

function renderPreviewImage() {
  if (!originalImage) return;
  // Procesamos en una resolución interna óptima (hasta 1400px) para evitar bordes dentados
  const maxWorkDim = 1400;
  let w = originalImage.width;
  let h = originalImage.height;
  if (w > maxWorkDim || h > maxWorkDim) {
    if (w > h) {
      h = Math.round((h * maxWorkDim) / w);
      w = maxWorkDim;
    } else {
      w = Math.round((w * maxWorkDim) / h);
      h = maxWorkDim;
    }
  }

  workCanvas.width = w;
  workCanvas.height = h;
  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(originalImage, 0, 0, w, h);

  if (toggleBgRemove.checked) {
    const imgData = ctx.getImageData(0, 0, w, h);
    const data = imgData.data;

    // Si no se eligió color manual, toma la esquina (0,0)
    const bg = targetBgColor || { r: data[0], g: data[1], b: data[2] };
    const tol = parseInt(bgTolerance.value, 10);

    for (let i = 0; i < data.length; i += 4) {
      const dr = data[i] - bg.r;
      const dg = data[i + 1] - bg.g;
      const db = data[i + 2] - bg.b;
      const dist = Math.sqrt(dr * dr + dg * dg + db * db);

      if (dist <= tol) {
        data[i + 3] = 0; // Transparente puro (sin halos)
      } else if (dist <= tol + 12) {
        // Suavizado de borde anti-halo
        data[i + 3] = Math.round(((dist - tol) / 12) * 255);
      }
    }
    ctx.putImageData(imgData, 0, 0);
  }
}

// --- 4. VECTORIZACIÓN DE ALTA PRECISIÓN ---
btnVectorize.addEventListener('click', () => {
  if (!originalImage) return;
  loader.style.display = 'flex';

  setTimeout(() => {
    renderPreviewImage();
    const imgData = ctx.getImageData(0, 0, workCanvas.width, workCanvas.height);

    const smooth = parseFloat(smoothLevelSelect.value);
    const colors = parseInt(colorCountSelect.value, 10);

    // Parámetros calibrados para evitar nodos rotos, huecos o escalonados
    const options = {
      ltres: smooth,            // Precisión de líneas rectas
      qtres: smooth,            // Precisión de curvas cuadráticas
      pathomit: 4,              // Elimina ruido/basura de menos de 4px
      colorsampling: 2,         // Muestreo determinista exacto
      numberofcolors: colors,
      mincolorratio: 0,
      colorquantcycles: 5,      // 5 ciclos para fidelidad de color exacta
      blurradius: 1,            // Suaviza píxeles antes de trazar
      blurdelta: 20,
      strokewidth: 0.5,         // Cierra micro-grietas entre colores adyacentes
      linefilter: true,
      roundcoords: 2,           // Coordenadas con 2 decimales de precisión
      viewbox: true
    };

    let rawSvg = ImageTracer.imagedataToSVG(imgData, options);

    // Inyectar dimensiones físicas reales en centímetros en la cabecera del SVG
    const wCm = widthCmInput.value || 10;
    const hCm = heightCmInput.value || 10;
    rawSvg = rawSvg.replace(
      /<svg([^>]*)>/,
      `<svg$1 width="${wCm}cm" height="${hCm}cm">`
    );

    generatedSvgString = rawSvg;
    svgContainer.innerHTML = generatedSvgString;

    workCanvas.style.display = 'none';
    svgContainer.style.display = 'block';

    btnDownloadSvg.disabled = false;
    btnDownloadPng.disabled = false;
    loader.style.display = 'none';
  }, 80);
});

// --- 5. DESCARGAR SVG Y GUARDAR EN GALERÍA (PNG 300 DPI) ---
btnDownloadSvg.addEventListener('click', () => {
  if (!generatedSvgString) return;
  const blob = new Blob([generatedSvgString], { type: 'image/svg+xml;charset=utf-8' });
  triggerDownload(blob, `NaldoGrafic_Vector_${widthCmInput.value}x${heightCmInput.value}cm.svg`);
});

btnDownloadPng.addEventListener('click', () => {
  if (!generatedSvgString) return;
  loader.style.display = 'flex';

  const targetW = cmToPx(widthCmInput.value || 10);
  const targetH = cmToPx(heightCmInput.value || 10);

  const svgBlob = new Blob([generatedSvgString], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(svgBlob);
  const img = new Image();

  img.onload = () => {
    const exportCanvas = document.createElement('canvas');
    exportCanvas.width = targetW;
    exportCanvas.height = targetH;
    const eCtx = exportCanvas.getContext('2d');
    eCtx.drawImage(img, 0, 0, targetW, targetH);

    exportCanvas.toBlob((pngBlob) => {
      URL.revokeObjectURL(url);
      triggerDownload(pngBlob, `NaldoGrafic_HD_${widthCmInput.value}x${heightCmInput.value}cm_300DPI.png`);
      loader.style.display = 'none';
    }, 'image/png');
  };
  img.src = url;
});

function triggerDownload(blob, filename) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

// --- 6. ZOOM Y ARRASTRE PARA INSPECCIÓN DE DETALLES ---
function applyTransform() {
  canvasStage.style.transform = `translate(${panX}px, ${panY}px) scale(${scale})`;
  zoomLevelText.textContent = `${Math.round(scale * 100)}%`;
}

function resetZoom() {
  scale = 1;
  panX = 0;
  panY = 0;
  applyTransform();
}

document.getElementById('zoomIn').addEventListener('click', () => {
  scale = Math.min(scale + 0.5, 8); // Hasta 800% de zoom
  applyTransform();
});

document.getElementById('zoomOut').addEventListener('click', () => {
  scale = Math.max(scale - 0.5, 0.5);
  applyTransform();
});

document.getElementById('zoomFit').addEventListener('click', resetZoom);

// Arrastrar con dedo o ratón dentro del visor
viewport.addEventListener('pointerdown', (e) => {
  if (isPickingColor) return;
  isDragging = true;
  startX = e.clientX - panX;
  startY = e.clientY - panY;
});

viewport.addEventListener('pointermove', (e) => {
  if (!isDragging) return;
  panX = e.clientX - startX;
  panY = e.clientY - startY;
  applyTransform();
});

viewport.addEventListener('pointerup', () => isDragging = false);
viewport.addEventListener('pointercancel', () => isDragging = false);

btnReset.addEventListener('click', () => location.reload());
