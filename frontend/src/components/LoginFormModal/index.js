import React from 'react';
import { Modal, useModalSlot } from '../../context/Modal';
import LoginForm from './LoginForm';

function LoginFormModalButton({ displayText, warning, passId, plate }) {
  const [showModal, setShowModal] = useModalSlot();

  return (
    <>
      <button onClick={() => setShowModal(true)} className='homeText' id={passId || 'none'}
        {...(plate ? { 'data-foil': 'fill', 'data-foil-layer': 'back' } : {})}>{displayText}</button>
      {showModal && (
        <Modal onClose={() => setShowModal(false)}>
          <LoginForm warning={warning} />
        </Modal>
      )}
    </>
  );
};

export default LoginFormModalButton;
