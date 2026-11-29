"""Map the official Runaway cards to the MBC performance audio."""
from copy import deepcopy


def apply_live_version(catalog):
    song = next((item for item in catalog if item.get('slug') == 'runaway'), None)
    if song is None:
        return
    guide = song['chant']
    if guide['videoId'] != '7DZlkZ4bMpU':
        raise ValueError('Runaway guide changed; review the audio alignment')

    # Linear fit to 31 local waveform matches, in seconds.
    scale, offset = 1.000050553, -25.517554
    video_id = 'F9hbFUr-SmU'
    track = deepcopy(guide)
    track.update(videoId=video_id, status='audio_aligned_listening_pending',
                 timingBasis='audio_cross_correlation_transfer',
                 derivedFrom=dict(videoId=guide['videoId'], timeScale=scale, offsetSeconds=offset),
                 note='沿用官方教學的應援詞與空耳，依兩版音樂逐卡校時。')
    for cue in track['cues']:
        for boundary in ('start', 'end'):
            cue[boundary] = round(cue[boundary] * scale + offset, 3)

    source = dict(kind='現場版 · Show! Music Core', slug='live',
                  title='RESCENE (리센느) - Runaway | Show! MusicCore | MBC260411방송',
                  url=f'https://www.youtube.com/watch?v={video_id}', videoId=video_id,
                  chant=track)
    song['sources'] = [s for s in song['sources'] if s.get('videoId') != video_id] + [source]
