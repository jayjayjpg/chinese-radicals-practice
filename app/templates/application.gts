import { pageTitle } from 'ember-page-title';
import RecordingPanel from 'chinese-radicals-practice/components/recording-panel';

<template>
  {{pageTitle "Mandarin pronunciation practice"}}
  <main>
    <h1>Mandarin pronunciation practice</h1>
    <p>Record yourself saying a word, then play it back.</p>
    <RecordingPanel />
  </main>

  {{outlet}}
</template>
