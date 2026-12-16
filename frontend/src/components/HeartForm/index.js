import React, { useRef } from "react";
import { useDispatch, useSelector } from 'react-redux';
import { createHeart, deleteHeart } from '../../store/heart';
import { update } from '../../store/song';
import { showFailure } from '../../uploadLimits';
import HeartIcon from "./HeartIcon";

import './HeartForm.css'

const HeartForm = ({ target, sessionUserId }) => {
  const dispatch = useDispatch();
  const sessionUser = useSelector((state) => state.session.user);
  const busy = useRef(false); // one click at a time
  const mine = target.Hearts.find((heart) => heart.userId === sessionUserId);

  const handleClick = async (e) => {
    e.preventDefault();
    if (!sessionUser || busy.current) return;
    busy.current = true;
    try {
      const { findSong } = await dispatch(mine ?
        deleteHeart({ id: mine.id }) :
        createHeart({ userId: sessionUserId, songId: target }));
      dispatch(update(findSong)); // everywhere the song is shown
    } catch (failure) {
      await showFailure(failure, 'Your like');
    } finally {
      busy.current = false;
    }
  };

  return (
    <>
      <div>{target.Hearts.length}</div>
      <button onClick={handleClick} className='heartButton'><HeartIcon classPass={mine ? 'hearted' : 'notHearted'}/></button>
    </>
  )
}

export default HeartForm;
