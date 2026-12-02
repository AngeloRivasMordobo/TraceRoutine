/**
 * From the image on screen to the share sheet (TR-92): react-native-svg's toDataURL, as its sources say it answers,
 * behind a promise that never hangs, and the two steps of a share.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EXPORT_TIMEOUT_MS, exportPng, shareSvg, type DataUrlSource } from './exportImage';

/** An Svg view that answers `answer` (or never, for null) and keeps the options it was asked with. */
function view(answer: string | undefined | null) {
  const asked: unknown[] = [];
  const svg: DataUrlSource = {
    toDataURL(callback, options) {
      asked.push(options);
      if (answer !== null) callback(answer as string);
    },
  };
  return { svg, asked };
}
const SIZE = { width: 1080, height: 1920 };

afterEach(() => vi.useRealTimers());

describe('the PNG of the image on screen (TR-92)', () => {
  it('asks the view for the size the export needs, and gives its base64 without iOS\'s line breaks', async () => {
    const { svg, asked } = view('iVBOR\nw0KGgo=\r\n');
    await expect(exportPng(svg, SIZE)).resolves.toBe('iVBORw0KGgo=');
    expect(asked).toEqual([SIZE]);
  });
  it('fails with no view, with nothing back, which is how iOS answers an image it could not make, and when the view throws', async () => {
    await expect(exportPng(null, SIZE)).rejects.toThrow('not on screen');
    await expect(exportPng(view('').svg, SIZE)).rejects.toThrow('No image');
    await expect(exportPng(view(undefined).svg, SIZE)).rejects.toThrow('No image');
    await expect(exportPng({ toDataURL: () => { throw new Error('no native module'); } }, SIZE)).rejects.toThrow('no native module');
  });
  it('gives up after 5 seconds when the view never answers, as Android does for a view it never drew', async () => {
    vi.useFakeTimers();
    const pending = exportPng(view(null).svg, SIZE);
    const failed = expect(pending).rejects.toThrow('too long');
    await vi.advanceTimersByTimeAsync(EXPORT_TIMEOUT_MS);
    await failed;
    expect(EXPORT_TIMEOUT_MS).toBe(5000);
  });
});

describe('a share, from the view to the share sheet (TR-92)', () => {
  it('hands the PNG to the share sheet under its file name, and says it went', async () => {
    const sent: [string, string][] = [];
    const ok = await shareSvg({ svg: view('UE5H').svg, options: SIZE, fileName: 'traceroutine-2026-08-story.png', send: async (name, png) => { sent.push([name, png]); } });
    expect(ok).toBe(true);
    expect(sent).toEqual([['traceroutine-2026-08-story.png', 'UE5H']]);
  });
  it('says it did not go when the image cannot be made, and sends nothing', async () => {
    const send = vi.fn(async () => {});
    expect(await shareSvg({ svg: view('').svg, options: SIZE, fileName: 'x.png', send })).toBe(false);
    expect(send).not.toHaveBeenCalled();
  });
  it('says it did not go when the share sheet cannot take it', async () => {
    expect(await shareSvg({ svg: view('UE5H').svg, options: SIZE, fileName: 'x.png', send: async () => { throw new Error('Sharing is not available'); } })).toBe(false);
  });
});
