import { useState, useEffect, useMemo, useRef } from 'react';
import { useSelector, useDispatch } from 'react-redux';
import SongBladeChannel from '../SongBladeChannel';
import { getSongs } from '../../store/song';

import './FrontPage.css';

const ROW = 6; // songs in each row

const FrontPage = ({isLoaded}) => {
  const dispatch = useDispatch();
  const sessionUser = useSelector(state => state.session.user);
  const songList = useSelector(state => state.song.songList); // newest first
  const [hearted, setHearted] = useState(false);
  const sessionUserId = sessionUser ? sessionUser.id : null;

  useEffect(() => {
    dispatch(getSongs());
  }, [dispatch, hearted]);

  // The rows come straight from the store, so an upload, edit or deletion shows at once.
  const latest = songList.slice(0, ROW);
  const oldest = songList.slice(-ROW);
  const popular = useMemo(() => (
    [...songList].sort((songA, songB) => songB.Hearts.length - songA.Hearts.length).slice(0, ROW)
  ), [songList]);

  // A random few, different on each visit. Each song keeps the number it drew, so
  // the picks hold still; one that arrives later goes to the back.
  const draws = useRef(new Map());
  const picks = useMemo(() => {
    const first = draws.current.size === 0;
    songList.forEach(({ id }) => {
      if (!draws.current.has(id)) draws.current.set(id, first ? Math.random() : 1);
    });
    return [...songList].sort((songA, songB) => draws.current.get(songA.id) - draws.current.get(songB.id)).slice(0, ROW);
  }, [songList]);

  const row = { isLoaded, sessionUserId, trigger: setHearted };
  return (
    <div className='mainFrontPageContent'>
      <SongBladeChannel title='Popular Tracks' themeList={popular} {...row} />
      <SongBladeChannel title='Latest Uploads' themeList={latest} {...row} />
      <SongBladeChannel title='Picks For You' themeList={picks} {...row} />
      <SongBladeChannel title='Deep Tracks' themeList={oldest} {...row} />
    </div>
  );
}

export default FrontPage;
