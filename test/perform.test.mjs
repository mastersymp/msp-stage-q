import test from 'node:test';
import assert from 'node:assert/strict';
import { ACTIONS } from '../renderer/keymap.js';
import { PERFORM_ACTIONS } from '../renderer/perform.js';

test('every shortcut is either allowed in Perform or known to edit the show or leave it', () => {
  // A new shortcut has to be put on one side on purpose: add it here, or to PERFORM_ACTIONS.
  const locked = ['moveCueUp', 'moveCueDown', 'duplicateCue', 'deleteItem', 'toggleInfo', 'addLook', 'record',
    'nudgeLeft', 'nudgeRight', 'nudgeLeftBig', 'nudgeRightBig', 'undo', 'redo', 'sandbox', 'tabScenes', 'tabStage', 'tabPatch', 'tabSettings'];
  assert.deepEqual([...PERFORM_ACTIONS, ...locked].sort(), ACTIONS.map((a) => a.id).sort());
});
