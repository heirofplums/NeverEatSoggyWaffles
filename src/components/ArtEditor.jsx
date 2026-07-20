import React, { useRef, useEffect, useState } from 'react';
import Modal from './Modal.jsx';
import { IconMinus, IconPlus } from './icons.jsx';
import { tt } from '../i18n.js';

const SIZE = 300;     // preview canvas
const OUT = 600;      // exported square art

/** Simple crop/zoom tool: drag to pan, slider to zoom, exports a square JPEG. */
export default function ArtEditor({ dataUrl, onApply, close }) {
  const canvasRef = useRef(null);
  const imgRef = useRef(null);
  const [zoom, setZoom] = useState(1);
  const [minZoom, setMinZoom] = useState(1);
  const offset = useRef({ x: 0, y: 0 });
  const drag = useRef(null);

  useEffect(() => {
    const img = new Image();
    img.onload = () => {
      imgRef.current = img;
      const mz = SIZE / Math.min(img.width, img.height);
      setMinZoom(mz);
      setZoom(mz);
      offset.current = {
        x: (SIZE - img.width * mz) / 2,
        y: (SIZE - img.height * mz) / 2
      };
      draw(mz);
    };
    img.src = dataUrl;
  }, [dataUrl]); // eslint-disable-line

  const clamp = z => {
    const img = imgRef.current;
    if (!img) return;
    const o = offset.current;
    o.x = Math.min(0, Math.max(SIZE - img.width * z, o.x));
    o.y = Math.min(0, Math.max(SIZE - img.height * z, o.y));
  };

  const draw = z => {
    const img = imgRef.current, cv = canvasRef.current;
    if (!img || !cv) return;
    clamp(z);
    const ctx = cv.getContext('2d');
    ctx.clearRect(0, 0, SIZE, SIZE);
    ctx.drawImage(img, offset.current.x, offset.current.y, img.width * z, img.height * z);
  };

  useEffect(() => { draw(zoom); }, [zoom]); // eslint-disable-line

  const onPointerDown = e => {
    drag.current = { x: e.clientX, y: e.clientY };
    e.target.setPointerCapture(e.pointerId);
  };
  const onPointerMove = e => {
    if (!drag.current) return;
    offset.current.x += e.clientX - drag.current.x;
    offset.current.y += e.clientY - drag.current.y;
    drag.current = { x: e.clientX, y: e.clientY };
    draw(zoom);
  };
  const onPointerUp = () => { drag.current = null; };

  const maxZoom = minZoom * 4;
  const nudgeZoom = direction => {
    const step = Math.max(0.01, minZoom * 0.1);
    setZoom(value => Math.min(maxZoom, Math.max(minZoom, value + direction * step)));
  };

  const apply = () => {
    const img = imgRef.current;
    if (!img) return;
    const out = document.createElement('canvas');
    out.width = OUT; out.height = OUT;
    const ctx = out.getContext('2d');
    const k = OUT / SIZE;
    ctx.drawImage(img, offset.current.x * k, offset.current.y * k,
      img.width * zoom * k, img.height * zoom * k);
    onApply(out.toDataURL('image/jpeg', 0.92));
  };

  return (
    <Modal title={tt('아트워크 자르기', 'Crop Artwork')} close={close} actions={<>
      <button className="btn" onClick={close}>{tt('취소', 'Cancel')}</button>
      <button className="btn primary" onClick={apply}>{tt('적용', 'Apply')}</button>
    </>}>
      <div className="crop-wrap">
        <canvas ref={canvasRef} width={SIZE} height={SIZE} className="crop-canvas"
          onPointerDown={onPointerDown} onPointerMove={onPointerMove}
          onPointerUp={onPointerUp} onPointerCancel={onPointerUp} />
        <label className="crop-zoom-label" htmlFor="crop-zoom-range">Zoom</label>
        <div className="crop-zoom-control">
          <button type="button" className="crop-zoom-step" title="Zoom out" aria-label="Zoom out"
            disabled={zoom <= minZoom + 0.0001} onClick={() => nudgeZoom(-1)}>
            <IconMinus size={15} />
          </button>
          <input id="crop-zoom-range" className="crop-zoom" type="range"
            min={minZoom} max={maxZoom} step="0.01"
            value={zoom} onChange={e => setZoom(parseFloat(e.target.value))} />
          <button type="button" className="crop-zoom-step" title="Zoom in" aria-label="Zoom in"
            disabled={zoom >= maxZoom - 0.0001} onClick={() => nudgeZoom(1)}>
            <IconPlus size={15} />
          </button>
        </div>
        <div className="hint">{tt('이미지를 드래그하여 위치를 조정하세요. 정사각형 영역이 앨범 아트가 됩니다.', 'Drag to position the image. The square area becomes the album art.')}</div>
      </div>
    </Modal>
  );
}
