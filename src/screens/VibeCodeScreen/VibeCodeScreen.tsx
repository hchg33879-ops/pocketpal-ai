import React, {useCallback, useMemo, useRef, useState} from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  View,
} from 'react-native';

import {observer} from 'mobx-react';
import {
  Button,
  ProgressBar,
  SegmentedButtons,
  Text,
  TextInput,
} from 'react-native-paper';
import {SafeAreaView} from 'react-native-safe-area-context';
import {WebView} from 'react-native-webview';
import Clipboard from '@react-native-clipboard/clipboard';
import CodeHighlighter from 'react-native-code-highlighter';
import {atomOneDark} from 'react-syntax-highlighter/dist/esm/styles/hljs';

import {useTheme} from '../../hooks';
import {modelStore} from '../../store';
import {wrapDocument} from '../../components/HtmlPreviewBubble';
import {HuggingFaceModel, ModelFile} from '../../utils/types';

// Coder models. Open-source GGUF files on Hugging Face. The app downloads them
// by itself from inside this screen, with one tap.
const CODER_OPTIONS = [
  {
    key: '3b',
    label: 'Qwen2.5-Coder-3B (faster)',
    repo: 'Qwen/Qwen2.5-Coder-3B-Instruct-GGUF',
    file: 'qwen2.5-coder-3b-instruct-q4_k_m.gguf',
    size: 2104932800,
    params: 3397103616,
  },
  {
    key: '7b',
    label: 'Qwen2.5-Coder-7B (better quality)',
    repo: 'Qwen/Qwen2.5-Coder-7B-Instruct-GGUF',
    file: 'qwen2.5-coder-7b-instruct-q4_k_m.gguf',
    size: 4683073536,
    params: 7615616512,
  },
  {
    key: '14b',
    label: 'Qwen2.5-Coder-14B (smartest, slow)',
    repo: 'Qwen/Qwen2.5-Coder-14B-Instruct-GGUF',
    file: 'qwen2.5-coder-14b-instruct-q4_k_m.gguf',
    size: 8988110272,
    params: 14770033664,
    note: 'Smartest option. Each reply can take a minute or two and the phone will heat up.',
  },
  {
    key: '32b',
    label: 'Qwen2.5-Coder-32B (experimental, very slow)',
    repo: 'Qwen/Qwen2.5-Coder-32B-Instruct-GGUF',
    file: 'qwen2.5-coder-32b-instruct-q4_k_m.gguf',
    size: 19851335872,
    params: 32763876352,
    note: 'Experimental. A reply can take 15 minutes or more, the phone will get very hot, and it may not load at all if memory runs out.',
  },
] as Array<{
  key: string;
  label: string;
  repo: string;
  file: string;
  size: number;
  params: number;
  note?: string;
}>;
const optId = (o: (typeof CODER_OPTIONS)[number]) => `${o.repo}/${o.file}`;
const optUrl = (o: (typeof CODER_OPTIONS)[number]) =>
  `https://huggingface.co/${o.repo}/resolve/main/${o.file}`;
const gb = (n: number) => `${(n / 1e9).toFixed(1)} GB`;

const SYSTEM_PROMPT =
  'You are an expert front-end developer inside a mobile app. The user describes an app, game or page. ' +
  'Reply with ONE complete, self-contained HTML file (inline CSS and JavaScript, no external libraries, ' +
  'no network requests, mobile friendly, touch friendly). Put it in a single ```html code block. ' +
  'When the user asks for a change, return the full updated file. After the code block write at most one short sentence.';

type Msg = {role: 'system' | 'user' | 'assistant'; content: string};

function extractHtml(text: string): {code: string; complete: boolean} {
  const open = text.indexOf('```');
  if (open === -1) {
    const looksLikeHtml = /<(!doctype|html|body|div|canvas|style|script)/i.test(
      text,
    );
    return {code: looksLikeHtml ? text : '', complete: false};
  }
  const afterOpen = text.indexOf('\n', open);
  if (afterOpen === -1) {
    return {code: '', complete: false};
  }
  const rest = text.slice(afterOpen + 1);
  const close = rest.indexOf('```');
  if (close === -1) {
    return {code: rest, complete: false};
  }
  return {code: rest.slice(0, close).trim(), complete: true};
}

export const VibeCodeScreen: React.FC = observer(() => {
  const theme = useTheme();
  const [prompt, setPrompt] = useState('');
  const [code, setCode] = useState('');
  const [tab, setTab] = useState<'preview' | 'code'>('preview');
  const [busy, setBusy] = useState(false);
  const [loadingModel, setLoadingModel] = useState(false);
  const [previewKey, setPreviewKey] = useState(0);
  const history = useRef<Msg[]>([]);
  const leaseRef =
    useRef<ReturnType<typeof modelStore.tryAcquireGeneration>>(null);

  const ready = !!modelStore.context && !modelStore.isContextLoading;

  const downloadCoder = useCallback(
    async (o: (typeof CODER_OPTIONS)[number]) => {
      const modelFile = {
        rfilename: o.file,
        url: optUrl(o),
        size: o.size,
      } as ModelFile;
      const hfModel = {
        id: o.repo,
        author: 'Qwen',
        url: `https://huggingface.co/${o.repo}`,
        specs: {gguf: {total: o.params}},
        siblings: [] as ModelFile[],
      } as HuggingFaceModel;
      await modelStore.downloadHFModel(hfModel, modelFile);
    },
    [],
  );

  const loadCoder = useCallback(async (o: (typeof CODER_OPTIONS)[number]) => {
    const model = modelStore.models.find(m => m.id === optId(o));
    if (!model) {
      return;
    }
    try {
      setLoadingModel(true);
      await modelStore.initContext(model);
    } catch (e) {
      Alert.alert('Could not load the model', (e as Error).message);
    } finally {
      setLoadingModel(false);
    }
  }, []);

  const stop = useCallback(() => {
    leaseRef.current?.abort();
  }, []);

  const generate = useCallback(async () => {
    const text = prompt.trim();
    if (!text || busy) {
      return;
    }
    const lease = modelStore.tryAcquireGeneration();
    if (!lease) {
      Alert.alert(
        'Model is busy or not loaded',
        'Load a model first, or wait for the current reply to finish.',
      );
      return;
    }
    leaseRef.current = lease;
    const userContent = code
      ? `Current code:\n\`\`\`html\n${code}\n\`\`\`\n\nChange request: ${text}`
      : text;
    const messages: Msg[] = [
      {role: 'system', content: SYSTEM_PROMPT},
      {role: 'user', content: userContent},
    ];
    setBusy(true);
    setTab('code');
    let acc = '';
    const onAbort = () => {
      try {
        modelStore.context?.stopCompletion();
      } catch {}
    };
    lease.signal.addEventListener('abort', onAbort, {once: true});
    try {
      const result = await lease.engine.completion(
        {
          messages,
          temperature: 0.3,
          top_p: 0.9,
          top_k: 40,
          n_predict: 3000,
          stop: ['<|im_end|>', '<|endoftext|>'],
          enable_thinking: false,
        } as any,
        (data: any) => {
          if (data.token) {
            acc += data.token;
            const {code: partial} = extractHtml(acc);
            if (partial) {
              setCode(partial);
            }
          }
        },
      );
      const finalText = result?.text || acc;
      const {code: finalCode} = extractHtml(finalText);
      if (finalCode) {
        setCode(finalCode);
        history.current = [];
        setPreviewKey(k => k + 1);
        setTab('preview');
      } else {
        Alert.alert(
          'No code came back',
          'Try describing it again with more detail.',
        );
      }
      setPrompt('');
    } catch (e) {
      Alert.alert('Generation failed', (e as Error).message);
    } finally {
      lease.signal.removeEventListener('abort', onAbort);
      lease.end();
      setBusy(false);
    }
  }, [prompt, busy, code]);

  const wrapped = useMemo(() => (code ? wrapDocument(code) : ''), [code]);

  const c = theme.colors;
  return (
    <SafeAreaView
      edges={['bottom']}
      style={{flex: 1, backgroundColor: c.background}}>
      <KeyboardAvoidingView
        style={{flex: 1}}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {!ready && (
          <View style={{padding: 16, gap: 8}}>
            <Text variant="titleMedium" style={{color: c.onBackground}}>
              Vibe Code
            </Text>
            <Text style={{color: c.onBackground}}>
              Describe an app or a game and the model on your phone writes it.
              Everything runs offline.
            </Text>
            {CODER_OPTIONS.map(o => {
              const m = modelStore.models.find(x => x.id === optId(o));
              const done = !!m?.isDownloaded;
              const active = modelStore.activeDownloads.find(
                d => d.modelId === optId(o),
              );
              const dl = !!active && !done;
              const prog = active ? active.progress / 100 : 0;
              return (
                <View key={o.key} style={{gap: 6}}>
                  {!!o.note && (
                    <Text style={{color: c.onSurfaceVariant, fontSize: 12}}>
                      {o.note}
                    </Text>
                  )}
                  {dl ? (
                    <>
                      <Text style={{color: c.onBackground}}>
                        {o.label}: downloading {Math.round(prog * 100)}%
                      </Text>
                      <ProgressBar progress={prog} />
                    </>
                  ) : done ? (
                    <Button
                      mode="contained"
                      loading={loadingModel}
                      disabled={loadingModel}
                      onPress={() => loadCoder(o)}>
                      {`Load ${o.label}`}
                    </Button>
                  ) : (
                    <Button
                      mode="contained-tonal"
                      onPress={() => downloadCoder(o)}>
                      {`Download ${o.label} (${gb(o.size)})`}
                    </Button>
                  )}
                </View>
              );
            })}
            <Text style={{color: c.onSurfaceVariant}}>
              You can also pick any other model in the Models tab, then come
              back here.
            </Text>
          </View>
        )}

        <View style={{flex: 1}}>
          {code ? (
            <>
              <SegmentedButtons
                style={{marginHorizontal: 12, marginTop: 8}}
                value={tab}
                onValueChange={v => setTab(v as 'preview' | 'code')}
                buttons={[
                  {value: 'preview', label: 'Preview'},
                  {value: 'code', label: 'Code'},
                ]}
              />
              {tab === 'preview' ? (
                <View
                  style={{
                    flex: 1,
                    margin: 12,
                    borderRadius: 8,
                    overflow: 'hidden',
                  }}>
                  <WebView
                    key={previewKey}
                    source={{html: wrapped, baseUrl: 'about:blank'}}
                    javaScriptEnabled
                    originWhitelist={['about:blank']}
                    onShouldStartLoadWithRequest={req =>
                      req.url === 'about:blank'
                    }
                    style={{flex: 1, backgroundColor: '#fff'}}
                  />
                </View>
              ) : (
                <ScrollView style={{flex: 1, margin: 12}}>
                  <CodeHighlighter
                    hljsStyle={atomOneDark}
                    language="html"
                    textStyle={{fontSize: 12}}
                    scrollViewProps={{horizontal: true}}>
                    {code}
                  </CodeHighlighter>
                </ScrollView>
              )}
              <View
                style={{flexDirection: 'row', gap: 8, paddingHorizontal: 12}}>
                <Button compact onPress={() => Clipboard.setString(code)}>
                  Copy code
                </Button>
                <Button compact onPress={() => setPreviewKey(k => k + 1)}>
                  Reload
                </Button>
                <Button
                  compact
                  onPress={() => {
                    setCode('');
                    history.current = [];
                  }}>
                  New
                </Button>
              </View>
            </>
          ) : (
            <View style={{flex: 1, justifyContent: 'center', padding: 24}}>
              <Text style={{color: c.onSurfaceVariant, textAlign: 'center'}}>
                {busy
                  ? 'Writing code...'
                  : 'Your app preview will show up here.'}
              </Text>
            </View>
          )}
        </View>

        <View style={{padding: 12, gap: 8}}>
          <TextInput
            mode="outlined"
            multiline
            value={prompt}
            onChangeText={setPrompt}
            placeholder={
              code ? 'Ask for a change...' : 'Describe what to build...'
            }
            style={{maxHeight: 120}}
          />
          {busy ? (
            <Button mode="outlined" onPress={stop}>
              Stop
            </Button>
          ) : (
            <Button
              mode="contained"
              disabled={!ready || !prompt.trim()}
              onPress={generate}>
              {code ? 'Update' : 'Build it'}
            </Button>
          )}
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
});
