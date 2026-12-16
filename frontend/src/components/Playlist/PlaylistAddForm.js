import './Playlist.css'

import React, { useState, useEffect } from "react";
import { useDispatch, useSelector } from "react-redux";
import PlaylistForm from './PlaylistForm';

import * as playlistActions from '../../store/playlist'

const PlaylistAddForm = ({ songId, trigger, hideTrigger }) => {
  const dispatch = useDispatch();

  const userId = useSelector((state) => state.session?.user?.id);

  const [errors, setErrors] = useState([]);
  const [playlistArr, setPlaylistArr] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [showCreate, setShowCreate] = useState(false);

  useEffect(() => {
    dispatch(playlistActions.getPlaylists(userId))
      .then((res) => {
        setPlaylistArr(res)
      })
      .then(() => {
        setLoaded(true)
      })
  },[])

  const handleSubmit = async (e) => {
    e.preventDefault()
    setErrors([])
    if (e.target.value === 'create') {
      setShowCreate(true)
    } else {
      const playlistId = parseInt(e.target.value, 10)
      let updatePlaylist = await dispatch(playlistActions.addToPlaylist(userId, playlistId, songId))
        .catch(async (res) => {
          const data = await res.json();
          if (data && data.errors) setErrors(data.errors);
        })
        if (updatePlaylist) {
          hideTrigger(updatePlaylist.title)
        }
    }
  }

  if (!loaded) {
    return (
      null
    )
  }

  return (
    <div className='playlistFormContainer'>
      {!showCreate &&
        <form className='playlistAddToForm' onSubmit={handleSubmit}>
          {errors.length > 0 && <ul>
            {errors.map((error, idx) => <li key={idx}>{error}</li>)}
          </ul>}
              <select
                className='playlistSelect'
                name='playlist'
                type="text"
                value='default'
                onChange={(e) => handleSubmit(e)}
                required
              >
                <option value='default' disabled={true}>Pick Playlist</option>
                <option value='create'>+ Create New Playlist</option>
                {playlistArr.map(playlist => (
                    <option key={playlist.id} value={playlist.id}>
                      {playlist.title}
                    </option>
                ))}
              </select>
        </form>
      }
      {showCreate &&
        <div className='createListBlade'>
          <PlaylistForm trigger={trigger} reloadTrigger={setShowCreate} songId={songId} />
        </div>
      }
    </div>
  )
}

export default PlaylistAddForm
