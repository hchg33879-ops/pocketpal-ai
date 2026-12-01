import React, {useCallback, useContext, useMemo, useRef, useState} from 'react';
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
  Snackbar,
  Text,
  TextInput,
} from 'react-native-paper';
import {SafeAreaView} from 'react-native-safe-area-context';
import {WebView} from 'react-native-webview';
import Clipboard from '@react-native-clipboard/clipboard';
import CodeHighlighter from 'react-native-code-highlighter';
import {atomOneDark} from 'react-syntax-highlighter/dist/esm/styles/hljs';

import {useTheme} from '../../hooks';
import {t} from '../../locales';
import {L10nContext} from '../../utils';
import {modelStore, uiStore} from '../../store';
import {wrapDocument} from '../../components/HtmlPreviewBubble';
import {BigFilePanel} from './BigFilePanel';
import {extractArtifact} from '../../utils/codeArtifact';
import {saveArtifact} from '../../utils/saveArtifact';
import {
  CODER_OPTIONS,
  CoderOption,
  coderId,
  coderPair,
} from '../../utils/coderModels';

const optId = coderId;
const gb = (n: number) => `${(n / 1e9).toFixed(1)} GB`;

const SYSTEM_PROMPT =
  'You are an expert front-end developer inside a mobile app. The user describes an app, game or page. ' +
  'Reply with ONE complete, self-contained HTML file (inline CSS and JavaScript, no external libraries, ' +
  'no network requests, mobile friendly, touch friendly). Put it in a single ```html code block. ' +
  'When the user asks for a change, return the full updated file. After the code block write at most one short sentence. ' +
  'If the user writes in Arabic, write all visible text of the app in Arabic and put dir="rtl" on the html element.';

type Msg = {role: 'system' | 'user' | 'assistant'; content: string};

export const VibeCodeScreen: React.FC = observer(() => {
  const theme = useTheme();
  const l10n = useContext(L10nContext);
  const v = l10n.vibeCode;
  const label = (o: CoderOption) => `${o.name} ${o.quant} (${v[o.tag]})`;
  const [prompt, setPrompt] = useState('');
  const [code, setCode] = useState('');
  const [tab, setTab] = useState<'preview' | 'code'>('preview');
  const [busy, setBusy] = useState(false);
  const [loadingModel, setLoadingModel] = useState(false);
  const [previewKey, setPreviewKey] = useState(0);
  const history = useRef<Msg[]>([]);
  const lastFlush = useRef(0);
  const stopped = useRef(false);
  const [savedMsg, setSavedMsg] = useState('');
  const leaseRef =
    useRef<ReturnType<typeof modelStore.tryAcquireGeneration>>(null);

  const ready = !!modelStore.context && !modelStore.isContextLoading;

  const downloadCoder = useCallback(async (o: CoderOption) => {
    const {hfModel, modelFile} = coderPair(o);
    await modelStore.downloadHFModel(hfModel, modelFile);
  }, []);

  const loadCoder = useCallback(
    async (o: CoderOption) => {
      const model = modelStore.models.find(m => m.id === optId(o));
      if (!model) {
        return;
      }
      try {
        setLoadingModel(true);
        await modelStore.initContext(model);
      } catch (e) {
        Alert.alert(v.loadFailedTitle, (e as Error).message);
      } finally {
        setLoadingModel(false);
      }
    },
    [v],
  );

  const [showFile, setShowFile] = useState(false);
  const [fileContext, setFileContext] = useState('');
  const onFileContext = useCallback((ctx: string) => setFileContext(ctx), []);

  const stop = useCallback(() => {
    stopped.current = true;
    leaseRef.current?.abort();
  }, []);

  const generate = useCallback(async () => {
    const text = prompt.trim();
    if (!text || busy) {
      return;
    }
    const lease = modelStore.tryAcquireGeneration();
    if (!lease) {
      Alert.alert(v.busyTitle, v.busyMessage);
      return;
    }
    leaseRef.current = lease;
    stopped.current = false;
    lastFlush.current = 0;
    const fileBlock =
      showFile && fileContext
        ? `${l10n.bigFile.fileNote}\n\"\"\"\n${fileContext}\n\"\"\"\n\n`
        : '';
    const userContent =
      fileBlock +
      (code
        ? `Current code:\n\`\`\`html\n${code}\n\`\`\`\n\nChange request: ${text}`
        : text);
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
            // Repaint the code view a few times a second rather than on every
            // token: the highlighter is the expensive part, and it still reads
            // as the code appearing line by line while the model writes.
            const now = Date.now();
            if (now - lastFlush.current >= 120) {
              lastFlush.current = now;
              const {code: partial} = extractArtifact(acc);
              if (partial) {
                setCode(partial);
              }
            }
          }
        },
      );
      const finalText = result?.text || acc;
      const artifact = extractArtifact(finalText);
      if (artifact.code) {
        setCode(artifact.code);
        history.current = [];
        setPreviewKey(k => k + 1);
        setTab('preview');
        if (uiStore.autoSaveCode && artifact.complete) {
          saveArtifact(artifact, text)
            .then(path => setSavedMsg(t(v.savedTo, {path})))
            .catch((e: Error) =>
              setSavedMsg(t(v.saveFailed, {error: e.message})),
            );
        }
      } else {
        Alert.alert(v.noCodeTitle, v.noCodeMessage);
      }
      setPrompt('');
    } catch (e) {
      // Stopping on purpose is not a failure: the code written so far stays
      // in the code view and the user can carry on from it.
      if (!stopped.current) {
        Alert.alert(v.genFailedTitle, (e as Error).message);
      }
    } finally {
      lease.signal.removeEventListener('abort', onAbort);
      lease.end();
      setBusy(false);
    }
  }, [prompt, busy, code, v, showFile, fileContext, l10n]);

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
              {v.title}
            </Text>
            <Text style={{color: c.onBackground}}>{v.intro}</Text>
            {CODER_OPTIONS.map(o => {
              const m = modelStore.models.find(x => x.id === optId(o));
              const done = !!m?.isDownloaded;
              const active = modelStore.activeDownloads.find(
                d => d.modelId === optId(o),
              );
              const verifying = modelStore.verifyingIds.includes(optId(o));
              const dl = !!active && !done && !verifying;
              const prog = active ? active.progress / 100 : 0;
              return (
                <View key={o.key} style={{gap: 6}}>
                  {o.key === 'q36-27b' && (
                    <Text style={{color: c.onSurfaceVariant, fontSize: 12}}>
                      {v.note27b}
                    </Text>
                  )}
                  {verifying ? (
                    <>
                      <Text style={{color: c.onBackground}}>
                        {t(v.verifying, {model: label(o)})}
                      </Text>
                      <ProgressBar indeterminate />
                    </>
                  ) : dl ? (
                    <>
                      <Text style={{color: c.onBackground}}>
                        {t(v.downloading, {
                          model: label(o),
                          percent: Math.round(prog * 100),
                        })}
                      </Text>
                      <ProgressBar progress={prog} />
                    </>
                  ) : done ? (
                    <Button
                      mode="contained"
                      loading={loadingModel}
                      disabled={loadingModel}
                      onPress={() => loadCoder(o)}>
                      {t(v.load, {model: label(o)})}
                    </Button>
                  ) : (
                    <Button
                      mode="contained-tonal"
                      onPress={() => downloadCoder(o)}>
                      {t(v.download, {model: label(o), size: gb(o.bytes)})}
                    </Button>
                  )}
                </View>
              );
            })}
            <Text style={{color: c.onSurfaceVariant}}>{v.otherModels}</Text>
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
                  {value: 'preview', label: v.previewTab},
                  {value: 'code', label: v.codeTab},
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
                <ScrollView style={{flex: 1, margin: 12, direction: 'ltr'}}>
                  <CodeHighlighter
                    hljsStyle={atomOneDark}
                    language="html"
                    textStyle={{
                      fontSize: 12,
                      // Code always reads left to right, even in the Arabic
                      // UI: left aligned, LTR base direction, monospace kept.
                      textAlign: 'left',
                      writingDirection: 'ltr',
                    }}
                    scrollViewProps={{
                      horizontal: true,
                      style: {direction: 'ltr'},
                      contentContainerStyle: {direction: 'ltr'},
                    }}>
                    {code}
                  </CodeHighlighter>
                </ScrollView>
              )}
              <View
                style={{flexDirection: 'row', gap: 8, paddingHorizontal: 12}}>
                <Button compact onPress={() => Clipboard.setString(code)}>
                  {v.copyCode}
                </Button>
                <Button compact onPress={() => setPreviewKey(k => k + 1)}>
                  {v.reload}
                </Button>
                <Button
                  compact
                  onPress={() => {
                    setCode('');
                    history.current = [];
                  }}>
                  {v.newProject}
                </Button>
              </View>
            </>
          ) : (
            <View style={{flex: 1, justifyContent: 'center', padding: 24}}>
              <Text style={{color: c.onSurfaceVariant, textAlign: 'center'}}>
                {busy ? v.writing : v.emptyHint}
              </Text>
            </View>
          )}
        </View>

        {showFile && (
          <BigFilePanel
            onContext={onFileContext}
            onClose={() => {
              setShowFile(false);
              setFileContext('');
            }}
          />
        )}
        <View style={{padding: 12, gap: 8}}>
          {!showFile && (
            <Button compact mode="outlined" onPress={() => setShowFile(true)}>
              {l10n.bigFile.attach}
            </Button>
          )}
          <TextInput
            mode="outlined"
            multiline
            value={prompt}
            onChangeText={setPrompt}
            placeholder={code ? v.changePlaceholder : v.promptPlaceholder}
            style={{maxHeight: 120}}
          />
          {busy ? (
            <Button mode="outlined" onPress={stop}>
              {v.stop}
            </Button>
          ) : (
            <Button
              mode="contained"
              disabled={!ready || !prompt.trim()}
              onPress={generate}>
              {code ? v.update : v.buildIt}
            </Button>
          )}
        </View>
      </KeyboardAvoidingView>
      <Snackbar
        visible={!!savedMsg}
        onDismiss={() => setSavedMsg('')}
        duration={8000}>
        {savedMsg}
      </Snackbar>
    </SafeAreaView>
  );
});
