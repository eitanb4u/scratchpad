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

export type Item = NoteItem | ListItem;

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

export interface State extends Board {
  v: 1;
  links: LaunchLink[];
  camera: Camera;
  settings: Settings;
}
