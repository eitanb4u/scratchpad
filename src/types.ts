/** Everything the Scratchpad saves. Kept as plain JSON so backups are readable files. */

export type NoteColor = 'yellow' | 'pink' | 'blue' | 'green' | 'white';

export interface NoteItem {
  id: string;
  kind: 'note';
  x: number; // top-left corner, in world units
  y: number;
  w: number;
  r: number; // tilt in degrees, for that hand-placed look
  color: NoteColor;
  text: string;
}

export interface ListEntry {
  id: string;
  text: string;
  done: boolean;
}

export interface ListItem {
  id: string;
  kind: 'list';
  x: number;
  y: number;
  w: number;
  r: number;
  color: NoteColor;
  title: string;
  entries: ListEntry[];
}

/** A picture in a polaroid frame. The image itself lives in IndexedDB (see images.ts). */
export interface ImageItem {
  id: string;
  kind: 'image';
  x: number;
  y: number;
  w: number;
  r: number;
  color: NoteColor; // unused for images, kept so every item has the same shape
  image: string; // id of the stored image
  aspect: number; // height / width
  caption: string;
}

/** Words written straight onto the mat, in a pen colour and size. Its width follows the text. */
export interface TextItem {
  id: string;
  kind: 'text';
  x: number;
  y: number;
  w: number; // not used for layout: the text sets its own width
  r: number;
  color: NoteColor; // unused for text
  text: string;
  ink: string; // text colour, one of the pen colours
  size: number; // font size in world px
}

export type Item = NoteItem | ListItem | ImageItem | TextItem;

export interface Stroke {
  id: string;
  kind: 'stroke';
  tool: 'pen' | 'marker';
  color: string;
  size: number;
  points: number[]; // flat [x0, y0, x1, y1, ...] in world units
}

export interface Shape {
  id: string;
  kind: 'shape';
  shape: 'rect' | 'ellipse' | 'arrow';
  color: string;
  size: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export type Ink = Stroke | Shape;

export interface LaunchLink {
  id: string;
  name: string;
  /** Web address. Always opens in a new tab. */
  url: string;
  /** Optional desktop app link, e.g. claude:// or vscode://. Tried first when set. */
  app?: string;
  /** Optional emoji or one or two letters to show instead of the site's icon. */
  icon?: string;
}

export type MatColor = 'green' | 'graphite' | 'blue' | 'clay';
export type BugMode = 'lively' | 'calm' | 'sit' | 'away';
export type Lang = 'en' | 'he';

export interface Settings {
  lang: Lang;
  mat: MatColor;
  bug: BugMode;
  siteIcons: boolean;
}

export interface Camera {
  x: number; // screen position of world (0,0)
  y: number;
  z: number; // zoom
}

export interface Board {
  items: Item[];
  ink: Ink[];
}

/** One named board: its own notes, drawings and camera. */
export interface BoardData extends Board {
  id: string;
  name: string;
  camera: Camera;
}

/** What gets saved (and what a backup file holds, plus its images). */
export interface Saved {
  v: 2;
  boards: BoardData[];
  active: string;
  links: LaunchLink[];
  settings: Settings;
}

/**
 * The live state. `items`, `ink` and `camera` always point at the active board
 * (store.ts wires them up), so most code never has to think about boards.
 */
export interface State extends Saved, Board {
  camera: Camera;
}
