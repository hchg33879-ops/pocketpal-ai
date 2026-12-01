import React, {useCallback, useRef, useState} from 'react';
import {Alert, ScrollView, View} from 'react-native';

import {observer} from 'mobx-react';
import {Button, ProgressBar, Text, TextInput} from 'react-native-paper';
import {SafeAreaView} from 'react-native-safe-area-context';
import * as RNFS from '@dr.pogodin/react-native-fs';
import {
  pick,
  types,
  isErrorWithCode,
  errorCodes,
} from '@react-native-documents/picker';

import {useTheme} from '../../hooks';
import {modelStore} from '../../store';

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

export const BigFileScreen: React.FC = observer(() => {
  const theme = useTheme();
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
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');
  const [busy, setBusy] = useState(false);
  const cancelScan = useRef(false);
  const leaseRef =
    useRef<ReturnType<typeof modelStore.tryAcquireGeneration>>(null);

  const readAt = useCallback(async (u: string, total: number, pos: number) => {
    const p = Math.max(0, Math.min(pos, Math.max(0, total - 1)));
    try {
      const text = await RNFS.read(u, CHUNK_BYTES, p, 'utf8');
      setOffset(p);
      setChunk(text);
    } catch (e) {
      Alert.alert('Could not read the file', (e as Error).message);
    }
  }, []);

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
      setAnswer('');
      setScanProgress(0);
      await readAt(f.uri, total, 0);
    } catch (err) {
      if (isErrorWithCode(err) && err.code === errorCodes.OPERATION_CANCELED) {
        return;
      }
      Alert.alert('Could not open the file', (err as Error).message);
    }
  }, [readAt]);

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
      Alert.alert('Search stopped', (e as Error).message);
    } finally {
      setScanning(false);
    }
  }, [query, uri, size, scanning]);

  const ask = useCallback(
    async (context: string) => {
      const q = question.trim();
      if (!q || busy) {
        return;
      }
      const lease = modelStore.tryAcquireGeneration();
      if (!lease) {
        Alert.alert(
          'Model not ready',
          'Load a model first (Vibe Code tab or Models tab).',
        );
        return;
      }
      leaseRef.current = lease;
      setBusy(true);
      setAnswer('');
      let acc = '';
      const onAbort = () => {
        try {
          modelStore.context?.stopCompletion();
        } catch {}
      };
      lease.signal.addEventListener('abort', onAbort, {once: true});
      try {
        await lease.engine.completion(
          {
            messages: [
              {
                role: 'system',
                content:
                  'You answer questions using only the file excerpt the user gives. If the excerpt does not contain the answer, say so.',
              },
              {
                role: 'user',
                content: `File excerpt:\n"""\n${context}\n"""\n\nQuestion: ${q}`,
              },
            ],
            temperature: 0.2,
            n_predict: 800,
            stop: ['<|im_end|>', '<|endoftext|>'],
            enable_thinking: false,
          } as any,
          (data: any) => {
            if (data.token) {
              acc += data.token;
              setAnswer(acc);
            }
          },
        );
      } catch (e) {
        Alert.alert('Generation failed', (e as Error).message);
      } finally {
        lease.signal.removeEventListener('abort', onAbort);
        lease.end();
        setBusy(false);
      }
    },
    [question, busy],
  );

  const pct = size ? Math.round((offset / size) * 1000) / 10 : 0;
  const box = {backgroundColor: c.surface, borderRadius: 8, padding: 10};

  return (
    <SafeAreaView
      edges={['bottom']}
      style={{flex: 1, backgroundColor: c.background}}>
      <ScrollView
        contentContainerStyle={{padding: 12, gap: 12}}
        keyboardShouldPersistTaps="handled">
        <Button mode="contained" onPress={chooseFile}>
          {uri ? 'Choose another file' : 'Choose a file (up to 30 GB and more)'}
        </Button>
        {!uri && (
          <Text style={{color: c.onSurfaceVariant}}>
            The file is not copied and not loaded into memory. The app reads
            small parts of it on demand, and the model works on one part at a
            time.
          </Text>
        )}

        {!!uri && (
          <>
            <Text style={{color: c.onBackground}}>
              {name} · {fmtSize(size)} · at {pct}%
            </Text>

            <View style={{flexDirection: 'row', gap: 8}}>
              <Button
                compact
                mode="outlined"
                onPress={() => readAt(uri, size, offset - CHUNK_BYTES)}>
                Previous
              </Button>
              <Button
                compact
                mode="outlined"
                onPress={() => readAt(uri, size, offset + CHUNK_BYTES)}>
                Next
              </Button>
              <TextInput
                dense
                mode="outlined"
                style={{flex: 1}}
                placeholder="Go to %"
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
                placeholder="Search the whole file for..."
                value={query}
                onChangeText={setQuery}
                onSubmitEditing={search}
              />
              {scanning ? (
                <Button
                  mode="outlined"
                  onPress={() => (cancelScan.current = true)}>
                  Stop
                </Button>
              ) : (
                <Button mode="contained" onPress={search}>
                  Search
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

            <TextInput
              mode="outlined"
              multiline
              placeholder="Ask the model about this part..."
              value={question}
              onChangeText={setQuestion}
              style={{maxHeight: 120}}
            />
            <View style={{flexDirection: 'row', gap: 8}}>
              <Button
                mode="contained"
                disabled={busy || !chunk}
                onPress={() => ask(chunk)}>
                Ask about this part
              </Button>
              {hits.length > 0 && (
                <Button
                  mode="outlined"
                  disabled={busy}
                  onPress={() =>
                    ask(
                      hits
                        .slice(0, 8)
                        .map(h => h.snippet)
                        .join('\n---\n'),
                    )
                  }>
                  Ask about search results
                </Button>
              )}
              {busy && (
                <Button onPress={() => leaseRef.current?.abort()}>Stop</Button>
              )}
            </View>
            {!!answer && (
              <View style={box}>
                <Text selectable style={{color: c.onSurface}}>
                  {answer}
                </Text>
              </View>
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
});
