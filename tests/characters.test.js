const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./helpers/load');
const g = load('src/logic/Validate.gs', 'src/ui/assets/Characters.html');

test('every CHARACTER_ID has SVG artwork and a Thai label', () => {
  for (const id of g.CHARACTER_IDS) {
    assert.match(g.CHARACTERS[id] || '', /^<svg[\s\S]*<\/svg>$/, id);
    assert.ok(g.CHARACTER_LABELS[id], id);
  }
});
