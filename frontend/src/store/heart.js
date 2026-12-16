import { csrfFetch } from './csrf';

// create a new heart reference with userId and songId
export const createHeart = (heart) => async () => {
  const { userId, songId } = heart;
  const response = await csrfFetch('/api/hearts', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      userId,
      songId: songId.id
    })
  });
  return response.json();
}

export const deleteHeart = (id) => async () => {
  const response = await csrfFetch('/api/hearts', {
    method: 'DELETE',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      id
    })
  });
  return response.json();
}
