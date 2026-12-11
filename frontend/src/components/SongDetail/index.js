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

const SongDetail = ({ closeTo, isLoaded, setUploading, uploading, display, setType }) => {
  const history = useHistory();
  const sessionUser = useSelector(state => state.session.user);
  const dispatch = useDispatch();
  const { songId } = useParams();
  const song = useSelector(state => state.song[songId]);
  const allSongs = useSelector(state => state.song);
  // const hearts = song.Hearts;
  // const heartsList = hearts.heartList;

  const [currentSong, setCurrentSong] = useState(song);
  const [hearted, setHearted] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [showEditForm, setShowEditForm] = useState(false);
  const [showDeleteForm, setShowDeleteForm] = useState(false);
  const [rerender, setRerender] = useState(false);
  const [image, setImage] = useState(song?.imageUrl)

  const [trigger, setTrigger] = useState(false);



  let sessionUserId = null;
  if (sessionUser) {
    sessionUserId = sessionUser.id
  }


  useEffect(()=> {
    dispatch(getSongs())
    dispatch(getOneSong(songId))
      .then((ret) => {
        setCurrentSong(ret)
        setImage(ret.imageUrl)
      })
      .then(() => {
        dispatch(getComments(songId));
      })
      .then(() => {
        setLoaded(true)
      })
    }, []);

  useEffect(()=> {
    dispatch(getOneSong(songId))
      .then((ret) => {
        setCurrentSong(ret)
        setImage(ret.imageUrl)
      })
      .then(() => {
        dispatch(getComments(songId));
      })
      .then(() => {
        setLoaded(true)
      })
    }, [dispatch, songId, hearted, rerender]);

    useEffect(() => {

    },[currentSong])

    useEffect(() => {
      dispatch(getOneSong(songId))
      .then((ret) => {
        setCurrentSong(ret)
        setImage(ret.imageUrl)
      })
      .then(() => {
        setLoaded(true)
      })
    }, [hearted])


    // for (let i = 0; i < heartsList.length; i++) {
    //   if (heartsList[i].userId === sessionUserId) {
    //     hearted = true;
    //     thisHeart = heartsList[i]
    //     break;
    //   }
    //   hearted = false;
    // }

  const edition = editionOf(Number(songId));
  // art of the card showing inside the wrapper
  const others = Object.values(allSongs).filter(s => s?.imageUrl && s.id !== Number(songId));
  const insideSong = others[Number(songId) % (others.length || 1)];
  const inside = insideSong && artUrl(insideSong.id, insideSong.imageUrl, 520);
  const close = () => history.push(closeTo);
  const ready = currentSong && loaded;

  return (
    <SongModal edition={edition} inside={inside} onClose={close}>
      {!ready && <div className='cardLoading'>Opening pack...</div>}
      {ready &&
      <article className={`songCard edition${edition}`}>
        <header className='cardHead'>
          {isLoaded &&
          <>
            <h2 id='songTitle' data-foil='text' data-foil-layer='modal-front'>{currentSong.title}</h2>
            {currentSong.User &&
              <div id='songArtist'>{currentSong.User.username}</div>
            }
          </>
          }
        </header>

        <div className='cardArt' role='img' aria-label={`Artwork for ${currentSong.title}`}
          data-foil='fill overlay' data-amount='0.64' data-foil-layer='modal-front'
          style={{ backgroundImage: `url("${artUrl(currentSong.id, image, 800)}")` }} />

        <div className='cardActions'>
          <PlayButton target={currentSong.id} layer='modal-back'/>
          <div className='heartContainerPush'>
            <PlaylistPlus songId={currentSong.id} />
            <div className='heartContainerFront'>
              <HeartForm target={currentSong} sessionUserId={sessionUserId} trigger={setHearted}/>
            </div>
          </div>
        </div>

        { sessionUserId === currentSong.userId &&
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
          <EditSongForm currentSong={currentSong} trigger={setShowEditForm} rerender={setRerender} setUploading={setUploading} uploading={uploading} display={display} setType={setType} />
          }
          {showDeleteForm &&
          <DeleteSong currentSong={currentSong} trigger={setShowDeleteForm}/>
          }
        </>
        }

        {sessionUser ?
        <CommentForm currentSong={currentSong}/> :
        <LoginFormModalButton displayText='Leave Comment' warning='Please Log In to Leave a Comment' passId='commentLoginButton'/>
        }

        <CommentDisplay />
      </article>
      }
    </SongModal>
  )
}

export default SongDetail;
