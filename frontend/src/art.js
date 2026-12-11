// A song's artwork at the size it is shown (see backend/routes/api/images.js).
// The file name in the address changes when the artwork does.
export const artUrl = (songId, imageUrl, width) => imageUrl
  && `/api/images/${songId}?w=${width}&v=${encodeURIComponent(imageUrl.split('/').pop())}`;
