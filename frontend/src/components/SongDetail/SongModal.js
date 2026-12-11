import { useEffect, useRef } from 'react';
import { createStage } from '../../foil/FoilStage';

// the colour printed on each edition's pack, as on the front page
const INKS = ['#07060b', '#081440', '#3b0716', '#032a22', '#26084a'];

/** A ripped-open pack filling the view, with whatever came out of it on top. */
const SongModal = ({ edition, inside, onClose, children }) => {
  const rootRef = useRef(null);
  const backRef = useRef(null);
  const frontRef = useRef(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    // fresh canvases each mount: a released WebGL context cannot be reused
    const canvas = (holder, className) => {
      const el = document.createElement('canvas');
      el.className = className;
      el.setAttribute('aria-hidden', 'true');
      holder.current.replaceChildren(el);
      return el;
    };
    const stops = [];
    try {
      const host = rootRef.current;
      stops.push(createStage(canvas(backRef, 'songCanvas'), {
        back: true, host, readyClass: 'foil-modal-back-ready', temporary: true,
        selector: '[data-foil-layer="modal-back"]',
      }));
      stops.push(createStage(canvas(frontRef, 'songCanvas songCanvasFront'), {
        back: false, host, readyClass: 'foil-modal-ready', temporary: true,
        selector: '[data-foil-layer="modal-front"]',
        hidden: () => document.getElementById('modal'), // a log in box on top
      }));
    } catch (error) {
      console.warn('Foil disabled:', error);
    }
    return () => stops.forEach((stop) => stop());
  }, []);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape' && !document.getElementById('modal')) closeRef.current();
    };
    const scroll = document.body.style.overflowY;
    const focused = document.activeElement;
    document.body.style.overflowY = 'hidden';
    window.addEventListener('keydown', onKey);
    rootRef.current.focus();
    return () => {
      document.body.style.overflowY = scroll;
      window.removeEventListener('keydown', onKey);
      focused?.focus?.({ preventScroll: true });
    };
  }, []);

  const outside = (e) => { if (e.target === e.currentTarget) onClose(); };

  return (
    <div id='songModal' ref={rootRef} role='dialog' aria-modal='true' aria-label='Song' tabIndex={-1}>
      <div className='songBackdrop' />
      {/* the rest of the cards, still in the wrapper */}
      <div className='tornCards' aria-hidden='true'>
        <i className='edition1' />
        <i className='edition4' />
        <i className='edition3' style={inside && { '--art': `url("${inside}")` }} />
      </div>
      <div ref={backRef} className='songCanvasHolder' />
      <div className='tornPack' data-foil='pack' data-torn='body' data-pack={edition} data-ink={INKS[edition]} data-foil-layer='modal-back' />
      {/* the peeled panel lies over the pack: its reverse is plain film */}
      <div className='tornPack tornFlap' data-foil='pack' data-torn='flap' data-finish='film' data-film='140'
        data-pack={edition} data-foil-layer='modal-back' />
      <div className='cardScroll' onClick={outside}>
        <div className='cardHolder' onClick={outside}>{children}</div>
      </div>
      <div ref={frontRef} className='songCanvasHolder' />
      <button type='button' className='songClose' onClick={onClose} aria-label='Close'>&times;</button>
    </div>
  );
};

export default SongModal;
