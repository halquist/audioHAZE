// The server's upload limits (backend/utils/uploadLimits.js), checked here too so
// that nobody waits for a file to go up only to be refused.
const MB = 1024 * 1024;

export function oversize(song, image) {
  if (song instanceof File && song.size > 25 * MB) return 'Songs can be up to 25 MB';
  if (image instanceof File && image.size > 10 * MB) return 'Artwork can be up to 10 MB';
  return null;
}

// the forms close on submitting, so a refusal has to say so some other way
export function showRefusal(res, data) {
  if ((res.status === 413 || res.status === 429) && data?.errors) window.alert(data.errors.join(' '));
}
