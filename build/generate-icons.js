const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { app, BrowserWindow, nativeImage } = require('electron');

app.commandLine.appendSwitch('disable-gpu');
app.commandLine.appendSwitch('force-device-scale-factor', '1');

const root = path.resolve(__dirname, '..');
const args = process.argv.slice(2);

function argValue(name) {
  const i = args.indexOf(name);
  return i === -1 ? null : args[i + 1];
}

const squareSource = path.resolve(argValue('--square') || path.join(root, 'src', 'logo-nesw-square.svg'));
const wideSource = path.resolve(argValue('--wide') || path.join(root, 'src', 'logo-nesw-wide.svg'));
const dxfSource = argValue('--dxf') ? path.resolve(argValue('--dxf')) : null;

const targets = {
  srcSquare: path.join(root, 'src', 'logo-nesw-square.svg'),
  srcWide: path.join(root, 'src', 'logo-nesw-wide.svg'),
  buildSquare: path.join(root, 'build', 'logo-nesw-square.svg'),
  iconSvg: path.join(root, 'build', 'icon.svg'),
  iconPng: path.join(root, 'build', 'icon.png'),
  electronIconPng: path.join(root, 'electron', 'icon.png'),
  iconIco: path.join(root, 'build', 'icon.ico')
};

function readSvg(file) {
  const svg = fs.readFileSync(file, 'utf8').trim();
  if (!svg.startsWith('<svg')) throw new Error(`${file} is not an SVG file.`);
  return svg;
}

function copySvg(source, target) {
  if (path.resolve(source) !== path.resolve(target)) fs.copyFileSync(source, target);
}

function formatNumber(value) {
  const rounded = Number(value.toFixed(6));
  return Object.is(rounded, -0) ? '0' : String(rounded);
}

function dxfValue(entity, code) {
  const values = entity.values.get(code);
  if (!values?.length) throw new Error(`DXF ${entity.type} entity is missing group ${code}.`);
  return Number(values[0]);
}

function parseDxfEntities(file) {
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
  const pairs = [];
  for (let i = 0; i + 1 < lines.length; i += 2) {
    pairs.push({ code: Number(lines[i].trim()), value: lines[i + 1].trim() });
  }

  const entities = [];
  let inEntities = false;
  let entity = null;
  for (const pair of pairs) {
    if (pair.code === 2 && pair.value === 'ENTITIES') {
      inEntities = true;
      continue;
    }
    if (!inEntities) continue;
    if (pair.code === 0 && pair.value === 'ENDSEC') break;
    if (pair.code === 0) {
      if (entity) entities.push(entity);
      entity = { type: pair.value, values: new Map() };
      continue;
    }
    if (!entity) continue;
    if (!entity.values.has(pair.code)) entity.values.set(pair.code, []);
    entity.values.get(pair.code).push(pair.value);
  }
  if (entity) entities.push(entity);
  return entities;
}

function pointOnArc(cx, cy, radius, angle) {
  const radians = angle * Math.PI / 180;
  return {
    x: cx + radius * Math.cos(radians),
    y: cy + radius * Math.sin(radians)
  };
}

function dxfSegments(file) {
  return parseDxfEntities(file)
    .filter(entity => entity.type === 'LINE' || entity.type === 'ARC')
    .map(entity => {
      if (entity.type === 'LINE') {
        const start = { x: dxfValue(entity, 10), y: dxfValue(entity, 20) };
        const end = { x: dxfValue(entity, 11), y: dxfValue(entity, 21) };
        return {
          type: 'line',
          start,
          end,
          length: Math.hypot(end.x - start.x, end.y - start.y)
        };
      }

      const cx = dxfValue(entity, 10);
      const cy = dxfValue(entity, 20);
      const radius = dxfValue(entity, 40);
      const startAngle = dxfValue(entity, 50);
      const endAngle = dxfValue(entity, 51);
      const delta = (endAngle - startAngle + 360) % 360;
      return {
        type: 'arc',
        cx,
        cy,
        radius,
        startAngle,
        endAngle,
        delta,
        ccw: true,
        start: pointOnArc(cx, cy, radius, startAngle),
        end: pointOnArc(cx, cy, radius, endAngle),
        length: radius * delta * Math.PI / 180
      };
    })
    // Fusion/AutoCAD can leave tiny construction fragments at joined endpoints.
    .filter(segment => segment.length >= 0.05);
}

function reverseSegment(segment) {
  if (segment.type === 'line') {
    return { ...segment, start: segment.end, end: segment.start };
  }
  return {
    ...segment,
    start: segment.end,
    end: segment.start,
    startAngle: segment.endAngle,
    endAngle: segment.startAngle,
    ccw: !segment.ccw
  };
}

function distance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function buildDxfContours(file) {
  const joinTolerance = 0.12;
  const remaining = dxfSegments(file);
  const contours = [];

  while (remaining.length) {
    const contour = [remaining.shift()];
    const start = contour[0].start;
    let end = contour[0].end;

    while (distance(end, start) > joinTolerance) {
      const index = remaining.findIndex(segment =>
        distance(segment.start, end) <= joinTolerance ||
        distance(segment.end, end) <= joinTolerance
      );
      if (index === -1) throw new Error('DXF logo contains an open outline.');

      let next = remaining.splice(index, 1)[0];
      if (distance(next.end, end) < distance(next.start, end)) next = reverseSegment(next);
      contour.push(next);
      end = next.end;
    }
    contours.push(contour);
  }

  if (contours.length !== 4) {
    throw new Error(`Expected four filled letter outlines in DXF, found ${contours.length}.`);
  }
  return contours;
}

function arcContainsAngle(segment, angle) {
  const travelled = segment.ccw
    ? (angle - segment.startAngle + 360) % 360
    : (segment.startAngle - angle + 360) % 360;
  return travelled <= segment.delta + 0.0001;
}

function contourBounds(contour) {
  const points = contour.flatMap(segment => {
    const candidates = [segment.start, segment.end];
    if (segment.type === 'arc') {
      for (const angle of [0, 90, 180, 270]) {
        if (arcContainsAngle(segment, angle)) {
          candidates.push(pointOnArc(segment.cx, segment.cy, segment.radius, angle));
        }
      }
    }
    return candidates;
  });
  return points.reduce((bounds, point) => ({
    minX: Math.min(bounds.minX, point.x),
    minY: Math.min(bounds.minY, point.y),
    maxX: Math.max(bounds.maxX, point.x),
    maxY: Math.max(bounds.maxY, point.y)
  }), { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity });
}

function contourPath(contour) {
  const first = contour[0].start;
  const commands = [`M ${formatNumber(first.x)} ${formatNumber(first.y)}`];
  for (const segment of contour) {
    if (segment.type === 'line') {
      commands.push(`L ${formatNumber(segment.end.x)} ${formatNumber(segment.end.y)}`);
      continue;
    }
    const largeArc = segment.delta > 180 ? 1 : 0;
    const sweep = segment.ccw ? 1 : 0;
    commands.push(
      `A ${formatNumber(segment.radius)} ${formatNumber(segment.radius)} 0 ${largeArc} ${sweep} ` +
      `${formatNumber(segment.end.x)} ${formatNumber(segment.end.y)}`
    );
  }
  commands.push('Z');
  return commands.join(' ');
}

function svgLetter(letter, x, y, targetWidth, targetHeight) {
  const scaleX = targetWidth / (letter.bounds.maxX - letter.bounds.minX);
  const scaleY = targetHeight / (letter.bounds.maxY - letter.bounds.minY);
  const transform = [
    `translate(${formatNumber(x)} ${formatNumber(y + targetHeight)})`,
    `scale(${formatNumber(scaleX)} ${formatNumber(-scaleY)})`,
    `translate(${formatNumber(-letter.bounds.minX)} ${formatNumber(-letter.bounds.minY)})`
  ].join(' ');
  return `  <g transform="${transform}">\n` +
    `    <path d="${contourPath(letter.contour)}" fill="#dedcd4" stroke="none"/>\n` +
    '  </g>';
}

function svgDocument(viewX, viewY, viewWidth, viewHeight, width, height, letters) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${formatNumber(viewX)} ${formatNumber(viewY)} ${formatNumber(viewWidth)} ${formatNumber(viewHeight)}" width="${formatNumber(width)}" height="${formatNumber(height)}" role="img" aria-label="NESW">\n` +
    `${letters.join('\n')}\n` +
    '</svg>';
}

function buildLogosFromDxf(file) {
  const glyphWidth = 30;
  const glyphHeight = 28;
  const byPosition = buildDxfContours(file)
    .map(contour => ({ contour, bounds: contourBounds(contour) }))
    .sort((a, b) => {
      const ay = (a.bounds.minY + a.bounds.maxY) / 2;
      const by = (b.bounds.minY + b.bounds.maxY) / 2;
      return Math.abs(by - ay) > glyphHeight / 2
        ? by - ay
        : a.bounds.minX - b.bounds.minX;
    });

  const [n, e, s, w] = byPosition;
  const topGap = e.bounds.minX - n.bounds.maxX;
  const bottomGap = w.bounds.minX - s.bounds.maxX;
  const horizontalGap = ((topGap + bottomGap) / 2) * 2;
  const verticalGap = horizontalGap * 1.6;

  const squareContentWidth = glyphWidth * 2 + horizontalGap;
  const squareContentHeight = glyphHeight * 2 + verticalGap;
  const squareSize = Math.max(squareContentWidth, squareContentHeight);
  const squareX = (squareSize - squareContentWidth) / 2;
  const squareY = (squareSize - squareContentHeight) / 2;
  const squareLetters = [
    svgLetter(n, squareX, squareY, glyphWidth, glyphHeight),
    svgLetter(e, squareX + glyphWidth + horizontalGap, squareY, glyphWidth, glyphHeight),
    svgLetter(s, squareX, squareY + glyphHeight + verticalGap, glyphWidth, glyphHeight),
    svgLetter(w, squareX + glyphWidth + horizontalGap, squareY + glyphHeight + verticalGap, glyphWidth, glyphHeight)
  ];

  const appHorizontalGap = horizontalGap * 0.6;
  const appVerticalGap = appHorizontalGap * 1.6;
  const appSquareContentWidth = glyphWidth * 2 + appHorizontalGap;
  const appSquareContentHeight = glyphHeight * 2 + appVerticalGap;
  const appSquareSize = Math.max(appSquareContentWidth, appSquareContentHeight);
  const appSquareX = (appSquareSize - appSquareContentWidth) / 2;
  const appSquareY = (appSquareSize - appSquareContentHeight) / 2;
  const appSquareLetters = [
    svgLetter(n, appSquareX, appSquareY, glyphWidth, glyphHeight),
    svgLetter(e, appSquareX + glyphWidth + appHorizontalGap, appSquareY, glyphWidth, glyphHeight),
    svgLetter(s, appSquareX, appSquareY + glyphHeight + appVerticalGap, glyphWidth, glyphHeight),
    svgLetter(w, appSquareX + glyphWidth + appHorizontalGap, appSquareY + glyphHeight + appVerticalGap, glyphWidth, glyphHeight)
  ];

  const wideStretchX = 1.1;
  const wideGlyphWidth = glyphWidth * wideStretchX;
  const wideGap = horizontalGap * wideStretchX;
  const wideWidth = wideGlyphWidth * 4 + wideGap * 3;
  const wideLetters = [n, e, s, w].map((letter, index) =>
    svgLetter(letter, index * (wideGlyphWidth + wideGap), 0, wideGlyphWidth, glyphHeight)
  );

  const squareArtworkScale = 0.7;
  const squareViewSize = squareSize / squareArtworkScale;
  const squareViewOffset = (squareViewSize - squareSize) / 2;
  const wideArtworkScale = 0.8;
  const widePadding = (glyphHeight / wideArtworkScale - glyphHeight) / 2;
  const wideViewWidth = wideWidth + widePadding * 2;
  const wideViewHeight = glyphHeight + widePadding * 2;
  const wideViewX = -widePadding;
  const wideViewY = -widePadding;

  return {
    square: svgDocument(
      -squareViewOffset,
      -squareViewOffset,
      squareViewSize,
      squareViewSize,
      200,
      200,
      squareLetters
    ),
    appSquare: svgDocument(
      0,
      0,
      appSquareSize,
      appSquareSize,
      200,
      200,
      appSquareLetters
    ),
    wide: svgDocument(
      wideViewX,
      wideViewY,
      wideViewWidth,
      wideViewHeight,
      400,
      400 * wideViewHeight / wideViewWidth,
      wideLetters
    ),
    horizontalGap,
    verticalGap,
    appHorizontalGap,
    appVerticalGap
  };
}

function applySquareLetterSpacing(svg) {
  let letterGroup = 0;
  return svg.replace(/<g transform="translate\(0 (?:0|0\.73|-0\.73)\)">/g, match => {
    letterGroup += 1;
    if (letterGroup <= 2) return '<g transform="translate(0 0.73)">';
    if (letterGroup <= 4) return '<g transform="translate(0 -0.73)">';
    return match;
  });
}

function extractViewBox(svg) {
  const match = svg.match(/\bviewBox="([^"]+)"/i);
  if (!match) throw new Error('Logo SVG is missing a viewBox.');
  return match[1];
}

function extractInnerSvg(svg) {
  return svg
    .replace(/^<svg\b[^>]*>/i, '')
    .replace(/<\/svg>\s*$/i, '')
    .trim();
}

function buildAppIconSvg(squareSvg) {
  const viewBox = extractViewBox(squareSvg);
  const inner = extractInnerSvg(squareSvg);

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024" role="img" aria-label="NESW">
  <rect width="1024" height="1024" rx="128" fill="#fa233b"/>
  <svg x="128" y="128" width="768" height="768" viewBox="${viewBox}" aria-hidden="true">
${inner.split('\n').map(line => `    ${line}`).join('\n')}
  </svg>
</svg>
`;
}

async function renderSvgFile(svgFile, size) {
  const renderHtml = path.join(root, 'build', '.icon-render.html');
  const win = new BrowserWindow({
    width: size,
    height: size,
    show: false,
    useContentSize: true,
    backgroundColor: '#00000000',
    webPreferences: {
      backgroundThrottling: false,
      offscreen: true
    }
  });

  const imageUrl = pathToFileURL(svgFile).href;
  const html = `<!doctype html><meta charset="utf-8"><style>
html,body{margin:0;width:${size}px;height:${size}px;overflow:hidden;background:transparent}
img{display:block;width:${size}px;height:${size}px}
</style><img src="${imageUrl}" alt="">`;

  fs.writeFileSync(renderHtml, html);
  await win.loadURL(pathToFileURL(renderHtml).href);
  await win.webContents.executeJavaScript(`
    new Promise(resolve => {
      const img = document.images[0];
      const done = () => requestAnimationFrame(() => requestAnimationFrame(resolve));
      if (img.complete) done();
      else img.addEventListener('load', done, { once: true });
    })
  `);

  const image = await win.capturePage({ x: 0, y: 0, width: size, height: size });
  win.destroy();

  return image.resize({ width: size, height: size }).toPNG();
}

function makeIco(entries) {
  const headerSize = 6 + entries.length * 16;
  const header = Buffer.alloc(headerSize);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(entries.length, 4);

  let offset = headerSize;
  entries.forEach(({ size, png }, i) => {
    const p = 6 + i * 16;
    header[p] = size >= 256 ? 0 : size;
    header[p + 1] = size >= 256 ? 0 : size;
    header[p + 2] = 0;
    header[p + 3] = 0;
    header.writeUInt16LE(1, p + 4);
    header.writeUInt16LE(32, p + 6);
    header.writeUInt32LE(png.length, p + 8);
    header.writeUInt32LE(offset, p + 12);
    offset += png.length;
  });

  return Buffer.concat([header, ...entries.map(entry => entry.png)]);
}

async function main() {
  fs.mkdirSync(path.dirname(targets.iconSvg), { recursive: true });
  fs.mkdirSync(path.dirname(targets.electronIconPng), { recursive: true });

  let appSquareSvg;
  if (dxfSource) {
    const logos = buildLogosFromDxf(dxfSource);
    fs.writeFileSync(targets.srcSquare, `${logos.square}\n`);
    fs.writeFileSync(targets.buildSquare, `${logos.appSquare}\n`);
    fs.writeFileSync(targets.srcWide, `${logos.wide}\n`);
    appSquareSvg = logos.appSquare;
    console.log(
      `Logo spacing: horizontal ${formatNumber(logos.horizontalGap)}, ` +
      `vertical ${formatNumber(logos.verticalGap)}; ` +
      `app icon horizontal ${formatNumber(logos.appHorizontalGap)}, ` +
      `vertical ${formatNumber(logos.appVerticalGap)}`
    );
  } else {
    const spacedSquareSvg = applySquareLetterSpacing(readSvg(squareSource));
    fs.writeFileSync(targets.srcSquare, `${spacedSquareSvg}\n`);
    if (path.resolve(squareSource) !== path.resolve(targets.srcSquare) || !fs.existsSync(targets.buildSquare)) {
      fs.writeFileSync(targets.buildSquare, `${spacedSquareSvg}\n`);
    }
    copySvg(wideSource, targets.srcWide);
    appSquareSvg = readSvg(targets.buildSquare);
  }

  const appIconSvg = buildAppIconSvg(appSquareSvg);
  fs.writeFileSync(targets.iconSvg, appIconSvg);

  const iconPng = await renderSvgFile(targets.iconSvg, 1024);
  fs.writeFileSync(targets.iconPng, iconPng);
  fs.writeFileSync(targets.electronIconPng, iconPng);

  const icoSizes = [256, 128, 64, 48, 32, 16];
  const baseIcon = nativeImage.createFromBuffer(iconPng);
  const icoEntries = [];
  for (const size of icoSizes) {
    icoEntries.push({
      size,
      png: baseIcon.resize({ width: size, height: size, quality: 'best' }).toPNG()
    });
  }
  fs.writeFileSync(targets.iconIco, makeIco(icoEntries));
  fs.rmSync(path.join(root, 'build', '.icon-render.html'), { force: true });

  console.log('Regenerated NESW icon assets:');
  Object.values(targets).forEach(file => console.log(`- ${path.relative(root, file)}`));
}

app.whenReady()
  .then(main)
  .then(() => app.quit())
  .catch(error => {
    console.error(error);
    app.exit(1);
  });
