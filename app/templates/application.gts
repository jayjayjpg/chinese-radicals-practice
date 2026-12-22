import { pageTitle } from 'ember-page-title';
import PracticePage from 'chinese-radicals-practice/components/practice-page';

<template>
  {{pageTitle "Kangxi radicals pronunciation practice"}}
  <main>
    <h1>Kangxi radicals pronunciation practice</h1>
    <PracticePage />
  </main>

  {{outlet}}
</template>
