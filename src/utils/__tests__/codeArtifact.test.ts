import {
  artifactFileName,
  artifactFileType,
  extractArtifact,
  normalizeLanguage,
} from '../codeArtifact';

describe('codeArtifact', () => {
  it('reads a finished fenced block with its language', () => {
    const a = extractArtifact(
      'Here you go:\n```html\n<h1>Hi</h1>\n```\nEnjoy.',
    );

    expect(a).toEqual({code: '<h1>Hi</h1>', language: 'html', complete: true});
  });

  it('returns the partial code while the model is still writing', () => {
    const a = extractArtifact('```html\n<h1>Hi</h1>\n<p>still');

    expect(a.code).toBe('<h1>Hi</h1>\n<p>still');
    expect(a.complete).toBe(false);
  });

  it('accepts an answer that is plain HTML without a fence', () => {
    const a = extractArtifact('<!doctype html><html><body>x</body></html>');

    expect(a.language).toBe('html');
    expect(a.code).toContain('<!doctype html>');
    expect(a.complete).toBe(true);
  });

  it('treats unfenced HTML with no closing tag as unfinished', () => {
    const a = extractArtifact('<html><body>x');

    expect(a.code).toBe('<html><body>x');
    expect(a.complete).toBe(false);
  });

  it('returns nothing for a reply with no code', () => {
    const a = extractArtifact('I could not do that.');

    expect(a.code).toBe('');
    expect(a.complete).toBe(false);
  });

  it('maps language aliases and file types', () => {
    expect(normalizeLanguage('Python')).toBe('py');
    expect(normalizeLanguage('')).toBe('html');
    expect(artifactFileType('python')).toEqual({
      ext: 'py',
      mime: 'text/x-python',
    });
    expect(artifactFileType('nonsense').ext).toBe('txt');
  });

  it('names the file from the page title and the moment it was written', () => {
    const now = new Date(2026, 11, 1, 13, 45);
    const name = artifactFileName(
      {
        code: '<html><head><title>Snake Game</title></head></html>',
        language: 'html',
        complete: true,
      },
      'اصنع لعبة ثعبان',
      now,
    );

    expect(name).toBe('snake-game-20261201-1345.html');
  });

  it('falls back to the words the user typed', () => {
    const now = new Date(2026, 0, 2, 3, 4);
    const name = artifactFileName(
      {code: '<html></html>', language: 'html', complete: true},
      'a calculator with dark mode',
      now,
    );

    expect(name).toBe('a-calculator-with-dark-mode-20260102-0304.html');
  });

  it('falls back to a plain name when the prompt is not Latin', () => {
    const now = new Date(2026, 5, 9, 8, 0);
    const name = artifactFileName(
      {code: 'print(1)', language: 'py', complete: true},
      'اكتب سكربت بايثون',
      now,
    );

    expect(name).toBe('app-20260609-0800.py');
  });
});
