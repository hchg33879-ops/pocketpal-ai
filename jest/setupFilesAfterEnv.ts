/**
 * Jest setup file for test lifecycle hooks
 * This runs after the test environment is set up, so lifecycle hooks like afterEach are available
 */

import {mockModelStore} from '../__mocks__/stores/modelStore';

beforeEach(() => {
  mockModelStore.resetGenerationSlot();
});

afterEach(() => {
  // Clear all timers to prevent memory leaks
  jest.clearAllTimers();

  // Clear all mocks to prevent state leakage between tests
  jest.clearAllMocks();
});

afterAll(() => {
  // Restore real timers after all tests complete
  jest.useRealTimers();

  // Clear all remaining timers
  jest.clearAllTimers();
});

// The app defaults to Arabic until the user picks a language. The existing
// suites assert English copy, so pin English for every test.
beforeEach(() => {
  try {
    const {uiStore} = require('../src/store/UIStore');
    uiStore.setLanguage?.('en');
  } catch {}
});
