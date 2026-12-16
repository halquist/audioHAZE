import './Playlist.css'

import React, { useEffect, useState } from "react"
import { useDispatch, useSelector } from "react-redux"

import PlaylistForm from './PlaylistForm'
import PlaylistOptions from './PlaylistOptions'

import * as playlistActions from '../../store/playlist'

import play from '../../images/play.svg'
import gear_icon from '../../images/gear_icon.svg'

const PlaylistDisplay = ({ startPlaylist }) => {
  const dispatch = useDispatch();
  const playlistArr = useSelector(state => state.playlist.playlistList);
  const playlistGet = useSelector(state => state.playlist.currentPlaylist);
  const userId = useSelector((state) => state.session.user?.id)

  const [showPlaylistId, setShowPlaylistId] = useState('')
  const [loaded, setLoaded] = useState(false)
  const [selectedPlaylist, setSelectedPlaylist] = useState('')
  const [showCreatePlaylist, setShowCreatePlaylist] = useState(false)
  const [showPlaylistOptions, setShowPlaylistOptions] = useState(false)
  const [editPlaylist, setEditPlaylist] = useState(null)
  const [trigger, setTrigger] = useState(false)


  useEffect(() => {
    if(userId) {
      dispatch(playlistActions.getPlaylists(userId)).then(() => setLoaded(true))
    }
  }, [dispatch, userId, trigger])

  const createPlaylist = (e) => {
    e.stopPropagation()
    e.preventDefault()
    setShowCreatePlaylist(true)
  }


  const showPlaylistIdFunc = (e) => {
    e.stopPropagation()
    e.preventDefault()
    setShowCreatePlaylist(false)
    setShowPlaylistOptions(false)
    if (showPlaylistId === '') {
      setShowPlaylistId('showPlaylist')
    } else {
      setShowPlaylistId('')
    }
  }


  if (!loaded) {
    return (
      null
    )
  }

  return (
    <>
    <div className='playlistDisplayContainer' onClick={(e) => showPlaylistIdFunc(e)}>
      <div className='playlistDisplayText'>
        {selectedPlaylist ? selectedPlaylist : 'Playlists'}
        <div className='playlistHighlight'></div>
      </div>
      {showPlaylistId === '' ?
      <img className='playlistPlayIcon' src={play} height='10'></img>:
      <div className='playlistPlayIcon'>x</div>
      }
      {!showCreatePlaylist && !showPlaylistOptions &&
        <div className='playlistMenu' id={showPlaylistId} >
          <div className='playlistMenuItemBlue'
            onClick={(e) => createPlaylist(e)}
          >
            Create New Playlist
          </div>
          {playlistArr.map((playlist) => {
            let idActive = 'playlistMenuItem'
            if (playlist.id === playlistGet?.id) {
              idActive = 'playlistMenuItemActive'
            }
            return (
              <div className={idActive}  key={playlist.id}>
                <div className='playlistMenuText' onClick={async (e) => {
                  e.preventDefault()
                  e.stopPropagation()
                  // console.log('playlist', playlist)
                  if (playlist.playlist.length) {
                    setSelectedPlaylist(playlist.title)
                    startPlaylist(playlist)
                  } else {
                    setSelectedPlaylist('Playlist Empty')
                    const messageTimeout = setTimeout(() => {
                      setSelectedPlaylist(playlist.title)
                      clearTimeout(messageTimeout)
                    }, 2000)
                  }
                  }
                }
                >
                  {playlist.title}
                </div>
                  <img
                  className='playlistGearIcon'
                  src={gear_icon}
                  height='13'
                  onClick={(e) => {
                    e.stopPropagation()
                    e.preventDefault()
                    setEditPlaylist(playlist)
                    setShowPlaylistOptions(true)
                  }}
                  ></img>
              </div>
            )
          })}
        </div>
      }
      {showCreatePlaylist &&
        <div className='playlistMenu' id={showPlaylistId}>
          <PlaylistForm trigger={setTrigger} showTrigger={setShowPlaylistId} reloadTrigger={setShowCreatePlaylist} />
          {/* <PlaylistForm trigger={setShowPlaylistId} /> */}
        </div>
      }
      {showPlaylistOptions &&
        <div className='playlistMenu' id={showPlaylistId}>
           <PlaylistOptions playlist={editPlaylist} showTrigger={setShowPlaylistOptions} reloadTrigger={setTrigger} />
        </div>
      }
    </div>
    <div className='playlistMenuBottom' id={showPlaylistId}></div>
    </>
  )
}

export default PlaylistDisplay
