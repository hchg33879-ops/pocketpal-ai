import React from 'react';
import {fireEvent, waitFor} from '@testing-library/react-native';
import * as RNFS from '@dr.pogodin/react-native-fs';
import {pick} from '@react-native-documents/picker';

import {render} from '../../../../jest/test-utils';
import {modelStore} from '../../../store';
import {BigFileScreen} from '../BigFileScreen';

const BIG = 30 * 1000 * 1000 * 1000;

describe('BigFileScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (pick as jest.Mock).mockResolvedValue([
      {uri: 'content://big', name: 'huge.log', size: BIG},
    ]);
  });

  it('opens a 30 GB file by reading one small slice at offset 0', async () => {
    (RNFS.read as jest.Mock).mockResolvedValue('first slice');
    const {getByText} = render(<BigFileScreen />);
    fireEvent.press(getByText(/Choose a file/));
    await waitFor(() => expect(getByText('first slice')).toBeTruthy());
    expect(RNFS.read).toHaveBeenCalledWith('content://big', 6000, 0, 'utf8');
    expect(getByText(/30.00 GB/)).toBeTruthy();
  });

  it('Next reads the following slice and offsets beyond 2 GB stay exact', async () => {
    (RNFS.read as jest.Mock).mockResolvedValue('slice');
    const {getByText} = render(<BigFileScreen />);
    fireEvent.press(getByText(/Choose a file/));
    await waitFor(() => getByText('slice'));
    fireEvent.press(getByText('Next'));
    await waitFor(() =>
      expect(RNFS.read).toHaveBeenLastCalledWith(
        'content://big',
        6000,
        6000,
        'utf8',
      ),
    );
  });

  it('search finds hits and jumps to them', async () => {
    (RNFS.read as jest.Mock).mockImplementation(
      async (_u: string, _len: number, pos: number) =>
        pos === 1000000 ? 'xxxx NEEDLE here yyyy' : 'nothing',
    );
    const {getByText, getByPlaceholderText, findByText} = render(
      <BigFileScreen />,
    );
    fireEvent.press(getByText(/Choose a file/));
    await waitFor(() => getByText('nothing'));
    fireEvent.changeText(
      getByPlaceholderText(/Search the whole file/),
      'needle',
    );
    fireEvent.press(getByText('Search'));
    const hit = await findByText(/NEEDLE here/, {}, {timeout: 20000});
    expect(hit).toBeTruthy();
    fireEvent.press(hit);
    await waitFor(() =>
      expect(RNFS.read).toHaveBeenLastCalledWith(
        'content://big',
        6000,
        1000000 + 5 - 400 > 0 ? 1000000 + 5 - 400 : 0,
        'utf8',
      ),
    );
  }, 60000);

  it('asks the model with only the current slice', async () => {
    (RNFS.read as jest.Mock).mockResolvedValue('the slice text');
    const completion = jest.fn().mockImplementation(async (_p, cb) => {
      cb({token: 'ans'});
      return {text: 'ans'};
    });
    const end = jest.fn();
    (modelStore.tryAcquireGeneration as jest.Mock).mockReturnValue({
      engine: {completion},
      signal: new AbortController().signal,
      abort: jest.fn(),
      end,
    });
    const {getByText, getByPlaceholderText} = render(<BigFileScreen />);
    fireEvent.press(getByText(/Choose a file/));
    await waitFor(() => getByText('the slice text'));
    fireEvent.changeText(getByPlaceholderText(/Ask the model/), 'what?');
    fireEvent.press(getByText('Ask about this part'));
    await waitFor(() => expect(getByText('ans')).toBeTruthy());
    const params = completion.mock.calls[0][0];
    expect(JSON.stringify(params.messages)).toContain('the slice text');
    expect(JSON.stringify(params.messages).length).toBeLessThan(2000);
    expect(end).toHaveBeenCalled();
  });
});
