// which collector's edition a song's pack and card belong to (stable per song)
export const editionOf = (id) => (id * 3 + Math.floor(id / 5)) % 5;
