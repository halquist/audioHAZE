// which collector's edition a song's pack and card belong to (stable per song).
// An address can hold anything, so what cannot be an id gets the first.
export const editionOf = (id) => (
  Number.isInteger(id) && id > 0 ? (id * 3 + Math.floor(id / 5)) % 5 : 0
);
