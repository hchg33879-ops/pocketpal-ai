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
    const {getByText} = render(<VibeCodeScreen />);
    expect(getByText(/Download Qwen2.5-Coder-3B.*2.1 GB/)).toBeTruthy();
    expect(getByText(/Download Qwen2.5-Coder-7B.*4.7 GB/)).toBeTruthy();
    expect(getByText(/Download Qwen2.5-Coder-14B.*9.0 GB/)).toBeTruthy();
    expect(getByText(/Download Qwen2.5-Coder-32B.*19.9 GB/)).toBeTruthy();
    expect(getByText(/minute or two and the phone will heat up/)).toBeTruthy();
    expect(getByText(/15 minutes or more/)).toBeTruthy();
  });

  it('download button hands the right HF file to the model store', () => {
    const {getByText} = render(<VibeCodeScreen />);
    fireEvent.press(getByText(/Download Qwen2.5-Coder-3B/));
    const [hf, file] = (modelStore.downloadHFModel as jest.Mock).mock.calls[0];
    expect(hf.id).toBe('Qwen/Qwen2.5-Coder-3B-Instruct-GGUF');
    expect(file.rfilename).toBe('qwen2.5-coder-3b-instruct-q4_k_m.gguf');
    expect(file.url).toBe(
      'https://huggingface.co/Qwen/Qwen2.5-Coder-3B-Instruct-GGUF/resolve/main/qwen2.5-coder-3b-instruct-q4_k_m.gguf',
    );
  });

  it('shows progress for an active download and Load for a finished one', () => {
    const id7 =
      'Qwen/Qwen2.5-Coder-7B-Instruct-GGUF/qwen2.5-coder-7b-instruct-q4_k_m.gguf';
    const id3 =
      'Qwen/Qwen2.5-Coder-3B-Instruct-GGUF/qwen2.5-coder-3b-instruct-q4_k_m.gguf';
    (modelStore as any).models = [
      {id: id7, isDownloaded: false},
      {id: id3, isDownloaded: true},
    ];
    jest
      .spyOn(modelStore, 'activeDownloads', 'get')
      .mockReturnValue([{modelId: id7, progress: 42}] as any);
    const {getByText, queryByText} = render(<VibeCodeScreen />);
    expect(getByText(/7B.*downloading 42%/)).toBeTruthy();
    expect(getByText(/Load Qwen2.5-Coder-3B/)).toBeTruthy();
    expect(queryByText(/Download Qwen2.5-Coder-7B/)).toBeNull();
    expect(getByText(/Download Qwen2.5-Coder-14B/)).toBeTruthy();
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
});
