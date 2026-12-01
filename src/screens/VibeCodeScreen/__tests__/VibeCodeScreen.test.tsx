import React from 'react';
import {fireEvent, waitFor} from '@testing-library/react-native';

import {render} from '../../../../jest/test-utils';
import {modelStore} from '../../../store';
import {VibeCodeScreen} from '../VibeCodeScreen';

describe('VibeCodeScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (modelStore as any).context = undefined;
  });

  it('offers all four coder models with sizes and the heat notes', () => {
    const {getByText, getAllByText} = render(<VibeCodeScreen />);
    expect(getByText(/Download Qwen3.6-27B Q4_K_M.*16.8 GB/)).toBeTruthy();
    expect(getByText(/Download Qwen3.5-4B Q4_K_M.*3.0 GB/)).toBeTruthy();
    expect(getByText(/Download Qwen3.5-9B Q4_K_M.*6.2 GB/)).toBeTruthy();
    expect(getByText(/Download Qwen2.5-Coder-7B Q4_K_M.*4.7 GB/)).toBeTruthy();
    expect(getByText(/Download Qwen2.5-Coder-32B Q2_K.*12.3 GB/)).toBeTruthy();
    expect(getByText(/Download Qwen2.5-Coder-14B Q4_K_M.*9.0 GB/)).toBeTruthy();
    expect(
      getByText(/Download Qwen2.5-Coder-32B Q4_K_M.*19.9 GB/),
    ).toBeTruthy();
    expect(
      getAllByText(/minute or two and the phone will heat up/),
    ).toBeTruthy();
    expect(getAllByText(/15 minutes or more/)).toBeTruthy();
  });

  it('download button hands the right HF file to the model store', () => {
    const {getByText} = render(<VibeCodeScreen />);
    fireEvent.press(getByText(/Download Qwen3.5-4B Q4_K_M/));
    const [hf, file] = (modelStore.downloadHFModel as jest.Mock).mock.calls[0];
    expect(hf.id).toBe('bartowski/Qwen_Qwen3.5-4B-GGUF');
    expect(file.rfilename).toBe('Qwen_Qwen3.5-4B-Q4_K_M.gguf');
    expect(file.url).toBe(
      'https://huggingface.co/bartowski/Qwen_Qwen3.5-4B-GGUF/resolve/main/Qwen_Qwen3.5-4B-Q4_K_M.gguf',
    );
  });

  it('shows progress for an active download and Load for a finished one', () => {
    const id7 =
      'Qwen/Qwen2.5-Coder-7B-Instruct-GGUF/qwen2.5-coder-7b-instruct-q4_k_m.gguf';
    const id3 = 'bartowski/Qwen_Qwen3.5-4B-GGUF/Qwen_Qwen3.5-4B-Q4_K_M.gguf';
    (modelStore as any).models = [
      {id: id7, isDownloaded: false},
      {id: id3, isDownloaded: true},
    ];
    jest
      .spyOn(modelStore, 'activeDownloads', 'get')
      .mockReturnValue([{modelId: id7, progress: 42}] as any);
    const {getByText, queryByText} = render(<VibeCodeScreen />);
    expect(getByText(/7B Q4_K_M.*downloading 42%/)).toBeTruthy();
    expect(getByText(/Load Qwen3.5-4B/)).toBeTruthy();
    expect(queryByText(/Download Qwen2.5-Coder-7B Q4_K_M/)).toBeNull();
    expect(getByText(/Download Qwen2.5-Coder-14B Q4_K_M/)).toBeTruthy();
  });

  it('streams code from the model and shows the preview', async () => {
    (modelStore as any).context = {};
    const reply = 'Here:\n```html\n<h1>Hi</h1>\n```\nDone.';
    const completion = jest.fn().mockImplementation(async (_p, cb) => {
      cb({token: reply});
      return {text: reply};
    });
    const end = jest.fn();
    (modelStore.tryAcquireGeneration as jest.Mock).mockReturnValue({
      engine: {completion},
      signal: new AbortController().signal,
      abort: jest.fn(),
      end,
    });
    const {getByText, getByPlaceholderText, queryByText} = render(
      <VibeCodeScreen />,
    );
    fireEvent.changeText(
      getByPlaceholderText(/Describe what to build/),
      'a hello page',
    );
    fireEvent.press(getByText('Build it'));
    await waitFor(() => expect(getByText('Preview')).toBeTruthy());
    expect(completion).toHaveBeenCalled();
    expect(end).toHaveBeenCalled();
    expect(queryByText('Update')).toBeTruthy();
  });

  it('attaches a big file and sends only a slice of it with the prompt', async () => {
    const {pick} = require('@react-native-documents/picker');
    const RNFS = require('@dr.pogodin/react-native-fs');
    (pick as jest.Mock).mockResolvedValue([
      {uri: 'content://big', name: 'huge.log', size: 30e9},
    ]);
    (RNFS.read as jest.Mock).mockResolvedValue('the slice text');
    const completion = jest.fn().mockResolvedValue({
      text: '```html\n<p>ok</p>\n```',
    });
    (modelStore.tryAcquireGeneration as jest.Mock).mockReturnValue({
      engine: {completion},
      signal: new AbortController().signal,
      abort: jest.fn(),
      end: jest.fn(),
    });
    (modelStore as any).context = {};
    const {getByText, getByPlaceholderText} = render(<VibeCodeScreen />);
    fireEvent.press(getByText('Attach big file'));
    fireEvent.press(getByText(/Choose a file/));
    await waitFor(() => getByText('the slice text'));
    fireEvent.changeText(getByPlaceholderText(/Describe/), 'make a chart');
    fireEvent.press(getByText(/Build it/));
    await waitFor(() => expect(completion).toHaveBeenCalled());
    const msgs = JSON.stringify(completion.mock.calls[0][0].messages);
    expect(msgs).toContain('the slice text');
    expect(msgs.length).toBeLessThan(6000);
  });
});
