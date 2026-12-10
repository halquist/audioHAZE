import { NavLink, Route, useParams } from 'react-router-dom';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useSelector, useDispatch } from 'react-redux';
import { getSongs } from '../../store/song';

import PlayButton from '../PlayButton';
import HeartForm from '../HeartForm';
import { PlaylistPlus } from '../Playlist';

import './SongBlade.css';
import { editionOf } from './edition';
import { labelClip } from '../../foil/pack';

const SongBlade = ({song, sessionUserId, trigger}) => {
  // console.log('songblade pass', songPass)
  // const song = useSelector(state => state.song[songPass.id]);
  // const songs = useSelector(state => state.song);
  const [image, setImage] = useState(song.imageUrl)
  // const [songUrl, setSongUrl] = useState(song.url)
  // const [hearted, setHearted] = useState(false);


  const dispatch = useDispatch();

  // the play button turns to foil under the pointer
  const [hovered, setHovered] = useState(false);
  // which collector's edition this song's pack belongs to (stable per song)
  const edition = editionOf(song.id);

  // the print is clipped to the pack's bowed sides, at whatever size the pack is
  const bladeRef = useRef(null);
  const [clip, setClip] = useState();
  // artwork is fetched only as its pack comes near: there are dozens of large files
  const [near, setNear] = useState(false);
  useEffect(() => {
    const watch = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        setNear(true);
        watch.disconnect();
      }
    }, { rootMargin: '300px' });
    watch.observe(bladeRef.current);
    return () => watch.disconnect();
  }, []);
  useLayoutEffect(() => {
    const el = bladeRef.current;
    // the clip's shape leaves 28px of seal at each end of the height it is given
    const fit = () => setClip(labelClip(el.offsetWidth, el.offsetHeight - 28));
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  // converts google drive links to work for direct access
  // let imageLink = '';
  // if (song && song.imageUrl.startsWith('https://drive.google.com')) {
  //   imageLink = 'https://drive.google.com/uc?export=download&id=' + song.imageUrl.split('/')[5];
  // }


  return (
    <div ref={bladeRef} className={`songBlade edition${edition}`} data-pack={edition} data-foil='pack' data-foil-layer='back'>
      <div className='bladeContent' style={{ clipPath: clip }}>
        <div className='imagePlay'
          onMouseEnter={() => setHovered(true)}
          onMouseLeave={() => setHovered(false)}
          style={{
          backgroundImage: near ? `url(${image})` : undefined,
          backgroundPosition: 'center',
          backgroundSize: 'cover',
          backgroundRepeat: 'no-repeat'
        }}>
          {/* <div className='spacerDiv'></div> */}
          <div className='mainPlayButtonDiv'>
            <PlayButton target={song.id} foil={hovered}/>
          </div>
            <div className='heartContainerPush'>
              <PlaylistPlus songId={song.id} />
              <div className='heartContainerFront'>
                <HeartForm target={song} sessionUserId={sessionUserId} trigger={trigger} />
              </div>
            </div>
        </div>
        <NavLink to={`/songs/${song.id}`} className='packTitle'>
          <div className="primary-text" data-foil="text">{song.title}</div>
          <div className="secondary-text" data-foil="text">{song.User.username}</div>
        </NavLink>
      </div>
  </div>
  )
}

export default SongBlade;
