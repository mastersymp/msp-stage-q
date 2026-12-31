// Builds the test version: npm run dist:test. The same app as package.json's "build", under
// another name and id, so it installs beside the released StageQ and never replaces it. It
// keeps its own settings, does not open .stageq files by itself, and never updates.
'use strict';

const { build, version } = require('../package.json');

const { fileAssociations, ...rest } = build;
// Count up for each test build of the same version, so two of them can be told apart.
const NUMBER = 4;
module.exports = {
  ...rest,
  appId: 'com.msp.stageq.test',
  productName: 'MSP StageQ Test',
  extraMetadata: { name: 'msp-stageq-test', productName: 'MSP StageQ Test', version: `${version}-${NUMBER}` }, // main.js knows it by this name
  dmg: { artifactName: 'MSP-StageQ-Test-${version}-mac-${arch}.${ext}' },
  nsis: { ...build.nsis, artifactName: 'MSP-StageQ-Test-Setup-${version}.${ext}' },
};
