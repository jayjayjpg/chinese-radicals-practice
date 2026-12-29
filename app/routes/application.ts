import Route from '@ember/routing/route';
import { service } from '@ember/service';
import type OfflineRecognizerService from 'chinese-radicals-practice/services/offline-recognizer';

export default class ApplicationRoute extends Route {
  @service('offline-recognizer') declare offline: OfflineRecognizerService;

  beforeModel() {
    // Users who downloaded the speech model before get it back from the
    // cache. Started here, before rendering: changing the service's status
    // while a component renders (e.g. from its constructor) is not allowed.
    this.offline.loadIfEnabled();
  }
}
