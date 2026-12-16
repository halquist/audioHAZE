import './Playlist.css'

import React, { useEffect, useState } from "react"
import { useDispatch, useSelector } from "react-redux"
import { NavLink } from 'react-router-dom';


import * as playlistActions from '../../store/playlist'

const PlaylistOptions = ({ playlist: opened, showTrigger, reloadTrigger }) => {
  const dispatch = useDispatch();
  // as it is now, rather than when the menu was opened
  const playlist = useSelector(state => state.playlist.playlistList.find(({ id }) => id === opened.id)) || opened;

  const [songArr, setSongArr] = useState(null)
  const [removing, setRemoving] = useState(null)
  const [showDelete, setShowDelete] = useState(false)

  useEffect(() => {
    let current = true
    dispatch(playlistActions.getPlaylistSongs(playlist))
      .catch(() => [])
      .then((songs) => {
        if (!current) return
        setSongArr(songs)
        setRemoving(null)
      })
    return () => { current = false }
  }, [dispatch, playlist.playlist])

  const removeSong = async (songId, key) => {
    setRemoving(key)
    try {
      await dispatch(playlistActions.removeFromPlaylist(playlist.id, songId))
    } catch {
      setRemoving(null)
      reloadTrigger((prev) => !prev) // it may have changed elsewhere
    }
  }

  const deletePlaylist = async () => {
    await dispatch(playlistActions.removePlaylist(playlist))
    .then((ret) => {
      if (ret.message === 'Success') {
        setShowDelete(false)
        showTrigger(false)
        reloadTrigger((prev) => !prev)
      }
    })
  }

  const deleteMenu = () => {
    if (showDelete) {
      return (
        <>
          <div className='deleteButton2'>
            confirm delete:
          </div>
          <div className='backButton'
          onClick={(e) => {
            e.preventDefault()
            e.stopPropagation()
            deletePlaylist()
          }}
          >
            yes
          </div>
          <div className='noButton'
          onClick={(e) => {
            e.preventDefault()
            e.stopPropagation()
            setShowDelete(false)
          }}
          >
            no
          </div>
        </>
      )
    } else {
      return (
        <>
          <div
          className='deleteButton'
          onClick={(e) => {
            e.preventDefault()
            e.stopPropagation()
            setShowDelete(true)
          }}
          >
            Delete Playlist
          </div>
          <div
          className='backButton'
          onClick={(e) => {
            e.preventDefault()
            e.stopPropagation()
            showTrigger(false)
          }}
          >
            Back
          </div>
        </>
      )
    }
  }



  const songArrFunc = () => {
    if (!songArr.length) {
      return (
        <div className='editPlaylistTitle' >
          Playlist is Empty
        </div>
      )
    }
    return songArr.map((song, i) => {
      const key = `${song.id}.${i}`
      return (
        <div className='playlistMenuItem' key={key}>
          {removing === key ?
            <div className='playlistMenuText'>deleting...</div> :
            <>
              <NavLink exact to={`/songs/${song.id}`} className='playlistMenuText' >{i + 1}. {song.title}</NavLink>
              <div className='xRemove' onClick={() => !removing && removeSong(song.id, key)}>
                x
              </div>
            </>
          }
        </div>
      )
    })
  }

  if (!songArr) {
    return (
      <div className='loadingText'>Loading...</div>
    )
  }

  return (
    <div className='editPlaylistContainer'
    onClick={(e) => {
      e.preventDefault()
      e.stopPropagation()
    }}
    >
      {/* <div className='editTopBar'> */}
        <div className='editPlaylistTitle'>
          Editing {playlist.title}
        </div>
        {/* <div className='refreshButton'
          onClick={(e) => {
            e.preventDefault()
            e.stopPropagation()
            refresh()
          }}
        >
          R
        </div> */}
      {/* </div> */}
    <div className='topBarEdit'>
      {deleteMenu()}

    </div>
      {songArrFunc()}
    </div>
  )
}

export default PlaylistOptions
