/** Ordered candidates for initial playback and fallback after a player error. */
export function playbackSources(song, { audioOnly = false } = {}) {
  const { mv, audio } = song.sources;
  return !audioOnly && mv ? [mv, audio] : [audio];
}
