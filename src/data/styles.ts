/** Deezer genres (id → label). Album genres outside this list are ignored. */
export interface Style {
  id: number;
  label: string;
}

export const STYLES: Style[] = [
  { id: 78, label: 'MPB' },
  { id: 79, label: 'Samba/Pagode' },
  { id: 80, label: 'Sertanejo' },
  { id: 76, label: 'Axé/Forró' },
  { id: 472, label: 'Rap/Funk Brasileiro' },
  { id: 132, label: 'Pop' },
  { id: 152, label: 'Rock' },
  { id: 85, label: 'Alternativo' },
  { id: 464, label: 'Metal' },
  { id: 116, label: 'Rap/Hip Hop' },
  { id: 165, label: 'R&B' },
  { id: 169, label: 'Soul & Funk' },
  { id: 129, label: 'Jazz' },
  { id: 153, label: 'Blues' },
  { id: 113, label: 'Dance' },
  { id: 106, label: 'Electro' },
  { id: 144, label: 'Reggae' },
  { id: 122, label: 'Reggaeton' },
  { id: 71, label: 'Cumbia' },
  { id: 466, label: 'Folk' },
  { id: 98, label: 'Clássica' },
  { id: 186, label: 'Música Religiosa' },
  { id: 173, label: 'Filmes/Games' },
  { id: 95, label: 'Infantil' },
];

export const STYLE_BY_ID = new Map(STYLES.map((s) => [s.id, s]));

/** Keeps only known genres, in their original order. */
export const knownStyles = (ids: number[]) => ids.filter((id) => STYLE_BY_ID.has(id));
