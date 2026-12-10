import React, { useEffect, useRef, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { useSelector } from 'react-redux';
import ProfileButton from './ProfileButton';
import LoginFormModalButton from '../LoginFormModal';
import Icon from '../Icon/Icon';
import PyramidLogo from '../Icon/PyramidLogo';
import './Navigation.css';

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
        <LoginFormModalButton displayText='Log In'/>
        <NavLink to="/signup" className='homeText'>Sign Up</NavLink>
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
        <span /><span /><span />
      </button>
      <div id='navMenu' className={open ? 'navButtons open' : 'navButtons'} onClick={picked}>
        <NavLink exact to="/" className='homeText'>Home</NavLink>
        {
          sessionUser ? <NavLink exact to="/newSong" className='homeText'>Upload</NavLink> :
          <LoginFormModalButton displayText='Upload' warning='Please Log In to Upload a Song' />
        }
        <NavLink exact to="/pyramid" className='homeText pyramidLink' aria-label='Pyramid'><PyramidLogo /></NavLink>
        {isLoaded && sessionLinks}
      </div>
    </div>
  );
}

export default Navigation;
