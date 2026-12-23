'use strict';
const byId = id => document.getElementById(id);
const preview = byId('preview');
const sliders = ['detail', 'brightness', 'contrast', 'density'];
const modes = [...document.querySelectorAll('.mode')];
const palettes = {
  ascii: [['Градации', ' .:-=+*#%@'], ['Знаки', ' .,:;!?+*#'], ['Буквы и цифры', ' ilt17szOQMW']],
  dots: [['Разные точки', '·•●'], ['Мелкие точки', '·'], ['Крупные точки', '●'], ['Контурные точки', '∘○']]
};
const emojiSets = [
  ['Звёзды и цветы', ['·', '˚', '⋆', '✧', '✩', '❀', '✦']],
  ['Океан', ['·', '˚', '𓆜', '𓆟', '𓆞', '𓆝']],
  ['Орнаменты', ['°', '⋆', 'ೃ࿔', '⊹', '𐙚', '༺☆༻', '°❀⋆']],
  ['Свой набор', []]
];
palettes.emoji = emojiSets;
const paletteIndex = {ascii: 0, dots: 0, emoji: 0};
const videoFormats = ['video/mp4;codecs=avc1', 'video/mp4;codecs=h264', 'video/mp4;codecs=avc1.420028'];
const mediaType = videoFormats.find(type => globalThis.MediaRecorder?.isTypeSupported(type));
let videoUrl = '';
let exporting = false;

const font = 'Menlo, Consolas, "DejaVu Sans Mono", monospace';
const sample = document.createElement('canvas');
const sampleContext = sample.getContext('2d', {willReadFrequently:true});
const maskBits = [[1, 8], [2, 16], [4, 32], [64, 128]];
const bayer = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]];
let source, mode = 'braille', lines = [], frame = 0, loadId = 0;
const clamp = n => Math.max(0, Math.min(1, n));
function announce(message, error = false) {
  byId('status').textContent = message;
  byId('status').classList.toggle('error', error);
}

function makeDemo() {
  const canvas = document.createElement('canvas');
  canvas.width = 480;
  canvas.height = 355;
  const ctx = canvas.getContext('2d');
  const pixels = ctx.createImageData(canvas.width, canvas.height);
  let seed = 427;
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const craters = Array.from({length:62}, () => [random()*2-1, random()*2-1, .02+random()**2*.22, random()]);
  for (let y=0; y<canvas.height; y++) {
    for (let x=0; x<canvas.width; x++) {
      const u = (x-240)/151, v = (y-177)/151;
      const r = u*u+v*v;
      let value = random() > .9992 ? 77+120*random() : 0;
      if (r < 1) {
        const z = Math.sqrt(1-r);
        const light = Math.max(0, -.53*u-.28*v+.8*z);
        let terrain = .79 + .09*Math.sin(u*16+Math.cos(v*11))+.07*Math.sin(v*27+u*15);
        terrain -= .20*Math.exp(-((u+.31)**2*12+(v+.19)**2*17));
        terrain -= .17*Math.exp(-((u-.07)**2*22+(v-.16)**2*12));
        for (const [cx,cy,radius,depth] of craters) {
          const d = Math.hypot(u-cx,v-cy)/radius;
          if (d<1.2) terrain += (d<.79 ? -.17 : .20)*depth;
        }
        value = 255*light*(terrain+.18*(random()-.5));
      }
      const i = (y*canvas.width+x)*4;
      pixels.data[i] = pixels.data[i+1] = pixels.data[i+2] = value;
      pixels.data[i+3] = 255;
    }
  }
  ctx.putImageData(pixels,0,0);
  return canvas;
}

function isVideo(asset) {
  return asset instanceof HTMLVideoElement;
}

function previewThumbnail(asset) {
  const thumb = document.createElement('canvas');
  thumb.width = 96;
  thumb.height = 90;
  const width = asset.videoWidth || asset.width;
  const height = asset.videoHeight || asset.height;
  const scale = Math.min(96 / width, 90 / height);
  thumb.getContext('2d').drawImage(asset, (96-width*scale)/2, (90-height*scale)/2, width*scale, height*scale);
  return thumb.toDataURL();
}

function setSource(asset, name, url = '') {
  if (isVideo(source)) {
    source.pause();
    source.removeAttribute('src');
    source.load();
  }
  if (videoUrl) URL.revokeObjectURL(videoUrl);
  source = asset;
  videoUrl = url;
  byId('thumb').src = previewThumbnail(asset);
  byId('filename').textContent = name;
  byId('filename').title = name;
  const video = isVideo(asset);
  byId('player').hidden = !video;
  byId('video-export').hidden = !video;
  byId('copy').textContent = video ? 'Копировать кадр' : 'Копировать текст';
  byId('file-info').textContent = video
    ? asset.duration.toFixed(1).replace('.', ',') + ' с · ' + asset.videoWidth + ' × ' + asset.videoHeight
    : 'Перетащите фото или видео';
  if (video) {
    byId('seek').max = asset.duration;
    for (const event of ['play', 'pause', 'seeked', 'ended', 'timeupdate']) {
      asset.addEventListener(event, () => {
        if (source === asset) schedule();
      });
    }
    updatePlayer();
  }
  schedule();
}

function showDemo() {
  loadId++;
  setSource(makeDemo(), 'Луна · пример');
  announce('Открыт пример. Файлы обрабатываются в браузере.');
}

function openVideo(url) {
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  const ready = new Promise((resolve, reject) => {
    const timeout = setTimeout(() => finish(new Error('Видео не загрузилось.')), 15000);
    const loaded = () => finish();
    const failed = () => finish(new Error('Не удалось открыть видео. Попробуйте MP4 с H.264 или WebM.'));
    function finish(error) {
      clearTimeout(timeout);
      video.removeEventListener('loadeddata', loaded);
      video.removeEventListener('error', failed);
      if (error) reject(error);
      else resolve(video);
    }
    video.addEventListener('loadeddata', loaded);
    video.addEventListener('error', failed);
  });
  video.src = url;
  return ready;
}

async function loadFile(file) {
  if (!file || exporting) return;
  const id = ++loadId;
  const ext = file.name.split('.').pop().toLowerCase();
  const video = ['mp4','webm'].includes(ext);
  if (!video && !['jpeg','jpg','png','webp'].includes(ext)) {
    announce('Выберите JPG, PNG, WebP, MP4 или WebM.', true);
    return;
  }
  const limit = video ? 50 : 20;
  if (file.size > limit * 1_000_000) {
    announce('Файл превышает лимит ' + limit + ' МБ.', true);
    return;
  }
  const url = URL.createObjectURL(file);
  try {
    let asset;
    if (video) {
      asset = await openVideo(url);
      if (!Number.isFinite(asset.duration) || asset.duration <= 0 || asset.duration > 15) {
        throw new Error('Загрузите видео продолжительностью до 15 секунд.');
      }
      const dimensions = [asset.videoWidth, asset.videoHeight].sort((a,b)=>b-a);
      if (dimensions[0] > 1920 || dimensions[1] > 1080) {
        throw new Error('Максимальный размер видео — 1920 × 1080 для горизонтального или 1080 × 1920 для вертикального.');
      }
    } else {
      asset = new Image();
      asset.src = url;
      await asset.decode();
    }
    if (id !== loadId || exporting) return;
    setSource(asset, file.name, video ? url : '');
    announce(video ? 'Видео загружено. Предпросмотр и экспорт без звука.' : 'Фото загружено.');
  } catch (error) {
    if (id === loadId) announce(video ? error.message : 'Не удалось открыть фото. Попробуйте другой JPG, PNG или WebP.', true);
  } finally {
    if (videoUrl !== url) URL.revokeObjectURL(url);
  }
}

function fillRange(input) {
  const min = Number(input.min);
  const width = Number(input.max) - min;
  input.style.setProperty('--fill', ((input.value - min) / width * 100) + '%');
}

function updatePlayer() {
  const playing = !source.paused && !source.ended;
  byId('play').textContent = playing ? 'Ⅱ' : '▶';
  byId('play').setAttribute('aria-label', playing ? 'Пауза' : 'Воспроизвести');
  byId('seek').value = source.currentTime;
  fillRange(byId('seek'));
  const stamp = seconds => Math.floor(seconds/60) + ':' + String(Math.floor(seconds%60)).padStart(2,'0');
  byId('time').textContent = stamp(source.currentTime) + ' / ' + stamp(source.duration);
}

byId('play').onclick = async () => {
  if (source.paused || source.ended) {
    if (source.ended) source.currentTime = 0;
    try { await source.play(); }
    catch { announce('Не удалось воспроизвести видео.', true); }
  } else source.pause();
};
byId('seek').oninput = event => {
  source.currentTime = +event.target.value;
  updatePlayer();
};

function readTones(width, height, asset) {
  sample.width = width;
  sample.height = height;
  const invert = byId('invert').checked;
  sampleContext.fillStyle = invert ? 'white' : 'black';
  sampleContext.fillRect(0,0,width,height);
  sampleContext.imageSmoothingQuality = 'high';
  sampleContext.drawImage(asset,0,0,width,height);
  const {data} = sampleContext.getImageData(0,0,width,height);
  const brightness = +byId('brightness').value / 200;
  const contrast = +byId('contrast').value / 100;
  const gain = contrast >= 0 ? 1+contrast*2 : 1+contrast*.9;
  const density = +byId('density').value / 100;
  return Float32Array.from({length:width*height}, (_, i) => {
    const p = i*4;
    const luma = (data[p]*.2126+data[p+1]*.7152+data[p+2]*.0722)/255;
    const adjusted = clamp((luma-.5)*gain+.5+brightness);
    return clamp((invert ? 1-adjusted : adjusted)*(.4+1.2*density));
  });
}

function braille(columns, rows, asset) {
  const width = columns*2;
  const tones = readTones(width, rows*4, asset);
  return Array.from({length:rows}, (_,y) => {
    let line = '';
    for (let x=0;x<columns;x++) {
      let mask=0;
      for (let dy=0;dy<4;dy++) for (let dx=0;dx<2;dx++) {
        const px=x*2+dx, py=y*4+dy;
        const threshold=.24+.41*(bayer[py%4][px%4]+.5)/16;
        if (tones[py*width+px]>threshold) mask |= maskBits[dy][dx];
      }
      line += String.fromCharCode(0x2800+mask);
    }
    return [...line];
  });
}

function ascii(columns, rows, asset) {
  const tones = readTones(columns, rows, asset);
  const ramp = palettes.ascii[paletteIndex.ascii][1];
  return Array.from({length:rows}, (_,y) => {
    let line='';
    for (let x=0;x<columns;x++) line += ramp[Math.round(tones[y*columns+x]*(ramp.length-1))];
    return [...line];
  });
}

function dots(columns, rows, asset) {
  const tones = readTones(columns, rows, asset);
  const glyphs = palettes.dots[paletteIndex.dots][1];
  return Array.from({length:rows}, (_,y) => {
    let line='';
    const direction = y%2 ? -1 : 1;
    for (let step=0;step<columns;step++) {
      const x = direction===1 ? step : columns-1-step;
      const i = y*columns+x;
      const tone = clamp(tones[i]);
      const level = Math.round(tone*glyphs.length);
      const error = tone-level/glyphs.length;
      const spread = (dx,dy,weight) => {
        const nx=x+dx, ny=y+dy;
        if (nx>=0 && nx<columns && ny<rows) tones[ny*columns+nx] += error*weight/16;
      };
      spread(direction,0,7);
      spread(-direction,1,3);
      spread(0,1,5);
      spread(direction,1,1);
      const character = level ? glyphs[level-1] : ' ';
      line = direction===1 ? line+character : character+line;
    }
    return [...line];
  });
}

function emojiTokens() {
  const tokens = emojiSets[paletteIndex.emoji][1];
  if (tokens.length) return tokens;
  return byId('custom').value.trim().split(/\s+/u).filter(Boolean).slice(0, 16);
}

function emoji(columns, rows, asset) {
  const tones = readTones(columns, rows, asset);
  const tokens = emojiTokens();
  return Array.from({length:rows}, (_,y) => Array.from({length:columns}, (_,x) => {
    const level = Math.round(tones[y*columns+x]*tokens.length);
    return level ? tokens[level-1] : '';
  }));
}

function paint(canvas, grid, transparent, video = false) {
  const columns = grid[0].length;
  const decorative = mode === 'emoji';
  const stepX=decorative?29:15, stepY=24, padding=16;
  const width = columns*stepX+padding*2;
  const height = grid.length*stepY+padding*2;
  const scale = video ? Math.min(1, 1280/Math.max(width,height)) : 1;
  const outWidth = video ? Math.max(2, Math.round(width*scale/2)*2) : width;
  const outHeight = video ? Math.max(2, Math.round(height*scale/2)*2) : height;
  if (canvas.width !== outWidth) canvas.width = outWidth;
  if (canvas.height !== outHeight) canvas.height = outHeight;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(outWidth/width,0,0,outHeight/height,0,0);
  ctx.clearRect(0,0,width,height);
  if (!transparent) {
    ctx.fillStyle='#111110';
    ctx.fillRect(0,0,width,height);
  }
  ctx.font = decorative ? '21px Onest, Egyptian, Symbols, sans-serif' : '24px '+font;
  ctx.textAlign='center';
  ctx.textBaseline='middle';
  ctx.fillStyle='#f8f7f2';
  grid.forEach((line,y) => {
    for (let x=0;x<columns;x++) {
      const char = line[x];
      if (char && char!==' ' && char!=='⠀') ctx.fillText(char,padding+(x+.5)*stepX,padding+(y+.5)*stepY,decorative?stepX-2:undefined);
    }
  });
}

function makeLines(asset) {
  const aspect = isVideo(asset) ? asset.videoHeight/asset.videoWidth : asset.height/asset.width;
  const detail = +byId('detail').value;
  const limit = mode === 'emoji' ? Math.round(detail*.38) : detail;
  const ratio = mode === 'emoji' ? 24/29 : 1.6;
  const columns = Math.max(1, Math.min(limit, Math.round(limit*ratio/aspect)));
  const rows = Math.max(1, Math.min(limit,Math.round(columns*aspect/ratio)));
  return {braille, ascii, dots, emoji}[mode](columns,rows,asset);
}

function render() {
  frame = 0;
  if (isVideo(source)) {
    updatePlayer();
    if (!source.paused && !source.ended) schedule();
    if (source.seeking || source.readyState < 2) return;
  }
  lines = makeLines(source);
  paint(preview,lines,true);
  byId('size').textContent = lines[0].length+' × '+lines.length+' симв.';
  for (const id of sliders) {
    const input = byId(id);
    byId(id+'-value').textContent = input.value+(id==='density'?'%':'');
    fillRange(input);
  }
}

function schedule() {
  if (!frame) frame = requestAnimationFrame(render);
}

function currentText() {
  if (frame) {
    cancelAnimationFrame(frame);
    render();
  }
  return lines.map(row => mode === 'emoji'
    ? row.map(cell => cell || '\u2007').join(' ')
    : row.join('')).join('\n');
}

function selectMode(next) {
  mode = next;
  for (const button of modes) button.setAttribute('aria-pressed',button.dataset.mode===mode);
  byId('palette-row').hidden = !palettes[mode];
  if (palettes[mode]) {
    byId('palette').replaceChildren(...palettes[mode].map(([label],index) => new Option(label,index)));
    byId('palette').value = paletteIndex[mode];
  }
  updatePalette();
  schedule();
}

function download(blob, extension, selectedMode = mode) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'dot-lab-'+selectedMode+'.'+extension;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function legacyCopy(text) {
  const field = document.createElement('textarea');
  field.className = 'sr';
  field.value = text;
  document.body.append(field);
  field.select();
  try {
    if (!document.execCommand('copy')) throw new Error('Clipboard unavailable');
  } finally {
    field.remove();
    byId('copy').focus();
  }
}

// Preserve blank cells when a text field trims or collapses ordinary spaces.
function clipboardText(text) {
  return text.replace(/ /g, '\u00a0');
}

function clipboardHtml(text) {
  const escaped = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return '<pre style="font-family:Menlo,Consolas,monospace;white-space:pre;line-height:1.2;font-size:12px;margin:0">' + escaped + '</pre>';
}

byId('copy').onclick = async () => {
  const text = clipboardText(currentText());
  try {
    try {
      if (navigator.clipboard?.write && typeof ClipboardItem !== 'undefined') {
        await navigator.clipboard.write([new ClipboardItem({
          'text/plain': new Blob([text], {type:'text/plain'}),
          'text/html': new Blob([clipboardHtml(text)], {type:'text/html'})
        })]);
      } else {
        await navigator.clipboard.writeText(text);
      }
    } catch {
      try { await navigator.clipboard.writeText(text); }
      catch { legacyCopy(text); }
    }
    announce('Текст скопирован. Если рисунок переносится на новые строки, уменьшите детализацию или выберите моноширинный шрифт.');
  } catch {
    announce('Браузер заблокировал копирование. Скачайте TXT, чтобы получить текст.', true);
  }
};

// Crop the empty border and omit trailing blank cells so mobile text
// editors have fewer invisible characters to wrap. A Unicode line separator
// keeps rows within a single paragraph.
function storiesText(grid) {
  const blank = '\u2800';
  const occupied = grid.map(row => ({
    first: row.findIndex(cell => cell !== blank),
    last: row.findLastIndex(cell => cell !== blank)
  }));
  const visibleRows = occupied.map((row, index) => row.first >= 0 ? index : -1).filter(index => index >= 0);

  if (!visibleRows.length) return blank;

  const left = Math.min(...visibleRows.map(index => occupied[index].first));
  const top = visibleRows[0];
  const bottom = visibleRows[visibleRows.length - 1];

  return grid.slice(top, bottom+1).map((row, index) => {
    const right = occupied[top+index].last;
    return right >= 0 ? row.slice(left, right+1).join('') : blank;
  }).join('\u2028');
}

byId('copy-stories').onclick = async () => {
  if (isVideo(source)) {
    if (source.seeking || source.readyState < 2) {
      announce('Дождитесь загрузки текущего кадра.', true);
      return;
    }
    source.pause();
  }

  byId('detail').value = Math.min(Number(byId('detail').value), 24);
  selectMode('braille');
  currentText();
  const text = storiesText(lines);

  try {
    try { await navigator.clipboard.writeText(text); }
    catch { legacyCopy(text); }
    announce('Текст для Stories скопирован. В Instagram выберите выравнивание по левому краю; если строки переносятся, уменьшите размер шрифта.');
  } catch {
    announce('Не удалось скопировать текст. Скачайте TXT.', true);
  }
};

byId('txt').onclick = () => {
  download(new Blob([currentText()], {type:'text/plain;charset=utf-8'}), 'txt');
  announce('TXT готов.');
};

function currentPng() {
  currentText();
  const canvas = document.createElement('canvas');
  paint(canvas, lines, byId('transparent').checked);
  return new Promise((resolve, reject) => canvas.toBlob(blob => {
    if (blob) resolve(blob);
    else reject(new Error('Не удалось создать PNG.'));
  }, 'image/png'));
}

byId('png').onclick = async () => {
  const selectedMode = mode;
  try {
    download(await currentPng(), 'png', selectedMode);
    announce('PNG готов.');
  } catch {
    announce('Не удалось создать PNG. Уменьшите детализацию и повторите экспорт.', true);
  }
};
function updatePalette() {
  const decorative = mode === 'emoji';
  byId('palette-preview').hidden = !decorative;
  byId('custom-row').hidden = !decorative || paletteIndex.emoji !== 3;
  if (decorative) {
    const sample = emojiTokens().join('  ');
    byId('palette-preview').textContent = sample;
    Promise.allSettled([
      document.fonts.load('21px Onest', sample),
      document.fonts.load('21px Egyptian', sample),
      document.fonts.load('21px Symbols', sample)
    ]).then(schedule);
  }
}
byId('palette').onchange = () => {
  paletteIndex[mode] = +byId('palette').value;
  updatePalette();
  schedule();
};
byId('custom').oninput = () => {
  updatePalette();
  schedule();
};
for (const button of modes) button.onclick = () => selectMode(button.dataset.mode);
for (const id of [...sliders,'invert']) byId(id).oninput = schedule;
byId('reset').onclick = () => {
  for (const id of sliders) byId(id).value = byId(id).defaultValue;
  byId('invert').checked = false;
  paletteIndex.ascii = paletteIndex.dots = paletteIndex.emoji = 0;
  byId('custom').value = '';
  selectMode(mode);
};
byId('upload').onclick = () => byId('file').click();
byId('demo').onclick = showDemo;
byId('file').onchange = event => {
  loadFile(event.target.files[0]);
  event.target.value = '';
};
for (const zone of [byId('drop'),byId('stage')]) {
  zone.ondragover = event => {
    if (!event.dataTransfer.types.includes('Files')) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
    zone.classList.add('drag');
  };
  zone.ondragleave = event => {
    if (!zone.contains(event.relatedTarget)) zone.classList.remove('drag');
  };
  zone.ondrop = event => {
    event.preventDefault();
    zone.classList.remove('drag');
    loadFile(event.dataTransfer.files[0]);
  };
}
window.addEventListener('dragover', event => {
  if (event.dataTransfer.types.includes('Files')) event.preventDefault();
});
window.addEventListener('drop', event => {
  if (event.dataTransfer.types.includes('Files')) event.preventDefault();
});
showDemo();
document.fonts?.ready.then(schedule);

async function recordVideo(url) {
  const asset = await openVideo(url);
  const canvas = document.createElement('canvas');
  let stream, recorder, drawFrame, timeout, rejectRecording;
  const checkVisibility = () => {
    if (document.hidden) rejectRecording?.(new Error('Оставьте вкладку открытой во время экспорта и попробуйте ещё раз.'));
  };
  try {
    paint(canvas, makeLines(asset), false, true);
    stream = canvas.captureStream(24);
    recorder = new MediaRecorder(stream, {mimeType:mediaType, videoBitsPerSecond:4_000_000});
    const chunks = [];
    const complete = new Promise((resolve, reject) => {
      rejectRecording = reject;
      recorder.ondataavailable = event => {
        if (event.data.size) chunks.push(event.data);
      };
      recorder.onerror = () => reject(new Error('Браузер прервал запись видео.'));
      recorder.onstop = () => chunks.length
        ? resolve(new Blob(chunks, {type:recorder.mimeType}))
        : reject(new Error('Не удалось записать видео.'));
      asset.onended = () => {
        if (recorder.state === 'recording') recorder.stop();
      };
      asset.onerror = () => reject(new Error('Не удалось прочитать кадры исходного видео.'));
      timeout = setTimeout(() => reject(new Error('Экспорт занял слишком много времени. Попробуйте уменьшить детализацию.')), 25000);
    });
    document.addEventListener('visibilitychange', checkVisibility);
    let last = -1;
    const draw = () => {
      if (recorder.state !== 'recording') return;
      try {
        if (asset.readyState >= 2 && asset.currentTime - last >= 1/25) {
          paint(canvas, makeLines(asset), false, true);
          last = asset.currentTime;
        }
        drawFrame = requestAnimationFrame(draw);
      } catch (error) {
        rejectRecording(error);
      }
    };
    recorder.start();
    const playing = asset.play().then(draw);
    const [blob] = await Promise.all([complete, playing]);
    return blob;
  } finally {
    clearTimeout(timeout);
    cancelAnimationFrame(drawFrame);
    document.removeEventListener('visibilitychange', checkVisibility);
    if (recorder?.state === 'recording') recorder.stop();
    stream?.getTracks().forEach(track => track.stop());
    asset.pause();
    asset.removeAttribute('src');
    asset.load();
  }
}

byId('video-export').onclick = async () => {
  if (exporting || !isVideo(source)) return;
  if (!mediaType || !HTMLCanvasElement.prototype.captureStream) {
    announce('Этот браузер не поддерживает запись MP4 (H.264). Откройте DOT LAB в актуальной версии Chrome, Edge или Safari.', true);
    return;
  }
  const workspace = document.querySelector('.workspace');
  source.pause();
  exporting = true;
  workspace.inert = true;
  announce('Записываем MP4 без звука. Оставьте вкладку открытой.');
  try {
    const blob = await recordVideo(videoUrl);
    if (!blob.type.startsWith('video/mp4')) {
      throw new Error('Браузер не смог записать MP4.');
    }
    download(blob, 'mp4');
    announce('MP4 готов.');
  } catch (error) {
    announce(error.message || 'Не удалось экспортировать ролик.', true);
  } finally {
    workspace.inert = false;
    exporting = false;
    byId('video-export').focus();
  }
};
