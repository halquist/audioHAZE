import React, { useRef, useState } from 'react';
import { useSelector, useDispatch } from 'react-redux';
import { NavLink } from 'react-router-dom';
import { selectCurrentSong } from '../../store/song';
import { selectCurrentPlaylist } from '../../store/playlist';

import AudioPlayer from 'react-h5-audio-player';
import 'react-h5-audio-player/lib/styles.css';
import './RadioPlayer.css';
import { PlaylistDisplay } from '../Playlist';

const RadioPlayer = () => {
  const dispatch = useDispatch();
  const song = useSelector(state => state.song.currentSong);
  const sessionUser = useSelector(state => state.session.user);
  const queue = useSelector(state => state.playlist.currentPlaylist.playlist) || [];
  const place = useRef(0); // where in the playlist we are
  const player = useRef(null);
  const messageTimeout = useRef(0);
  const [message, setMessage] = useState('');

  const say = (text) => {
    setMessage(text);
    clearTimeout(messageTimeout.current);
    messageTimeout.current = setTimeout(() => setMessage(''), 2000);
  };

  // Plays the song at `from`, going round the playlist by `step` past any that
  // can no longer be played.
  const play = async (songs, from, step) => {
    for (let tries = 0; tries < songs.length; tries += 1) {
      const at = (((from + step * tries) % songs.length) + songs.length) % songs.length;
      place.current = at;
      if (await dispatch(selectCurrentSong(songs[at]))) {
        if (songs[at] === song?.id) { // already loaded, so it has to be told to start again
          const audio = player.current.audio.current;
          audio.currentTime = 0;
          audio.play().catch(() => {});
        }
        return;
      }
      if (place.current !== at) return; // another song was asked for meanwhile
    }
    say('No Songs Could Be Played');
  };

  const startPlaylist = (playlist) => {
    dispatch(selectCurrentPlaylist(playlist));
    return play(playlist.playlist, 0, 1);
  };

  const skip = (step) => {
    if (!queue.length) return say('No Playlist Playing');
    if (queue.length < 2) return say('Only One Song In Playlist');
    return play(queue, place.current + step, step);
  };

  return (
      <div id='audioPlayerWrapper'>
        {sessionUser && <PlaylistDisplay startPlaylist={startPlaylist} />}
        <div className='songDetails'>
          {song ?
            <NavLink exact to={`/songs/${song.id}`} className='songTitle truncate'>{song.title}</NavLink> :
            <div className='songTitle'>audioHAZE</div>
          }
          <div className='songArtist truncate'>{message || (song ? song.User?.username : 'radio')}</div>
        </div>
      <AudioPlayer
        ref={player}
        autoPlay
        src={song?.url}
        onEnded={() => { if (queue.length) skip(1); }}
        showSkipControls={true}
        onClickPrevious={() => skip(-1)}
        onClickNext={() => skip(1)}
      />
      </div>
  )
}

export default RadioPlayer;
