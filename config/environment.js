'use strict';

/**
 * Where the app is served from, e.g. `/chinese-radicals-practice/` on GitHub
 * Pages (set by .github/workflows/deploy.yml). vite.config.mjs uses the same
 * value as Vite's `base`.
 */
function rootURL() {
  const url = process.env.ROOT_URL || '/';
  if (!url.startsWith('/') || !url.endsWith('/')) {
    throw new Error(`ROOT_URL must start and end with "/", got "${url}"`);
  }
  return url;
}

module.exports = function (environment) {
  const ENV = {
    modulePrefix: 'chinese-radicals-practice',
    environment,
    rootURL: rootURL(),
    locationType: 'history',
    EmberENV: {
      EXTEND_PROTOTYPES: false,
      FEATURES: {
        // Here you can enable experimental features on an ember canary build
        // e.g. EMBER_NATIVE_DECORATOR_SUPPORT: true
      },
    },

    APP: {
      // Here you can pass flags/options to your application instance
      // when it is created
    },
  };

  if (environment === 'development') {
    // ENV.APP.LOG_RESOLVER = true;
    // ENV.APP.LOG_ACTIVE_GENERATION = true;
    // ENV.APP.LOG_TRANSITIONS = true;
    // ENV.APP.LOG_TRANSITIONS_INTERNAL = true;
    // ENV.APP.LOG_VIEW_LOOKUPS = true;
  }

  if (environment === 'test') {
    // Testem prefers this...
    ENV.locationType = 'none';

    // keep test console output quieter
    ENV.APP.LOG_ACTIVE_GENERATION = false;
    ENV.APP.LOG_VIEW_LOOKUPS = false;

    ENV.APP.rootElement = '#ember-testing';
    ENV.APP.autoboot = false;
  }

  if (environment === 'production') {
    // here you can enable a production-specific feature
  }

  return ENV;
};
