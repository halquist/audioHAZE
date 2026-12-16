// The server's upload limits (backend/utils/uploadLimits.js), checked here too so
// that nobody waits for a file to go up only to be refused.
const MB = 1024 * 1024;

export function oversize(song, image) {
  if (song instanceof File && song.size > 25 * MB) return 'Songs can be up to 25 MB';
  if (image instanceof File && image.size > 10 * MB) return 'Artwork can be up to 10 MB';
  return null;
}

// The forms close on submitting, so a failure has to say so some other way.
// `failure` is the server's response, or an error if it could not be reached.
export async function showFailure(failure, what) {
  const data = await failure.json?.().catch(() => null);
  const reason = data?.errors?.join(' ') || 'Something went wrong on our side. Please try again later.';
  window.alert(`${what} was not saved. ${reason}`);
}
