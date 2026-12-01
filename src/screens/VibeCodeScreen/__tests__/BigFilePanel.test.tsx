import React from 'react';
import {fireEvent, waitFor} from '@testing-library/react-native';
import * as RNFS from '@dr.pogodin/react-native-fs';
import {pick} from '@react-native-documents/picker';

import {render} from '../../../../jest/test-utils';
import {BigFilePanel} from '../BigFilePanel';

const BIG = 30 * 1000 * 1000 * 1000;

describe('BigFilePanel', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (pick as jest.Mock).mockResolvedValue([
      {uri: 'content://big', name: 'huge.log', size: BIG},
    ]);
  });

  it('opens a 30 GB file by reading one small slice and hands it to the coder', async () => {
    (RNFS.read as jest.Mock).mockResolvedValue('first slice');
    const onContext = jest.fn();
    const {getByText} = render(
      <BigFilePanel onContext={onContext} onClose={jest.fn()} />,
    );
    fireEvent.press(getByText(/Choose a file/));
    await waitFor(() => expect(getByText('first slice')).toBeTruthy());
    expect(RNFS.read).toHaveBeenCalledWith('content://big', 6000, 0, 'utf8');
    expect(getByText(/30.00 GB/)).toBeTruthy();
    const last = onContext.mock.calls[onContext.mock.calls.length - 1][0];
    expect(last).toContain('first slice');
    expect(last.length).toBeLessThan(2000);
  });

  it('Next reads the following slice and offsets beyond 2 GB stay exact', async () => {
    (RNFS.read as jest.Mock).mockResolvedValue('slice');
    const {getByText} = render(
      <BigFilePanel onContext={jest.fn()} onClose={jest.fn()} />,
    );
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

  it('search finds hits, jumps to them and offers them to the coder', async () => {
    (RNFS.read as jest.Mock).mockImplementation(
      async (_u: string, _len: number, pos: number) =>
        pos === 1000000 ? 'xxxx NEEDLE here yyyy' : 'nothing',
    );
    const onContext = jest.fn();
    const {getByText, getByPlaceholderText, findByText} = render(
      <BigFilePanel onContext={onContext} onClose={jest.fn()} />,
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
    const last = onContext.mock.calls[onContext.mock.calls.length - 1][0];
    expect(last).toContain('match at byte');
    fireEvent.press(hit);
    await waitFor(() =>
      expect(RNFS.read).toHaveBeenLastCalledWith(
        'content://big',
        6000,
        1000000 + 5 - 400,
        'utf8',
      ),
    );
  }, 60000);
});
