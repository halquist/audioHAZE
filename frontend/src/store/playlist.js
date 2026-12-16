import { csrfFetch } from './csrf';
import { needSongs } from './song';

const LOAD = 'playlist/LOAD'
const ADD = 'playlist/ADD'
const REMOVE = 'playlist/REMOVE'
const ADD_SONG = 'playlist/ADDSONG'
const SET_CURRENT = 'playlist/SET_CURRENT'
const REMOVE_SONG = 'playlist/REMOVE_SONG'
const SONG_DELETED = 'song/REMOVE' // from the song store

const load = (playlists) => {
  return {
    type: LOAD,
    playlists
  }
}

const add = (playlist) => {
  return {
    type: ADD,
    playlist
  }
}

const remove = (playlist) => {
  return {
    type: REMOVE,
    playlist
  }
}

const addSong = (data, songId) => {
  return {
    type: ADD_SONG,
    payload: {data, songId}
  }
}

const removeSong = (songId, playlistId) => {
  return {
    type: REMOVE_SONG,
    payload: {songId, playlistId}
  }
}

const currentPlaylist = (playlist) => {
  return {
    type: SET_CURRENT,
    playlist
  }
}

// load playlists for a specific user
export const getPlaylists = (userId) => async (dispatch) => {
  const id = parseInt(userId, 10);
  const response = await csrfFetch(`/api/playlists/user/${id}`)
  const playlists = await response.json()
  await dispatch(load(playlists))
  return playlists
}

// create new playlist
export const createPlaylist = (userId, title) => async (dispatch) => {
  // const { userId, title } = playlist
  const response = await csrfFetch('/api/playlists', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      title,
      userId
    })
  })
  const data = await response.json();
  dispatch(add(data))
  return data
}

// remove playlist
export const removePlaylist = (playlist) => async (dispatch) => {
  const { id } = playlist
  const response = await csrfFetch(`/api/playlists/${id}`, {
    method: 'DELETE',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      id
    })
  })
  const data = await response.json();
  dispatch(remove(id))
  return data
}

// add song to a playlist
export const addToPlaylist = (userId, playlistId, songId) => async (dispatch) => {
  // console.log('store song id', songId)
  const response = await csrfFetch('/api/playlists/add', {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      userId,
      playlistId,
      songId
    })
  })

  const data = await response.json();
  // console.log('add data', data)
  await dispatch(addSong(data, songId));
  return data;
}

export const removeFromPlaylist = (playlistId, songId) => async (dispatch) => {
  const response = await csrfFetch('/api/playlists/remove', {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      playlistId,
      songId
    })
  })

  const data = await response.json();
  // console.log('store data', data)
  await dispatch(removeSong(songId, playlistId));
  return data.updatePlaylist;
}

// set current playlist
export const selectCurrentPlaylist = (playlist) => async dispatch => {
  // const songId = parseInt(id, 10);
  // const response = await fetch(`/api/songs/${songId}`)
  // const song = await response.json();
  const current = await dispatch(currentPlaylist(playlist));
  return current
}

// get the songs in a playlist, without any that no longer exist
export const getPlaylistSongs = (playlist) => async (dispatch, getState) => {
  await dispatch(needSongs());
  const here = new Map(getState().song.songList.map((song) => [song.id, song]));
  const songs = await Promise.all(playlist.playlist.map(async (id) => {
    if (here.has(id)) return here.get(id);
    // added since the list was loaded
    const response = await fetch(`/api/songs/${id}`);
    return response.ok ? response.json() : null;
  }));
  return songs.filter(Boolean);
}

const initialState = {playlistList: [], currentPlaylist: {}};

// changes the songs of the playlists `which` picks, in the list and if playing
const changeSongs = (state, which, change) => {
  const to = (each) => (each.playlist && which(each) ? { ...each, playlist: change(each.playlist) } : each);
  return { ...state, playlistList: state.playlistList.map(to), currentPlaylist: to(state.currentPlaylist) };
}

const playlistsReducer = (state = initialState, action) => {
  switch(action.type) {
    case LOAD:
      return {
        ...state,
        playlistList: action.playlists,
        currentPlaylist: action.playlists.find(({ id }) => id === state.currentPlaylist.id) || state.currentPlaylist
      };
    case ADD: // newest first, as they are loaded
      return { ...state, playlistList: [action.playlist, ...state.playlistList] };
    case REMOVE:
      return { ...state, playlistList: state.playlistList.filter(({ id }) => id !== action.playlist) };
    case ADD_SONG:
      return changeSongs(state, ({ id }) => id === action.payload.data.id, (songs) => [...songs, action.payload.songId]);
    case REMOVE_SONG: // the first of them, as on the server
      return changeSongs(state, ({ id }) => id === action.payload.playlistId, (songs) => {
        const index = songs.indexOf(action.payload.songId);
        return songs.filter((_, i) => i !== index);
      });
    case SONG_DELETED:
      return changeSongs(state, () => true, (songs) => songs.filter((id) => id !== action.song.songId));
    case SET_CURRENT:
      return { ...state, currentPlaylist: action.playlist };
    default:
      return state;
  }
}

export default playlistsReducer
