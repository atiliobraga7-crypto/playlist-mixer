import { useEffect, useState } from 'react';
import { albumGenres, type ArtistRef, type TrackHit } from '../api/deezer';
import { STYLE_BY_ID, knownStyles } from '../data/styles';

interface Props {
  hit: TrackHit;
  onArtist: (artist: ArtistRef) => void;
  onStyle: (styleId: number) => void;
}

export function TrackRow({ hit, onArtist, onStyle }: Props) {
  const [styles, setStyles] = useState<number[]>([]);

  // Background lookup of the album genres, cancelled when the row leaves the list.
  useEffect(() => {
    if (!hit.albumId) return;
    const ctrl = new AbortController();
    albumGenres(hit.albumId, 'low', ctrl.signal).then((g) => setStyles(knownStyles(g)), () => {});
    return () => ctrl.abort();
  }, [hit.albumId]);

  return (
    <li className="track">
      <div className="track-main">
        <div className="track-title">{hit.title}</div>
        <div className="track-meta">
          <button className="link" onClick={() => onArtist({ id: hit.artistId, name: hit.artist })}>
            {hit.artist}
          </button>
          {hit.album && <span className="muted"> · {hit.album}</span>}
        </div>
      </div>
      <div className="track-styles">
        {styles.map((id) => (
          <button key={id} className="tag" onClick={() => onStyle(id)}>
            {STYLE_BY_ID.get(id)?.label}
          </button>
        ))}
      </div>
    </li>
  );
}
