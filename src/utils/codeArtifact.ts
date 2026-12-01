export type CodeArtifact = {
  code: string;
  language: string;
  complete: boolean;
};

const LANGUAGE_ALIASES: Record<string, string> = {
  htm: 'html',
  xhtml: 'html',
  javascript: 'js',
  mjs: 'js',
  node: 'js',
  typescript: 'ts',
  python: 'py',
  python3: 'py',
  py3: 'py',
  kotlin: 'kt',
  csharp: 'cs',
  'c#': 'cs',
  'c++': 'cpp',
  golang: 'go',
  rust: 'rs',
  shell: 'sh',
  bash: 'sh',
  zsh: 'sh',
  yml: 'yaml',
  markdown: 'md',
  plaintext: 'txt',
  text: 'txt',
  jsonc: 'json',
};

const FILE_TYPES: Record<string, {ext: string; mime: string}> = {
  html: {ext: 'html', mime: 'text/html'},
  js: {ext: 'js', mime: 'text/javascript'},
  jsx: {ext: 'jsx', mime: 'text/javascript'},
  ts: {ext: 'ts', mime: 'text/plain'},
  tsx: {ext: 'tsx', mime: 'text/plain'},
  py: {ext: 'py', mime: 'text/x-python'},
  css: {ext: 'css', mime: 'text/css'},
  json: {ext: 'json', mime: 'application/json'},
  md: {ext: 'md', mime: 'text/markdown'},
  svg: {ext: 'svg', mime: 'image/svg+xml'},
  xml: {ext: 'xml', mime: 'text/xml'},
  yaml: {ext: 'yaml', mime: 'text/plain'},
  sh: {ext: 'sh', mime: 'text/x-shellscript'},
  sql: {ext: 'sql', mime: 'text/plain'},
  java: {ext: 'java', mime: 'text/plain'},
  kt: {ext: 'kt', mime: 'text/plain'},
  c: {ext: 'c', mime: 'text/plain'},
  cpp: {ext: 'cpp', mime: 'text/plain'},
  cs: {ext: 'cs', mime: 'text/plain'},
  go: {ext: 'go', mime: 'text/plain'},
  rs: {ext: 'rs', mime: 'text/plain'},
  php: {ext: 'php', mime: 'text/plain'},
  rb: {ext: 'rb', mime: 'text/plain'},
  swift: {ext: 'swift', mime: 'text/plain'},
  txt: {ext: 'txt', mime: 'text/plain'},
};

export function normalizeLanguage(raw: string): string {
  const cleaned = raw.trim().toLowerCase();
  if (!cleaned) {
    return 'html';
  }
  return LANGUAGE_ALIASES[cleaned] ?? cleaned;
}

export function artifactFileType(language: string): {
  ext: string;
  mime: string;
} {
  return FILE_TYPES[normalizeLanguage(language)] ?? FILE_TYPES.txt;
}

const looksLikeHtml = (text: string) =>
  /<(!doctype|html|body|div|canvas|style|script)/i.test(text);

/**
 * Pulls the code out of a model reply.
 *
 * While the model is still writing there is no closing fence yet, so `code`
 * holds what exists so far and `complete` stays false. That partial code is
 * what fills the code view live; only a complete artifact is saved to disk.
 */
export function extractArtifact(text: string): CodeArtifact {
  const open = text.indexOf('```');
  if (open === -1) {
    const html = looksLikeHtml(text);
    const trimmed = text.trim();
    return {
      code: html ? trimmed : '',
      language: 'html',
      complete: html && /<\/(html|body)>\s*$/i.test(trimmed),
    };
  }
  const headerEnd = text.indexOf('\n', open);
  if (headerEnd === -1) {
    return {code: '', language: 'html', complete: false};
  }
  const language = normalizeLanguage(text.slice(open + 3, headerEnd));
  const rest = text.slice(headerEnd + 1);
  const close = rest.indexOf('```');
  if (close === -1) {
    return {code: rest, language, complete: false};
  }
  return {code: rest.slice(0, close).trim(), language, complete: true};
}

const slug = (value: string) =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);

const pad = (value: number) => String(value).padStart(2, '0');

/**
 * A file name someone can find again: the page title when the code has one,
 * otherwise the words they typed, plus the moment it was written.
 */
export function artifactFileName(
  artifact: CodeArtifact,
  prompt: string,
  now: Date = new Date(),
): string {
  const title =
    /<title[^>]*>([^<]{1,80})<\/title>/i.exec(artifact.code)?.[1] ?? '';
  const base = slug(title) || slug(prompt) || 'app';
  const stamp =
    `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}` +
    `-${pad(now.getHours())}${pad(now.getMinutes())}`;
  return `${base}-${stamp}.${artifactFileType(artifact.language).ext}`;
}
