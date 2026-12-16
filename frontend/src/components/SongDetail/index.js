import { useEffect, useState } from 'react';
import { useSelector, useDispatch } from 'react-redux';
import { useParams, useHistory } from 'react-router-dom';

import PlayButton from '../PlayButton';
import EditSongForm from '../EditSongForm';
import DeleteSong from '../EditSongForm/DeleteSong';
import CommentForm from '../CommentForm';
import LoginFormModalButton from '../LoginFormModal';
import CommentDisplay from '../CommentDisplay';
import HeartForm from '../HeartForm';
import PlaylistContainer from '../Playlist';

import { getComments } from "../../store/comment";
import { getOneSong, getSongs } from '../../store/song';
import { PlaylistPlus } from '../Playlist';


import './SongDetail.css';
import SongModal from './SongModal';
import { editionOf } from '../SongBlade/edition';
import { artUrl } from '../../art';

const MESSAGES = {
  loading: 'Opening pack...',
  missing: 'This song is no longer here',
  failed: 'This song could not be opened. Please try again later.',
};

const SongDetail = ({ closeTo, isLoaded, setUploading, uploading, display, setType }) => {
  const history = useHistory();
  const sessionUser = useSelector(state => state.session.user);
  const dispatch = useDispatch();
  const { songId } = useParams();
  const song = useSelector(state => state.song[songId]);
  const allSongs = useSelector(state => state.song);
  const [status, setStatus] = useState('loading');
  const [showEditForm, setShowEditForm] = useState(false);
  const [showDeleteForm, setShowDeleteForm] = useState(false);

  let sessionUserId = null;
  if (sessionUser) {
    sessionUserId = sessionUser.id
  }


  useEffect(() => {
    dispatch(getSongs()) // one of them shows inside the wrapper
    dispatch(getOneSong(songId))
      .then(async (found) => {
        if (found) await dispatch(getComments(songId));
        setStatus(found ? 'ready' : 'missing');
      })
      .catch(() => setStatus('failed'));
  }, [dispatch, songId]);

  const edition = editionOf(Number(songId));
  // art of the card showing inside the wrapper
  const others = Object.values(allSongs).filter(s => s?.imageUrl && s.id !== Number(songId));
  const insideSong = others[Number(songId) % (others.length || 1)];
  const inside = insideSong && artUrl(insideSong.id, insideSong.imageUrl, 520);
  const close = () => history.push(closeTo);
  const ready = song && status === 'ready';

  return (
    <SongModal edition={edition} inside={inside} onClose={close}>
      {!ready && <div className='cardLoading'>{MESSAGES[status] || MESSAGES.loading}</div>}
      {ready &&
      <article className={`songCard edition${edition}`}>
        <header className='cardHead'>
          {isLoaded &&
          <>
            <h2 id='songTitle' data-foil='text' data-foil-layer='modal-front'>{song.title}</h2>
            {song.User &&
              <div id='songArtist'>{song.User.username}</div>
            }
          </>
          }
        </header>

        <div className='cardArt' role='img' aria-label={`Artwork for ${song.title}`}
          data-foil='fill overlay' data-amount='0.64' data-foil-layer='modal-front'
          style={{ backgroundImage: `url("${artUrl(song.id, song.imageUrl, 800)}")` }} />

        <div className='cardActions'>
          <PlayButton target={song.id} layer='modal-back'/>
          <div className='heartContainerPush'>
            <PlaylistPlus songId={song.id} />
            <div className='heartContainerFront'>
              <HeartForm target={song} sessionUserId={sessionUserId}/>
            </div>
          </div>
        </div>

        { sessionUserId === song.userId &&
        <>
          <div id='editDeleteDiv'>
            <button onClick={() => {
              setShowEditForm(!showEditForm)
              setShowDeleteForm(false)
              }} id='editSongButton'>Edit Song</button>

            <button onClick={() => {
              setShowDeleteForm(!showDeleteForm)
              setShowEditForm(false)
              }} id='deleteSongButton'>Delete Song</button>
          </div>
          {showEditForm &&
          <EditSongForm currentSong={song} trigger={setShowEditForm} setUploading={setUploading} uploading={uploading} display={display} setType={setType} />
          }
          {showDeleteForm &&
          <DeleteSong currentSong={song} trigger={setShowDeleteForm}/>
          }
        </>
        }

        {sessionUser ?
        <CommentForm currentSong={song}/> :
        <LoginFormModalButton displayText='Leave Comment' warning='Please Log In to Leave a Comment' passId='commentLoginButton'/>
        }

        <CommentDisplay />
      </article>
      }
    </SongModal>
  )
}

export default SongDetail;
