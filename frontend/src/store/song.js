import { csrfFetch } from './csrf';
// import { Redirect } from "react-router-dom";
// import { restoreUser } from './session';


const LOAD = 'song/LOAD';
const ADD = 'song/ADD';
const LOAD_ONE = 'song/ADD_ONE';
const SET_CURRENT = 'song/SET_CURRENT';
const UPDATE = 'song/UPDATE';
const REMOVE = 'song/REMOVE';
const ADD_SONG_LIST = 'song/ADD_SONG_LIST';

const load = (songs) => {
  return {
    type: LOAD,
    songs
  }
};

const addSong = (song) => {
  return {
    type: ADD,
    song
  }
};

const loadOneSong = (song) => {
  return {
    type: LOAD_ONE,
    song
  }
};

const currentSong = (song) => {
  return {
    type: SET_CURRENT,
    song
  }
};

export const update = (song) => {
  return {
    type: UPDATE,
    song
  }
};

const remove = (song) => {
  return {
    type: REMOVE,
    song
  }
};

const addSongList = (song) => {
  return {
    type: ADD_SONG_LIST,
    song
  }
};


let loading = null; // the request under way, shared by whatever else wants the songs

// load songs from database on load
export const getSongs = () => dispatch => {
  loading ??= (async () => {
    const response = await fetch(`/api/songs`);
    if (!response.ok) return undefined;
    const songs = await response.json();
    dispatch(load(songs));
    return songs;
  })().finally(() => { loading = null; });
  return loading;
};

// the same, unless they are here already
export const needSongs = () => async (dispatch, getState) => {
  if (!getState().song.songList.length) await dispatch(getSongs());
};

// create a new song reference with title, userId, and a URL that links to the song
export const createSong = (song) => async (dispatch) => {
  const { title, url, id, imageUrl } = song;
  const formData = new FormData();
  formData.append('title', title);
  formData.append('url', url);
  formData.append('userId', id);
  if (imageUrl){formData.append('imageUrl', imageUrl)};
  // console.log('values here')
  // for (const value of formData.keys()) {
  //   console.log(value)
  // }

  const response = await csrfFetch('/api/songs', {
    method: 'POST',
    headers: {
      'Content-Type': 'multipart/form-data'
    },
    body: formData
  });
  const data = await response.json();
  await dispatch(addSong(data.findSong));
  return data;
}

// updates a song in the database and store when authorized user submits song update form
export const updateSong = (song) => async (dispatch) => {
  const { songId, title, url, imageUrl, userId } = song;
  const formData = new FormData();
  formData.append('songId', songId);
  formData.append('title', title);
  formData.append('url', url);
  formData.append('userId', userId);
  if (imageUrl){formData.append('imageUrl', imageUrl)};
  const response = await csrfFetch('/api/songs', {
    method: 'PUT',
    headers: {
      'Content-Type': 'multipart/form-data'
    },
    body: formData
  });
  const data = await response.json();
  await dispatch(update(data.findSong));
  return data;
}

export const deleteSong = (id) => async (dispatch) => {
  const response = await csrfFetch('/api/songs', {
    method: 'DELETE',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      id
    })
  });
  const data = await response.json();
  await dispatch(remove(id));

  return data;
}

// loads a particular song into the store. Gives null if there is no such song
export const getOneSong = (id) => async dispatch => {
  const response = await fetch(`/api/songs/${parseInt(id, 10)}`)
  if (response.status === 404) return null;
  if (!response.ok) throw response;
  const song = await response.json();
  dispatch(loadOneSong(song));
  return song;
}

let asked = 0; // only the song asked for last is played, whichever arrives last

// sets the current song to play in the media bar, and gives whether it could be
export const selectCurrentSong = (id) => async dispatch => {
  asked += 1;
  const mine = asked;
  const song = await dispatch(getOneSong(id)).catch(() => null);
  if (song && mine === asked) dispatch(currentSong(song));
  return Boolean(song);
}

// returns an array of songs ordered by created date, descending
const sortList = (list) => {
  return list.sort((songA, songB) => {
    return new Date(songB.createdAt) - new Date(songA.createdAt);
  }).map((song) => song);
};

// the list with this song's latest details in it, whether or not it was there before
const withSong = (list, song) => sortList([...list.filter(({ id }) => id !== song.id), song]);

const initialState = {songList: []};

const songReducer = (state = initialState, action) => {
    switch (action.type) {
      case LOAD:
        const allSongs = {};
        action.songs.forEach(song => {
          allSongs[song.id] = song
        });
        return {
          ...state,
          ...allSongs,
          songList: sortList(action.songs)
        }
      case ADD:
        return { ...state, [action.song.id]: action.song, songList: withSong(state.songList, action.song) };
      case LOAD_ONE:
        // const songList = state.songList;
        //may need to add songlist loading here eventually
        const loadOneState = { ...state,  [action.song.id]: action.song }
        // loadOneState.currentSong = action.song;
        return loadOneState;
      case UPDATE:
        return { ...state, [action.song.id]: action.song, songList: withSong(state.songList, action.song) };
      case SET_CURRENT:
        const setCurrentState = { ...state }
        setCurrentState.currentSong = action.song;
        return setCurrentState;
      case REMOVE:
        const removeOneState = { ...state }
        delete removeOneState[action.song.songId];
        removeOneState.songList = state.songList.filter(({ id }) => id !== action.song.songId);
        return removeOneState;
      case ADD_SONG_LIST:
        const addSongListState = { ...state }
        addSongListState.songList.push(action.song);
        addSongListState.songList = sortList(addSongListState.songList)
        return addSongListState;
      default:
        return state;
    }
}

export default songReducer;
