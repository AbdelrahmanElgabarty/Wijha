import Link from 'next/link';

/** Simple line icons (24×24, stroke only) so the tiles follow the text colour in light and dark themes. */
const ICONS = {
  policy: 'M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6',
  profile: 'M4 20V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v14M9 10a3 3 0 1 0 6 0a3 3 0 1 0-6 0M7 20a5 5 0 0 1 10 0',
  rooms: 'M3 20V9l9-5l9 5v11M9 20v-6h6v6',
  calendar: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
  list: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
  star: 'M12 3l2.8 5.8l6.2.9l-4.5 4.4l1.1 6.2L12 17.4l-5.6 2.9l1.1-6.2L3 9.7l6.2-.9z',
  plane: 'M2 16l20-6l-20-6l3 6zM5 10h9',
  map: 'M9 4l-6 2v14l6-2l6 2l6-2V4l-6 2zM9 4v14M15 6v14',
  pen: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4',
} as const;

export type TileIcon = keyof typeof ICONS;

export interface ActionTile {
  href: string;
  title: string;
  description: string;
  icon: TileIcon;
}

/**
 * Final test B3: a provider's home lists its pages as tiles (icon, title, one line about it) instead of plain links.
 * The whole tile is the link, so it is one tab stop with one accessible name (title, then description). Uses the
 * theme tokens only, so it works in light, dark and right-to-left, and stacks to one column on a phone.
 */
export function ActionTiles({ tiles, label }: { tiles: ActionTile[]; label: string }) {
  return (
    <ul className="action-tiles" aria-label={label}>
      {tiles.map((tile) => (
        <li key={tile.href}>
          <Link className="action-tile" href={tile.href}>
            <span className="action-tile-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" focusable="false">
                <path d={ICONS[tile.icon]} />
              </svg>
            </span>
            <span className="action-tile-text">
              <span className="action-tile-title">{tile.title}</span>
              <span className="action-tile-description">{tile.description}</span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
