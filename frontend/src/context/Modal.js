import React, { useContext, useRef, useState, useEffect, useMemo } from 'react';
import ReactDOM from 'react-dom';
import { useHistory } from "react-router-dom";

import './Modal.css';

const ModalContext = React.createContext();

export function ModalProvider({ children }) {
  const history = useHistory();

  const modalRef = useRef();
  const [node, setNode] = useState();
  // only one of these is open at a time: opening another closes it
  const [open, setOpen] = useState(null);

  useEffect(() => {
    setNode(modalRef.current);
  }, [])

  // going to another page closes it too (Sign Up from behind a login box)
  useEffect(() => history.listen(() => setOpen(null)), [history]);

  const value = useMemo(() => ({ node, open, setOpen }), [node, open]);

  return (
    <>
      <ModalContext.Provider value={value}>
        {children}
      </ModalContext.Provider>
      <div ref={modalRef} />
    </>
  );
}

/** [open, setOpen] for one modal, sharing the slot with every other. */
export function useModalSlot() {
  const context = useContext(ModalContext);
  const id = useRef({});
  const { open, setOpen } = context || {};
  useEffect(() => () => setOpen?.((now) => (now === id.current ? null : now)), [setOpen]);
  return [
    open === id.current,
    (show) => setOpen((now) => (show ? id.current : now === id.current ? null : now)),
  ];
}

export function Modal({ onClose, children }) {
  const modalNode = useContext(ModalContext)?.node;
  if (!modalNode) return null;

  return ReactDOM.createPortal(
    <div id="modal">
      <div id="modal-background" onClick={onClose} />
      <div id="modal-content">
        {children}
      </div>
    </div>,
    modalNode
  );
}
