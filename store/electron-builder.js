// Builds the Microsoft Store package: npm run dist:store (on Windows). It is package.json's
// "build" with a different target, so the Store version always has the same contents.
'use strict';

const { build } = require('../package.json');
const id = require('./identity.json');

module.exports = {
  ...build,
  win: { ...build.win, target: ['appx'] },
  appx: {
    identityName: id.identityName,
    publisher: id.publisher,
    publisherDisplayName: id.publisherDisplayName,
    applicationId: 'MSPStageQ',
    displayName: build.productName,
    backgroundColor: 'transparent',
    // microphone: incoming timecode and tempo from an audio input.
    capabilities: ['runFullTrust', 'internetClient', 'microphone'],
    languages: ['en-US'],
    minVersion: '10.0.17763.0',
    maxVersionTested: '10.0.26100.0',
    customManifestPath: 'appx-manifest.xml',
    artifactName: 'MSP-StageQ-Store-${version}-${arch}.${ext}',
  },
};
