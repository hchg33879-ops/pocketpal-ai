import React, {
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import {Alert, View} from 'react-native';

import {Button, ProgressBar, Switch, Text, TextInput} from 'react-native-paper';
import * as RNFS from '@dr.pogodin/react-native-fs';
import {
  pick,
  types,
  isErrorWithCode,
  errorCodes,
} from '@react-native-documents/picker';

import {useTheme} from '../../hooks';
import {t} from '../../locales';
import {L10nContext} from '../../utils';

// Big files are never loaded whole. The picker gives a content URI with no
// copy, and every read is a small slice at a byte offset, so a 30 GB file
// costs a few KB of memory. The model only ever sees one slice at a time.
const CHUNK_BYTES = 6000; // about 1.5k to 2k tokens, fits small contexts
const SCAN_STEP = 1000000; // 1 MB per search step
const MAX_HITS = 30;

type Hit = {offset: number; snippet: string};

const fmtSize = (n: number) => {
  if (n >= 1e9) {
    return `${(n / 1e9).toFixed(2)} GB`;
  }
  if (n >= 1e6) {
    return `${(n / 1e6).toFixed(1)} MB`;
  }
  return `${Math.round(n / 1e3)} KB`;
};

const utf8Len = (s: string) => unescape(encodeURIComponent(s)).length;

type Props = {
  /** Called with the text to put in the model's prompt ('' when none). */
  onContext: (context: string, fileName: string) => void;
  onClose: () => void;
};

export const BigFilePanel: React.FC<Props> = ({onContext, onClose}) => {
  const theme = useTheme();
  const l10n = useContext(L10nContext);
  const b = l10n.bigFile;
  const c = theme.colors;
  const [uri, setUri] = useState('');
  const [name, setName] = useState('');
  const [size, setSize] = useState(0);
  const [offset, setOffset] = useState(0);
  const [chunk, setChunk] = useState('');
  const [jump, setJump] = useState('');
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<Hit[]>([]);
  const [scanning, setScanning] = useState(false);
  const [scanProgress, setScanProgress] = useState(0);
  const [useSlice, setUseSlice] = useState(true);
  const [useHits, setUseHits] = useState(true);
  const cancelScan = useRef(false);

  const readAt = useCallback(
    async (u: string, total: number, pos: number) => {
      const p = Math.max(0, Math.min(pos, Math.max(0, total - 1)));
      try {
        const text = await RNFS.read(u, CHUNK_BYTES, p, 'utf8');
        setOffset(p);
        setChunk(text);
      } catch (e) {
        Alert.alert(b.readErrorTitle, (e as Error).message);
      }
    },
    [b],
  );

  const chooseFile = useCallback(async () => {
    try {
      const res = await pick({type: [types.allFiles]});
      const f = res[0];
      if (!f) {
        return;
      }
      let total = f.size ?? 0;
      if (!total) {
        try {
          total = Number((await RNFS.stat(f.uri)).size);
        } catch {}
      }
      setUri(f.uri);
      setName(f.name ?? 'file');
      setSize(total);
      setHits([]);
      setScanProgress(0);
      await readAt(f.uri, total, 0);
    } catch (err) {
      if (isErrorWithCode(err) && err.code === errorCodes.OPERATION_CANCELED) {
        return;
      }
      Alert.alert(b.openErrorTitle, (err as Error).message);
    }
  }, [readAt, b]);

  const search = useCallback(async () => {
    const q = query.trim();
    if (!q || !uri || scanning) {
      return;
    }
    cancelScan.current = false;
    setScanning(true);
    setHits([]);
    const lower = q.toLowerCase();
    const overlap = q.length * 4;
    const found: Hit[] = [];
    let pos = 0;
    try {
      while (pos < size && !cancelScan.current && found.length < MAX_HITS) {
        const len = Math.min(SCAN_STEP + overlap, size - pos);
        const text = await RNFS.read(uri, len, pos, 'utf8');
        const low = text.toLowerCase();
        let from = 0;
        while (found.length < MAX_HITS) {
          const idx = low.indexOf(lower, from);
          if (idx === -1 || idx >= SCAN_STEP) {
            break;
          }
          const start = Math.max(0, idx - 80);
          found.push({
            offset: pos + utf8Len(text.slice(0, idx)),
            snippet: text
              .slice(start, idx + q.length + 120)
              .replace(/\s+/g, ' '),
          });
          from = idx + q.length;
        }
        pos += SCAN_STEP;
        setScanProgress(Math.min(1, pos / size));
        setHits([...found]);
      }
    } catch (e) {
      Alert.alert(b.searchStoppedTitle, (e as Error).message);
    } finally {
      setScanning(false);
    }
  }, [query, uri, size, scanning, b]);

  // Tell the coding screen what excerpt to hand the model. Only the slice on
  // screen and the search snippets are ever sent, never the whole file.
  useEffect(() => {
    const parts: string[] = [];
    if (useSlice && chunk) {
      parts.push(`[${name}, from byte ${offset} of ${size}]\n${chunk}`);
    }
    if (useHits && hits.length) {
      parts.push(
        hits
          .slice(0, 8)
          .map(h => `[match at byte ${h.offset}] ${h.snippet}`)
          .join('\n---\n'),
      );
    }
    onContext(parts.join('\n=====\n'), name);
  }, [useSlice, useHits, chunk, hits, name, offset, size, onContext]);

  const pct = size ? Math.round((offset / size) * 1000) / 10 : 0;
  const box = {backgroundColor: c.surface, borderRadius: 8, padding: 10};

  return (
    <View style={{gap: 10, paddingHorizontal: 12, paddingBottom: 8}}>
      <Button mode="contained" onPress={chooseFile}>
        {uri ? b.chooseAnother : b.chooseFile}
      </Button>
      {!uri && <Text style={{color: c.onSurfaceVariant}}>{b.intro}</Text>}

      {!!uri && (
        <>
          <Text style={{color: c.onBackground}}>
            {t(b.status, {name, size: fmtSize(size), percent: pct})}
          </Text>

          <View style={{flexDirection: 'row', gap: 8}}>
            <Button
              compact
              mode="outlined"
              onPress={() => readAt(uri, size, offset - CHUNK_BYTES)}>
              {b.previous}
            </Button>
            <Button
              compact
              mode="outlined"
              onPress={() => readAt(uri, size, offset + CHUNK_BYTES)}>
              {b.next}
            </Button>
            <TextInput
              dense
              mode="outlined"
              style={{flex: 1}}
              placeholder={b.goTo}
              keyboardType="numeric"
              value={jump}
              onChangeText={setJump}
              onSubmitEditing={() => {
                const v = parseFloat(jump);
                if (!isNaN(v)) {
                  readAt(
                    uri,
                    size,
                    Math.floor((Math.min(100, Math.max(0, v)) / 100) * size),
                  );
                }
              }}
            />
          </View>

          <View style={box}>
            <Text selectable style={{color: c.onSurface, fontSize: 12}}>
              {chunk}
            </Text>
          </View>

          <View style={{flexDirection: 'row', gap: 8}}>
            <TextInput
              dense
              mode="outlined"
              style={{flex: 1}}
              placeholder={b.searchPlaceholder}
              value={query}
              onChangeText={setQuery}
              onSubmitEditing={search}
            />
            {scanning ? (
              <Button
                mode="outlined"
                onPress={() => (cancelScan.current = true)}>
                {b.stop}
              </Button>
            ) : (
              <Button mode="contained" onPress={search}>
                {b.search}
              </Button>
            )}
          </View>
          {(scanning || scanProgress > 0) && (
            <ProgressBar progress={scanProgress} />
          )}
          {hits.map((h, i) => (
            <Button
              key={`${h.offset}-${i}`}
              mode="text"
              contentStyle={{justifyContent: 'flex-start'}}
              labelStyle={{textAlign: 'left', fontSize: 12}}
              onPress={() => readAt(uri, size, Math.max(0, h.offset - 400))}>
              {`${((h.offset / size) * 100).toFixed(1)}%  ${h.snippet}`}
            </Button>
          ))}
          <View style={{flexDirection: 'row', alignItems: 'center', gap: 8}}>
            <Switch value={useSlice} onValueChange={setUseSlice} />
            <Text style={{color: c.onSurface, flex: 1}}>{b.includeSlice}</Text>
          </View>
          <View style={{flexDirection: 'row', alignItems: 'center', gap: 8}}>
            <Switch value={useHits} onValueChange={setUseHits} />
            <Text style={{color: c.onSurface, flex: 1}}>
              {b.includeResults}
            </Text>
          </View>
        </>
      )}
      <Button compact onPress={onClose}>
        {b.detach}
      </Button>
    </View>
  );
};
