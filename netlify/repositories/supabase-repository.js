'use strict';

const { getSupabaseConfig, sbFetch } = require('../lib/supabase');

/** Infrastructure adapter for the Supabase REST API. */
class SupabaseRepository {
  constructor({ configProvider = getSupabaseConfig, fetcher = sbFetch } = {}) {
    this.configProvider = configProvider;
    this.fetcher = fetcher;
  }

  getConfig() {
    return this.configProvider();
  }

  fetch(url, key, path, options = {}) {
    return this.fetcher(url, key, path, options);
  }
}

module.exports = { SupabaseRepository };
