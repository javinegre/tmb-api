export default {
  tmbApiBaseUrl: 'https://api.tmb.cat/v1',
  /**
   * The only stops served. Fixed here rather than taken from the request, so that
   * a leaked widget key can't be used to spend our TMB quota on other stops.
   */
  stopIds: ['1143', '234'],
  maxArrivalsPerStop: 10,
  cacheTtlMs: 30 * 1000,
  requestTimeoutMs: 8 * 1000,
};
