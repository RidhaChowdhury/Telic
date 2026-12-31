/**
 * Photos that show nothing, with what a real one carries beside the picture, and the two packages that touch them on a phone.
 * Every place, camera and name in them is invented.
 */
const bytes = (text: string) => new TextEncoder().encode(text);
const join = (...parts: readonly Uint8Array[]) => new Uint8Array(parts.flatMap((part) => [...part]));
/** One part of a JPEG: its mark, its length, and what is in it. */
const part = (mark: number, inside: Uint8Array) =>
  join(new Uint8Array([0xff, mark, (inside.length + 2) >> 8, (inside.length + 2) & 255]), inside);

/** What a photo says about where and with what it was taken. None of it may leave the phone. */
export const DETAILS = {
  place: '29.76040N 95.36980W',
  camera: 'Harbor Camera 3 back wide lens',
  street: 'Made Up Street 5',
  by: 'Made Up Photographer',
} as const;

/** The size of the picture, as the file says it. */
const size = (width: number, height: number) =>
  part(0xc0, new Uint8Array([8, height >> 8, height & 255, width >> 8, width & 255, 1, 1, 0x11, 0]));

/** A JPEG. `shows` stands for the picture itself, so a test can look for it anywhere. */
export function jpeg(shows: string, { width = 4032, height = 3024, details = true } = {}): Uint8Array {
  const said = details
    ? [
        part(0xe1, bytes(`Exif\0\0${DETAILS.camera} GPS ${DETAILS.place}`)),
        part(0xe1, bytes(`http://ns.adobe.com/xap/1.0/\0<x:xmpmeta>${DETAILS.by} ${DETAILS.place}</x:xmpmeta>`)),
        part(0xed, bytes(`Photoshop 3.0\0${DETAILS.street}`)),
      ]
    : [];
  return join(
    new Uint8Array([0xff, 0xd8]),
    part(0xe0, bytes('JFIF\0')),
    ...said,
    size(width, height),
    part(0xda, new Uint8Array([1, 1, 0, 0, 63, 0])),
    bytes(shows.repeat(8)),
    new Uint8Array([0xff, 0xd9]),
  );
}

export const base64 = (file: Uint8Array) => Buffer.from(file).toString('base64');
/** What a file says in words, and how large its picture is. */
export function lookAt(file: Uint8Array) {
  const text = Buffer.from(file).toString('latin1');
  const at = Buffer.from(file).indexOf(Buffer.from([0xff, 0xc0]));
  const [, , , , , h1 = 0, h2 = 0, w1 = 0, w2 = 0] = file.slice(at);
  return { text, height: h1 * 256 + h2, width: w1 * 256 + w2 };
}
/** The picture in it, without anything it carries. */
const pictureIn = (file: Uint8Array) => {
  const { text } = lookAt(file);
  const from = text.indexOf('\xff\xda') + 10;
  return text.slice(from, text.lastIndexOf('\xff\xd9'));
};

const CACHE = 'file:///phone/Library/Caches/';
const DOCUMENTS = 'file:///phone/Documents/';
type Place = string | { readonly uri: string };
const uriOf = (...places: Place[]) =>
  places
    .map((p) => (typeof p === 'string' ? p : p.uri))
    .reduce((all, next) => (all ? `${all.replace(/\/+$/, '')}/${next.replace(/^\/+/, '')}` : next), '');

/** The files of one phone. They outlive the app, but iOS empties the folder for passing files when it likes. */
export class Files {
  private readonly held = new Map<string, Uint8Array>();
  private made = 0;

  /** The camera, or the sheet that chooses a photo, leaves a file like this. */
  taken(photo: Uint8Array): string {
    const uri = `${CACHE}Camera/${(this.made += 1)}.jpg`;
    this.held.set(uri, photo);
    return uri;
  }
  get(uri: string): Uint8Array {
    const file = this.held.get(uri);
    if (!file) throw new Error(`There is no file ${uri}`);
    return file;
  }
  /** Which files hold this picture. */
  showing(shows: string): string[] {
    return [...this.held].filter(([, file]) => lookAt(file).text.includes(shows)).map(([uri]) => uri);
  }
  emptyCache() {
    for (const uri of this.held.keys()) if (uri.startsWith(CACHE)) this.held.delete(uri);
  }

  /** What `import ... from 'expo-file-system'` gets. */
  fileSystem() {
    const { held } = this;
    const under = (uri: string) => [...held.keys()].filter((other) => other.startsWith(`${uri.replace(/\/+$/, '')}/`));
    const nameIn = (uri: string) => uri.replace(/\/+$/, '').split('/').pop() ?? '';
    const get = (uri: string) => this.get(uri);
    class Directory {
      readonly uri: string;
      constructor(...places: Place[]) {
        this.uri = `${uriOf(...places).replace(/\/+$/, '')}/`;
      }
      get name() {
        return nameIn(this.uri);
      }
      // A folder nobody made is only missing until a file is put in it, so a missing `create` shows on a phone alone.
      exists = true;
      create() {}
      delete() {
        under(this.uri).forEach((uri) => held.delete(uri));
      }
      list() {
        return under(this.uri).map((uri) => new File(uri));
      }
    }
    class File {
      uri: string;
      constructor(...places: Place[]) {
        this.uri = uriOf(...places);
      }
      get exists() {
        return held.has(this.uri);
      }
      get size() {
        return held.get(this.uri)?.length ?? 0;
      }
      get name() {
        return nameIn(this.uri);
      }
      get extension() {
        return /\.\w+$/.exec(this.uri)?.[0] ?? '';
      }
      type = 'image/jpeg';
      info = () => ({ exists: this.exists, uri: this.uri, size: this.size });
      bytesSync = () => get(this.uri);
      bytes = async () => get(this.uri);
      arrayBuffer = async () => new Uint8Array(get(this.uri)).buffer;
      base64Sync = () => base64(get(this.uri));
      base64 = async () => base64(get(this.uri));
      create() {
        held.set(this.uri, held.get(this.uri) ?? new Uint8Array());
      }
      writeSync(content: string | Uint8Array, options?: { encoding?: string }) {
        const text = typeof content === 'string';
        held.set(this.uri, text ? Buffer.from(content, options?.encoding === 'base64' ? 'base64' : 'utf8') : content);
      }
      write = async (...given: Parameters<File['writeSync']>) => this.writeSync(...given);
      private goesTo = (to: File | Directory) => (to instanceof Directory ? uriOf(to, this.name) : to.uri);
      copySync(to: File | Directory) {
        held.set(this.goesTo(to), get(this.uri));
      }
      copy = async (to: File | Directory) => this.copySync(to);
      moveSync(to: File | Directory) {
        const uri = this.goesTo(to);
        this.copySync(to);
        if (uri !== this.uri) held.delete(this.uri);
        this.uri = uri;
      }
      move = async (to: File | Directory) => this.moveSync(to);
      delete() {
        get(this.uri);
        held.delete(this.uri);
      }
    }
    const Paths = {
      cache: new Directory(CACHE),
      document: new Directory(DOCUMENTS),
      join: uriOf,
      basename: (uri: string) => nameIn(uri),
    };
    return { __esModule: true as const, File, Directory, Paths };
  }

  /**
   * What `import ... from 'expo-image-manipulator'` gets. As on an iPhone it draws the picture anew into the folder for
   * passing files, so nothing that the photo carried is in the new one. It never makes a picture larger by itself.
   */
  imageManipulator() {
    type Size = { width?: number | null; height?: number | null };
    type Most = { maxWidth?: number; maxHeight?: number };
    type Save = { base64?: boolean; format?: string };
    const manipulate = (uri: string, { maxWidth = Infinity, maxHeight = Infinity }: Most = {}) => {
      const original = this.get(uri);
      let { width, height } = lookAt(original);
      const by = (factor: number) => ([width, height] = [Math.round(width * factor), Math.round(height * factor)]);
      by(Math.min(1, maxWidth / width, maxHeight / height));
      const saveAsync = async ({ base64: withText, format }: Save = {}) => {
        if (format && format !== 'jpeg') throw new Error(`These photos are saved as jpeg, not as ${format}`);
        const file = jpeg('', { width, height, details: false });
        const end = file.length - 2;
        const drawn = join(file.slice(0, end), Buffer.from(pictureIn(original), 'latin1'), file.slice(end));
        const made = `${CACHE}ImageManipulator/${(this.made += 1)}.jpg`;
        this.held.set(made, drawn);
        return { uri: made, width, height, ...(withText ? { base64: base64(drawn) } : {}) };
      };
      const context = {
        resize(to: Size) {
          if (to.width && to.height) [width, height] = [to.width, to.height];
          else by(to.width ? to.width / width : to.height ? to.height / height : 1);
          return context;
        },
        rotate: () => context,
        renderAsync: async () => ({ width, height, saveAsync }),
      };
      return context;
    };
    const manipulateAsync = async (uri: string, actions: readonly { resize?: Size }[] = [], save?: Save) => {
      const context = manipulate(uri);
      for (const { resize } of actions) if (resize) context.resize(resize);
      return (await context.renderAsync()).saveAsync(save);
    };
    const SaveFormat = { JPEG: 'jpeg', PNG: 'png', WEBP: 'webp' };
    return { __esModule: true as const, ImageManipulator: { manipulate }, manipulateAsync, SaveFormat };
  }
}
