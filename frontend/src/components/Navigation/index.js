import React, { useEffect, useRef, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { useSelector } from 'react-redux';
import ProfileButton from './ProfileButton';
import LoginFormModalButton from '../LoginFormModal';
import Icon from '../Icon/Icon';
import PyramidLogo from '../Icon/PyramidLogo';
import './Navigation.css';

// the buttons are plates of the packs' foil (drawn into a canvas inside each one)
export const PLATE = { 'data-foil': 'fill', 'data-foil-layer': 'back' };

function Navigation({ isLoaded }){
  const sessionUser = useSelector(state => state.session.user);

  // on phones the buttons live in a dropdown behind the hamburger
  const [open, setOpen] = useState(false);
  const barRef = useRef(null);
  const { pathname } = useLocation();

  useEffect(() => setOpen(false), [pathname]);

  useEffect(() => {
    if (!open) return;
    const outside = (e) => { if (!barRef.current.contains(e.target)) setOpen(false); };
    const escape = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  // anything that goes somewhere or opens something closes the menu; the account button only expands
  const picked = (e) => {
    const hit = e.target.closest('a, button');
    if (hit && hit.id !== 'profileButton') setOpen(false);
  };

  let sessionLinks;
  if (sessionUser) {
    sessionLinks = (
      <ProfileButton user={sessionUser} />
    );
  } else {
    sessionLinks = (
      <>
        <LoginFormModalButton displayText='Log In' plate />
        <NavLink to="/signup" className='homeText' {...PLATE}>Sign Up</NavLink>
      </>
    );
  }

  return (
    <div className='navBar' ref={barRef}>
      <div className='navFoilLine' data-foil='fill' />
      <NavLink exact to="/" className='iconLink'>
        <Icon />
      </NavLink>
      <button
        type='button'
        className='menuToggle'
        aria-label='Menu'
        aria-controls='navMenu'
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {/* the three bars are one foil drawing; a new element for each, so it is traced again */}
        <span className='burger' key={open ? 'cross' : 'bars'} data-foil='svg' data-foil-layer='back'>
          {open ? (
            <svg viewBox='0 0 26 20' width='26' height='20'>
              <rect x='1' y='8.3' width='24' height='3.4' rx='1.7' transform='rotate(35 13 10)' />
              <rect x='1' y='8.3' width='24' height='3.4' rx='1.7' transform='rotate(-35 13 10)' />
            </svg>
          ) : (
            <svg viewBox='0 0 26 20' width='26' height='20'>
              <rect x='0' y='1' width='26' height='3.4' rx='1.7' />
              <rect x='0' y='8.3' width='26' height='3.4' rx='1.7' />
              <rect x='0' y='15.6' width='26' height='3.4' rx='1.7' />
            </svg>
          )}
        </span>
      </button>
      <div id='navMenu' className={open ? 'navButtons open' : 'navButtons'} onClick={picked}>
        <NavLink exact to="/" className='homeText' {...PLATE}>Home</NavLink>
        {
          sessionUser ? <NavLink exact to="/newSong" className='homeText' {...PLATE}>Upload</NavLink> :
          <LoginFormModalButton displayText='Upload' warning='Please Log In to Upload a Song' plate />
        }
        <NavLink exact to="/pyramid" className='homeText pyramidLink' aria-label='Pyramid' {...PLATE}><PyramidLogo /></NavLink>
        {isLoaded && sessionLinks}
      </div>
    </div>
  );
}

export default Navigation;
